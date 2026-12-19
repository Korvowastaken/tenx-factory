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

  // Ask one question and record it. Used for the people's own suggested questions, the topics they offer when they
  // redirect, and the model's planned questions.
  // A question lost to a platform outage (502s and timeouts) is asked again after a pause, not recorded as answered
  // (Larkspur run 1, 2026-12-19: 39 asks failed in a 6-minute 502 window and the change was built from 5 answers).
  const retryWaitMs = Number(process.env.TENX_ASK_RETRY_WAIT_MS ?? 60000);
  const askOne = async (persona_id, question, why, round) => {
    let answer;
    for (let pass = 0; ; pass++) {
      try {
        const r = await fw.ask(persona_id, question);
        answer = r.answer ?? r.reply ?? r.text ?? JSON.stringify(r);
        break;
      } catch (e) {
        const msg = String(e.message || e);
        const transient = e?.transient !== false && /502|503|504|bad gateway|timed? ?out|ECONN|fetch failed|socket|try again|unavailable/i.test(msg);
        if (transient && pass < 2) { log('discovery.ask_retry', { persona: persona_id, pass: pass + 1, error: msg.slice(0, 120) }); await new Promise(r => setTimeout(r, retryWaitMs)); continue; }
        answer = `(no answer: ${msg.slice(0, 200)})`;
        break;
      }
    }
    const item = { ts: new Date().toISOString(), type: 'qa', n: qa.length + 1, round, persona_id, question, why, answer };
    qa.push(item);
    appendJsonl(convRel, item);
    return answer;
  };
  // A person's redirect ("Ask me about approvals, limits, fees or repeat refunds") names what they will answer exactly.
  // Each offered topic is asked once, plainly, before any invented edge case (Halden run 1, 2026-12-16: 4 of 17 hidden
  // requirements were never disclosed; the people's suggested questions and offered topics were never asked).
  const askedTopics = new Set();
  const followRedirects = async (round) => {
    for (let i = 0; i < qa.length && qa.length < maxQuestions; i++) {
      const x = qa[i];
      for (const topic of offeredTopics(x.answer)) {
        const key = `${x.persona_id}:${topic}`;
        if (askedTopics.has(key) || qa.length >= maxQuestions) continue;
        askedTopics.add(key);
        if (qa.some(y => y.persona_id === x.persona_id && nearRepeat(y.question, topicQuestion(topic)))) continue;
        await askOne(x.persona_id, topicQuestion(topic), `offered topic: ${topic}`, round);
      }
    }
  };
  // Only for a new product: on a change the six questions belong to the change (Sol, run 2: all six went to opening questions).
  for (const p of kind === 'new_product' ? people : []) {
    for (const q of (p.suggested_questions || p.ask_about || []).slice(0, 3)) {
      if (qa.length >= maxQuestions || typeof q !== 'string') break;
      await askOne(p.persona_id, q, 'the person\'s own suggested question', 0);
    }
  }
  await followRedirects(0);

  // Halden run 4 (2026-12-16): the planner said done after 20 of 50 questions and 7 of 17 hidden requirements were
  // never disclosed; one skipped near-repeat was the very question about a default. Skipped questions go back to the
  // planner, and a new product's discovery keeps going to TENX_MIN_QUESTIONS with a pass on defaults and exceptions.
  const skipped = [];
  const minQuestions = kind === 'new_product' ? Math.min(maxQuestions, Number(process.env.TENX_MIN_QUESTIONS || 32)) : 0;
  let nudges = 0;
  let nudge = '';
  for (let round = 1; round <= 10 && qa.length < maxQuestions; round++) {
    const left = maxQuestions - qa.length;
    const plan = await stage({ run_id: order.run_id, order_id: order.order_id, product_id: product.product_id, stage: 'discover', harness: route.harness, model: route.model, effort: route.effort, note: `plan questions round ${round}` },
      async () => {
        const r = await callModel({
          model: route.model, effort: route.effort, gateway, schema: PLAN_SCHEMA, maxTokens: 3000,
          system: 'You are the discovery lead of a software delivery harness. You plan the next questions to ask a client\'s people so an app can be built that follows their rules exactly. Ask one specific thing per question, to the person whose area it is. Prefer questions that get exact numbers, edge cases and unwritten exceptions. Never ask something already answered. People answer plain questions about the topics they offer with their exact rule, and answer invented hypotheticals with \"I can\'t say\": when someone says \"Ask me about X\", ask about X plainly (\"What is the exact rule on X?\"). People answer by keyword, usually quoting a numbered clause; off-topic questions get filler and rewording gets the same filler. For each rule in the written policy, ask its owner once, plainly, whether anything about it is not written down: an exception, a default, or a case they always handle differently. Never repeat a question in other words.',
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
            skipped.length ? `Not asked, because they looked like repeats of earlier questions to the same person (if the earlier answer did not give the exact fact, ask for that fact with different key words, or ask another person):\n${skipped.slice(-12).map(x => `- [${x.persona_id}] ${x.question}`).join('\n')}` : '',
            nudge,
            `Plan up to ${Math.min(6, left)} next questions (each under 400 characters). Set done=true with no questions when you know enough to build (every checklist area answered or clearly not applicable).`,
          ].filter(Boolean).join('\n\n'),
        });
        return { ...r, outcome: r.json ? 'ok' : 'unparsed', plan: r.json };
      });
    const p = plan.plan || { done: true, questions: [] };
    log('discovery.round', { order: order.order_id, round, n: p.questions?.length || 0, done: p.done });
    // Keep going only while the people still say new things: the contract check's one person repeats three filler
    // lines, and 38 of 41 questions there were ignored as near-repeats (2026-12-18).
    const distinct = new Set(qa.map(x => String(x.answer).trim().toLowerCase())).size;
    // Fewer than 8 answers is too few to judge repetition: a planner call that failed (round 1 of the 2026-12-18 evening
    // contract check planned nothing) must not end discovery with no questions asked.
    const early = qa.length < minQuestions && nudges < 2 && (qa.length < 8 || distinct >= Math.max(4, qa.length * 0.4));
    if (!p.questions?.length && !early) break;
    for (const q of p.questions.slice(0, left)) {
      if (qa.length >= maxQuestions) break;
      // Near-repeats to the same person score nothing and teach nothing (11 near-repeats in Halden run 1).
      if (qa.some(y => y.persona_id === q.persona_id && nearRepeat(y.question, q.question))) { skipped.push(q); log('discovery.skip_repeat', { persona: q.persona_id, question: q.question.slice(0, 120) }); continue; }
      await askOne(q.persona_id, q.question, q.why, round);
    }
    await followRedirects(round);
    if (p.done || !p.questions?.length) {
      if (!early) break;
      nudges++;
      nudge = `Not done yet: only ${qa.length} questions asked. Go through every rule and every policy page once more and ask its owner plainly: (1) the default when the customer names no remedy or leaves out a fact, (2) any exception or case they always handle differently (injury, gifts, damage on arrival, final sale, repeat customers, holidays), (3) any exact number not yet given (fees, windows, caps, limits). Skip what is already answered.`;
      log('discovery.keep_going', { order: order.order_id, round, asked: qa.length, min: minQuestions });
    }
  }
  writeConversationMarkdown(convRel, order, kind, qa);
  return { qa, view, tools, brief, people, convRel, documents, docText };
}

