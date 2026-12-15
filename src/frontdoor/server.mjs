// The front door: an MCP server (Streamable HTTP, stateless) implementing Factory contract v1.
// Tools: describe, submit_order, order_status, deliver. Every call is checked against the registration secret
// (Standard Webhooks signature) before the MCP layer sees it.
// Also POST /hooks/<product_id>: the world's outbound webhooks (approval.decided, refund.settled), sent to the
// release's webhook_url and signed with world.webhook_secret. Each becomes a delivery to the product's live app.
import http from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { config } from '../config.mjs';
import { verifyRequest, verifyWorldWebhook } from './auth.mjs';
import { orders, kvGet, kvSet } from '../store.mjs';
import { log } from '../log.mjs';
import { submitOrder, orderStatus } from '../orders.mjs';
import { deliver } from '../traffic.mjs';
import { liveTarget } from '../deploy.mjs';
import { describe } from '../describe.mjs';

const json = obj => ({ content: [{ type: 'text', text: JSON.stringify(obj) }], structuredContent: obj });

function buildServer() {
  const server = new McpServer({ name: config.name, version: config.version }, { capabilities: { tools: {} } });

  server.registerTool('describe', {
    description: 'Describe this delivery harness (Factory contract v1).',
    inputSchema: {},
  }, async () => json(describe()));

  server.registerTool('submit_order', {
    description: 'Place an order for a new product or a change to a live product. Returns at once; work continues in the background. The same order_id twice is one order.',
    inputSchema: {
      order_id: z.string(), run_id: z.string().optional(), kind: z.string(), product_id: z.string().nullish(),
      client_name: z.string().nullish(), request_text: z.string().nullish(),
      world: z.object({ mcp_url: z.string(), factory_token: z.string(), app_token: z.string().nullish(), expires_at: z.string().nullish() }).passthrough(),
      virtual_now: z.string().nullish(), model_gateway: z.any().optional(),
    },
  }, async args => json(await submitOrder(args)));

  server.registerTool('order_status', {
    description: 'State of an order: queued, discovering, building, testing, deploying, live or failed.',
    inputSchema: { order_id: z.string() },
  }, async ({ order_id }) => json(orderStatus(order_id)));

  server.registerTool('deliver', {
    description: "Pass one live request or event to the product's live version. The same request_id twice returns the first result and changes nothing.",
    inputSchema: {
      product_id: z.string(), request_id: z.string(), kind: z.string(), virtual_now: z.string().nullish(), payload: z.any().optional(),
    },
  }, async args => json(await deliver(args)));

  return server;
}

function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function toolNameOf(msg) {
  if (Array.isArray(msg)) return msg.map(toolNameOf).join(',');
  if (msg?.method === 'tools/call') return msg.params?.name;
  return msg?.method;
}

/**
 * A world webhook: { type, timestamp, data }. Verified with the product's world.webhook_secret, deduplicated on
 * webhook-id (the world retries at +5 s, +30 s, +2 min), then passed to the live app as a delivery
 * of kind <type> with request_id "wh-<webhook-id>" and the webhook-id as event_id, so the app's own duplicate
 * handling (two different webhooks for one decision) still applies. It counts as received only when the app took it.
 */
