// Harness entry point: front door (public, behind Caddy/TLS), internal endpoint (localhost), restore live apps.
import { config } from './config.mjs';
import { startFrontDoor } from './frontdoor/server.mjs';
import { startInternal } from './internal.mjs';
import { restoreLive, stopAll } from './deploy.mjs';
import { resumePending } from './orders.mjs';
import { orders } from './store.mjs';
import { resumeDeliveries } from './traffic.mjs';
import { log } from './log.mjs';

log('harness.start', { version: config.version, home: config.home, sandbox: config.sandbox, secrets: config.registrationSecrets().length });
startInternal();
startFrontDoor();
await restoreLive(p => {
  const o = p.last_order_id ? orders.get(p.last_order_id) : null;
  const w = o ? JSON.parse(o.world_json) : {};
  return { WORLD_MCP_URL: w.mcp_url, WORLD_TOKEN: w.app_token || w.factory_token };
});
if (process.env.TENX_NO_RESUME !== '1') { resumePending(); resumeDeliveries(); }

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { log('harness.stop', { sig }); stopAll(); setTimeout(() => process.exit(0), 500); });
