// Discovery: ask the client's people questions (ask_person) until the harness knows enough to build,
// then write the mold. Every question and answer is logged to conversations/<product>/<order>.jsonl (+ .md).
import fs from 'node:fs';
import path from 'node:path';
import { callModel } from './llm.mjs';
import { stage } from './ledger.mjs';
import { appendJsonl, recordPath, safeName } from './records.mjs';
import { loadRouting } from './describe.mjs';
import { config } from './config.mjs';
import { log } from './log.mjs';
import { readDocuments, documentsText } from './documents.mjs';

// What a delivery app usually needs that a request rarely says. The question planner walks this list.
const CHECKLIST = `
- success: how success is measured, targets, what must never happen
- every business rule: thresholds, windows, limits, amounts, fees, caps, rounding, exceptions, special cases (exact numbers)
- money: what may be paid/credited/charged, to whom, how computed, caps, what was already paid or refunded
- approvals: what needs a person's approval, the limit (is the limit itself included?), which channel, how the decision comes back
- hand-offs: what always goes to a person (safety, legal, disputes, VIP, repeat cases, fraud), and how to hand off
- identity and missing information: what the app must verify, what to ask the customer, what to do meanwhile
- replies: tone, length, sign-off, what each reply must name (e.g. the rule it rests on)
- dates and time: which date counts (delivery, purchase, event), day 0 or day 1, time zone, business days or calendar days; for any window, which END date counts: the day the customer writes (ticket date) or a later act (posting the item, paying), and what to do when the customer writes before acting
- systems: which tools to use for what, error behaviour (5xx, timeouts, retries), idempotency keys, test mode
- events: every delivery kind the app will receive (the contract's common kinds are ticket.created, approval.decided, schedule.<name>; ask who knows of others and their payloads) (customer messages, approval decisions, scheduled jobs, other work), their payloads, duplicates
- scheduled or batch work that is not a customer message
- things people know that are not written down: recent incidents, unwritten exceptions, what the last tools got wrong
- how often rules change and who decides`;

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    done: { type: 'boolean' },
    reason: { type: 'string' },
    questions: { type: 'array', items: { type: 'object', properties: { persona_id: { type: 'string' }, question: { type: 'string' }, why: { type: 'string' } } } },
  },
};