const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'is', 'are', 'and', 'or', 'what', 'which', 'how', 'should', 'does', 'do', 'if', 'when', 'app', 'we', 'you', 'your', 'our', 'it', 'be', 'that', 'this', 'with']);
const words = q => new Set(String(q).toLowerCase().match(/[a-z0-9$%]+/g)?.filter(w => !STOP.has(w)).map(w => w.length > 3 ? w.replace(/s$/, '') : w) || []);
/** Two questions that share most of their content words. */
export function nearRepeat(a, b) {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return false;
  let both = 0; for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size) >= 0.6;
}
/** Topics a reply offers: "Ask me about approvals, limits, fees or repeat refunds" -> [approvals, limits, fees, repeat refunds]. */
export function offeredTopics(answer) {
  const out = [];
  for (const m of String(answer || '').matchAll(/ask me (?:about|what) ([^.?!]+)/gi)) {
    let t = m[1].replace(/\s+and\s+i[’']?(ll|will)\b.*$/i, '').replace(/^(our|your|the)\s+/i, '').trim();
    if (/^(a|any|the) (specific|particular) /i.test(t) || /^(something|anything)\b/i.test(t)) continue;
    if (/^what /i.test(m[0].slice(7))) { out.push(`what ${t}`.replace(/^what what /, 'what ')); continue; }
    for (const part of t.split(/,\s*|\s+or\s+|\s+and\s+/)) { const p = part.trim(); if (p && p.length < 60) out.push(p); }
  }
  return [...new Set(out.map(x => x.toLowerCase()))];
}
export function topicQuestion(topic) {
  return /^what /.test(topic) ? `${topic[0].toUpperCase()}${topic.slice(1)}?` : `What are your rules on ${topic}?`;
}

function writeConversationMarkdown(convRel, order, kind, qa) {
  const md = [`# Discovery for order ${order.order_id} (${kind})`, '', `Run: ${order.run_id}. Client: ${order.client_name}.`, '', '## Request', '', order.request_text, '', '## Questions and answers', ''];
  for (const x of qa) md.push(`**Q${x.n}** (to \`${x.persona_id}\`, round ${x.round}): ${x.question}`, '', `> ${String(x.answer).replace(/\n/g, '\n> ')}`, '', `_Why asked:_ ${x.why || ''}`, '');
  fs.writeFileSync(recordPath(convRel.replace(/\.jsonl$/, '.md')), md.join('\n'));
}
