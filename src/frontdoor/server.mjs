// The front door: an MCP server (Streamable HTTP, stateless) implementing Factory contract v1.
// Tools: describe, submit_order, order_status, deliver. Every call is checked against the registration secret
// and the X-SimHours-Signature HMAC before the MCP layer sees it.
import http from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { config } from '../config.mjs';
import { verifyRequest } from './auth.mjs';
import { log } from '../log.mjs';
import { submitOrder, orderStatus } from '../orders.mjs';
import { deliver } from '../traffic.mjs';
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

export function startFrontDoor() {
  const httpServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, name: config.name, version: config.version }));
      return;
    }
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