export async function discover({ order, product, fw, kind = 'new_product', priorMold = null, maxQuestions = 36, gateway }) {
  const routing = loadRouting();
  const route = { ...routing.stages.discover, ...(config.sandbox ? routing.sandbox_overrides.discover : {}) };
  const view = await fw.view().catch(e => ({ error: String(e) }));
  const tools = await fw.tools().catch(() => []);
  const toolList = tools.map(t => `- ${t.name}: ${(t.description || '').slice(0, 200)}`).join('\n');
  let brief = null;
  const briefTool = tools.find(t => /brief/i.test(t.name));
  if (briefTool) brief = await fw.call(briefTool.name, {}).catch(() => null);
  // The written policy (policy pages etc.): a source of rules next to the people, and a source of questions
  // where it is unclear, out of date or disagrees with what someone says.
  const documents = await readDocuments(fw, tools).catch(e => { log('documents.error', { error: String(e) }); return []; });
  const docText = documentsText(documents);

  const convRel = `conversations/${safeName(product.product_id)}/${safeName(order.order_id)}.jsonl`;
  const qa = [];
  // Sim Hours lists them as personas {id, display_name, role, suggested_questions} (live contract check, 2026-12-16).
  const people = (view.people || view.personas || view.persons || []).map(p => ({ ...p, persona_id: p.persona_id ?? p.id,
    name: p.name ?? p.display_name, ask_about: p.ask_about ?? (p.suggested_questions?.length ? p.suggested_questions : undefined) }));
  appendJsonl(convRel, { ts: new Date().toISOString(), type: 'context', order_id: order.order_id, run_id: order.run_id, kind, request_text: order.request_text, people, brief,
    documents: documents.map(d => ({ tool: d.tool, args: d.args })) });

  for (let round = 1; round <= 5 && qa.length < maxQuestions; round++) {
    const left = maxQuestions - qa.length;
    const plan = await stage({ run_id: order.run_id, order_id: order.order_id, product_id: product.product_id, stage: 'discover', harness: route.harness, model: route.model, effort: route.effort, note: `plan questions round ${round}` },
      async () => {
        const r = await callModel({
          model: route.model, effort: route.effort, gateway, schema: PLAN_SCHEMA, maxTokens: 3000,
          system: 'You are the discovery lead of a software delivery harness. You plan the next questions to ask a client\'s people so an app can be built that follows their rules exactly. Ask one specific thing per question, to the person whose area it is. Prefer questions that get exact numbers, edge cases and unwritten exceptions. Never ask something already answered.',
          user: [
            `Order kind: ${kind}. Client: ${order.client_name}.`,
            `Request:\n${order.request_text}`,
            brief ? `Brief from the world:\n${JSON.stringify(brief).slice(0, 6000)}` : '',
            docText ? `The client's written policy pages (read from their systems). Treat them as one source, not the whole truth: ask the people about anything they leave open, anything that looks out of date, and any unwritten exceptions to them:\n${docText.slice(0, 12000)}` : '',
            priorMold ? `The product already exists; current mold (YAML):\n${priorMold.slice(0, 8000)}\nFocus only on what the change needs clarified.` : '',
            `People you can ask (persona_id, role, what to ask them about):\n${JSON.stringify(people).slice(0, 3000)}`,
            `Systems (tools) in the world:\n${toolList.slice(0, 4000)}`,
            `Checklist of areas to cover:${CHECKLIST}`,
            qa.length ? `Questions asked so far, with answers:\n${qa.map((x, i) => `Q${i + 1} [${x.persona_id}] ${x.question}\nA: ${x.answer}`).join('\n')}` : 'No questions asked yet.',
            `Plan up to ${Math.min(12, left)} next questions (each under 400 characters). Set done=true with no questions when you know enough to build (every checklist area answered or clearly not applicable).`,
          ].filter(Boolean).join('\n\n'),
        });
        return { ...r, outcome: r.json ? 'ok' : 'unparsed', plan: r.json };
      });
    const p = plan.plan || { done: true, questions: [] };
    log('discovery.round', { order: order.order_id, round, n: p.questions?.length || 0, done: p.done });
    if (!p.questions?.length) break;
    for (const q of p.questions.slice(0, left)) {
      let answer;
      try {
        const r = await fw.ask(q.persona_id, q.question);
        answer = r.answer ?? r.text ?? JSON.stringify(r);
      } catch (e) { answer = `(no answer: ${String(e.message || e).slice(0, 200)})`; }
      const item = { ts: new Date().toISOString(), type: 'qa', n: qa.length + 1, round, persona_id: q.persona_id, question: q.question, why: q.why, answer };
      qa.push(item);
      appendJsonl(convRel, item);
    }
    if (p.done) break;
  }
  writeConversationMarkdown(convRel, order, kind, qa);
  return { qa, view, tools, brief, people, convRel, documents, docText };
}

function writeConversationMarkdown(convRel, order, kind, qa) {
  const md = [`# Discovery for order ${order.order_id} (${kind})`, '', `Run: ${order.run_id}. Client: ${order.client_name}.`, '', '## Request', '', order.request_text, '', '## Questions and answers', ''];
  for (const x of qa) md.push(`**Q${x.n}** (to \`${x.persona_id}\`, round ${x.round}): ${x.question}`, '', `> ${String(x.answer).replace(/\n/g, '\n> ')}`, '', `_Why asked:_ ${x.why || ''}`, '');
  fs.writeFileSync(recordPath(convRel.replace(/\.jsonl$/, '.md')), md.join('\n'));
}
