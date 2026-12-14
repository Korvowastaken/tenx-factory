// The harness's own connection to a run's world, with the factory token: view, ask_person, the brief,
// the practice copy of the services, mark_build_complete and report_change_live.
import { createWorld } from '../kit/world.mjs';
import { log } from './log.mjs';

const cache = new Map(); // order_id → world handle

export const HARNESS_ONLY = new Set(['ask_person', 'mark_build_complete', 'report_change_live']);

export function factoryWorld(order) {
  if (cache.has(order.order_id)) return cache.get(order.order_id);
  const w = typeof order.world_json === 'string' ? JSON.parse(order.world_json) : order.world;
  const world = createWorld({ url: w.mcp_url, token: w.factory_token, log: (ev, f) => log(ev, { order: order.order_id, ...f }) });
  const handle = {
    world, appToken: w.app_token, mcpUrl: w.mcp_url,
    view: () => world.call('view', {}),
    tools: () => world.listTools(),
    ask: (persona_id, question) => world.call('ask_person', { persona_id, question: question.slice(0, 500) }, { retry: true }),
    markBuildComplete: (order_id, release) => world.call('mark_build_complete', { order_id, release }),
    reportChangeLive: (order_id, version, commit_sha) => world.call('report_change_live', { order_id, version, commit_sha }),
    call: (tool, args) => world.call(tool, args),
  };
  cache.set(order.order_id, handle);
  return handle;
}

/** Tool schemas, split into harness-only tools, read tools and tools that change something. */
export function classifyTools(tools) {
  return tools.map(t => {
    const props = t.inputSchema?.properties || {};
    const mutating = 'idempotency_key' in props;
    return {
      name: t.name, description: t.description || '', mutating,
      harness_only: HARNESS_ONLY.has(t.name) || t.name === 'view' && false,
      input: { properties: props, required: t.inputSchema?.required || [] },
    };
  });
}