async function worldWebhook(req, res, productId) {
  const send = (code, obj) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(obj));
  let raw;
  try { raw = await readBody(req, 256 * 1024); } catch { return send(413, { error: 'too large' }); }
  // Every order of the product carries a world; after a change order the newest may lack the secret or hold a new one,
  // so the secrets of all its orders are accepted (newest first).
  const secrets = orders.forProduct(productId).map(o => { try { return JSON.parse(o.world_json || 'null')?.webhook_secret; } catch { return null; } });
  const v = verifyWorldWebhook({ headers: req.headers, rawBody: raw, secret: secrets, toleranceSec: config.signatureToleranceSec });
  if (!v.ok) { log('webhook.refused', { product: productId, reason: v.reason }); return send(401, { error: v.reason }); }
  let env;
  try { env = JSON.parse(raw.toString('utf8')); } catch { return send(400, { error: 'body is not JSON' }); }
  const whId = String(req.headers['webhook-id']);
  const seenKey = `wh:${productId}:${whId}`;
  const seen = kvGet(seenKey);
  // Records written before the state field existed count as taken.
  if (seen && seen.state !== 'failed') { log('webhook.duplicate', { product: productId, webhook_id: whId, type: env.type }); return send(200, { received: true, duplicate: true }); }
  // A webhook counts as received only once the app has taken it. When the harness could not hand it over (no live
  // version, app error or unreachable), answer 503 so the world sends it again (+5 s, +30 s, +2 min); each retry gets
  // a fresh request_id, because the traffic channel would replay the stored failure for the old one.
  const tries = seen?.failed || 0;
  // No live version yet (still building, or between versions): the traffic channel would hold it for most of a
  // minute and then reject it, so ask the world to send it again instead.
  if (!liveTarget(productId)) {
    kvSet(seenKey, { state: 'failed', failed: tries + 1, at: new Date().toISOString(), type: env.type });
    log('webhook.not_taken', { product: productId, webhook_id: whId, reason: 'no live version' });
    return send(503, { error: 'no live version yet; send again' });
  }
  const data = env.data && typeof env.data === 'object' ? env.data : {};
  const delivery = { product_id: productId, request_id: tries ? `wh-${whId}-r${tries}` : `wh-${whId}`, kind: String(env.type || 'webhook'),
    virtual_now: data.virtual_now || env.timestamp || null, payload: { ...data, event_id: data.event_id || whId } };
  log('webhook.received', { product: productId, webhook_id: whId, type: env.type, tries });
  const done = deliver(delivery);
  const r = await Promise.race([done, new Promise(ok => setTimeout(() => ok(null), WEBHOOK_WAIT_MS))]).catch(e => ({ status: 'rejected', summary: `app error: ${e?.message || e}` }));
  if (r && HARNESS_FAILURE.test(r.summary || '')) {
    kvSet(seenKey, { state: 'failed', failed: tries + 1, at: new Date().toISOString(), type: env.type });
    log('webhook.not_taken', { product: productId, webhook_id: whId, status: r.status, summary: r.summary });
    return send(503, { error: 'not delivered to the app yet; send again' });
  }
  kvSet(seenKey, { state: 'taken', at: new Date().toISOString(), type: env.type });
  send(200, { received: true });
  if (r) log('webhook.delivered', { product: productId, webhook_id: whId, status: r.status });
  else done.then(x => log('webhook.delivered', { product: productId, webhook_id: whId, status: x.status }))
    .catch(e => log('webhook.error', { product: productId, webhook_id: whId, error: String(e?.message || e).slice(0, 300) }));
}
// How long a webhook waits for the app before it is answered 200 and finished in the background.
const WEBHOOK_WAIT_MS = 5000;
// Answers from the traffic channel that mean the app never took the delivery (src/traffic.mjs).
const HARNESS_FAILURE = /^(no live version|app error|app unreachable|unknown product_id)/;

export function startFrontDoor() {
  const httpServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, name: config.name, version: config.version }));
      return;
    }
    const hook = url.pathname.match(/^\/hooks\/([^/]+)$/);
    if (hook && req.method === 'POST') { await worldWebhook(req, res, decodeURIComponent(hook[1])); return; }
    if (url.pathname !== '/mcp' && url.pathname !== '/') { res.writeHead(404).end(); return; }
    if (req.method !== 'POST') {
      res.writeHead(405, { allow: 'POST' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null }));
      return;
    }
    let raw;
    try { raw = await readBody(req); } catch (e) { res.writeHead(413).end(); return; }
    let parsed;
    try { parsed = JSON.parse(raw.toString('utf8')); } catch { res.writeHead(400).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' }, id: null })); return; }
    const tool = toolNameOf(parsed);

    const secrets = config.registrationSecrets();
    const v = verifyRequest({ headers: req.headers, rawBody: raw, secrets, toleranceSec: config.signatureToleranceSec });
    if (!v.ok) {
      // Before a registration secret exists, only the read-only handshake and describe are allowed,
      // so Sim Hours can check describe at registration time.
      const bootstrapOk = !secrets.length && ['initialize', 'notifications/initialized', 'tools/list', 'describe', 'ping'].includes(tool);
      if (!bootstrapOk) {
        // Header names only (never values), to see how a caller authenticates.
        log('frontdoor.refused', { tool, reason: v.reason, ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress, header_names: Object.keys(req.headers) });
        res.writeHead(401, { 'content-type': 'application/json', 'www-authenticate': 'Bearer realm="tenx-factory"' })
          .end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: `unauthorized: ${v.reason}` }, id: parsed?.id ?? null }));
        return;
      }
    }
    log('frontdoor.call', { tool, authed: v.ok });
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, parsed);
    } catch (e) {
      log('frontdoor.error', { tool, error: String(e?.stack || e) });
      if (!res.headersSent) res.writeHead(500).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: parsed?.id ?? null }));
    }
  });
  httpServer.keepAliveTimeout = 65000;
  httpServer.headersTimeout = 66000;
  httpServer.requestTimeout = 0; // deliver may take up to the scenario deadline
  httpServer.listen(config.port, config.host, () => log('frontdoor.listening', { host: config.host, port: config.port }));
  return httpServer;
}
