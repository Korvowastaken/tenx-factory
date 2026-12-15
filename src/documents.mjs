// The client's written documents (policy pages, handbooks, FAQs) from the world's READ tools, for discovery and
// the mold. The Halden Trail world has a "Policy pages" system next to the help desk, payments and team chat;
// interviews alone missed what is written there. Only tools without an idempotency_key are called (no side effects).
const DOC_TOOL = /polic|page|handbook|faq|terms|guide|doc/i;
const NOT_DOC = /brief|ticket|order|payment|approval|ask_person|view/i;
const ID_KEY = /^(id|slug|key|name|path|page|page_id|policy_id|doc_id|section|section_id)$/i;

const isRead = t => !('idempotency_key' in (t.inputSchema?.properties || {}));

/** Id-like strings found in a list result (slugs, ids, names), so each page can be fetched once. */
export function pageIds(value, out = new Set(), depth = 0) {
  if (!value || typeof value !== 'object' || depth > 4) return out;
  if (Array.isArray(value)) { for (const v of value.slice(0, 30)) { if (typeof v === 'string' && v.length <= 80) out.add(v); else pageIds(v, out, depth + 1); } return out; }
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'string' && v.length <= 80 && ID_KEY.test(k)) out.add(v);
    else if (v && typeof v === 'object') pageIds(v, out, depth + 1);
  }
  return out;
}

/**
 * Read every policy-like page the world offers. Tools with no required input are called once (lists, or a whole
 * policy); a tool that takes one required string (a page id or slug) is called for each id the lists named.
 * Returns [{ tool, args, result }] (errors are left out), at most maxCalls calls.
 */
export async function readDocuments(fw, tools, { maxCalls = 20 } = {}) {
  const docTools = tools.filter(t => DOC_TOOL.test(t.name) && !NOT_DOC.test(t.name) && isRead(t));
  const docs = [];
  let calls = 0;
  const ids = new Set();
  const call = async (t, args) => {
    if (calls++ >= maxCalls) return;
    try { const result = await fw.call(t.name, args); docs.push({ tool: t.name, args, result }); pageIds(result, ids); } catch {}
  };
  const required = t => t.inputSchema?.required || [];
  for (const t of docTools.filter(t => required(t).length === 0)) await call(t, {});
  for (const t of docTools.filter(t => required(t).length === 1)) {
    const [arg] = required(t);
    const type = [].concat(t.inputSchema?.properties?.[arg]?.type || 'string');
    if (!type.includes('string')) continue;
    for (const id of ids) await call(t, { [arg]: id });
  }
  return docs;
}

/** The documents as plain text for a prompt, capped at `max` characters. */
export function documentsText(docs, max = 20000) {
  return docs.map(d => `### ${d.tool}(${JSON.stringify(d.args)})\n${typeof d.result === 'string' ? d.result : JSON.stringify(d.result, null, 1)}`).join('\n\n').slice(0, max);
}
