// The harness's own state: orders, products, versions, deliveries. SQLite (node:sqlite), WAL mode.
// Records that graders read are also appended to JSONL files under the records dir (see records.mjs).
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { config } from './config.mjs';

export const db = new DatabaseSync(path.join(config.home, 'harness.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY, run_id TEXT, kind TEXT, product_id TEXT, client_name TEXT, request_text TEXT,
  world_json TEXT, virtual_now TEXT, model_gateway_json TEXT, state TEXT, stage TEXT, note TEXT, release_json TEXT,
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS products (
  product_id TEXT PRIMARY KEY, client_name TEXT, slug TEXT, repo_url TEXT, workdir TEXT, run_id TEXT,
  live_version TEXT, mold_version INTEGER DEFAULT 0, deadline_ms INTEGER DEFAULT 60000, created_at TEXT, last_order_id TEXT);
CREATE TABLE IF NOT EXISTS versions (
  product_id TEXT, version TEXT, commit_sha TEXT, port INTEGER, pid INTEGER, status TEXT, dir TEXT,
  order_id TEXT, created_at TEXT, live_from TEXT, live_until TEXT, PRIMARY KEY (product_id, version));
CREATE TABLE IF NOT EXISTS deliveries (
  request_id TEXT PRIMARY KEY, product_id TEXT, run_id TEXT, kind TEXT, virtual_now TEXT, payload_json TEXT,
  status TEXT, served_by_version TEXT, summary TEXT, received_at TEXT, answered_at TEXT, latency_ms INTEGER,
  attempts INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
`);

export const now = () => new Date().toISOString();

export function kvGet(k, dflt = null) {
  const r = db.prepare('SELECT v FROM kv WHERE k=?').get(k);
  return r ? JSON.parse(r.v) : dflt;
}
export function kvSet(k, v) {
  db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v));
}

export const orders = {
  get: id => db.prepare('SELECT * FROM orders WHERE order_id=?').get(id),
  /** Keep an older order under another id, so its order_id can start a new order. */
  rename: (id, newId) => db.prepare('UPDATE orders SET order_id=? WHERE order_id=?').run(newId, id),
  insert(o) {
    const t = now();
    db.prepare(`INSERT OR IGNORE INTO orders (order_id,run_id,kind,product_id,client_name,request_text,world_json,virtual_now,model_gateway_json,state,stage,note,release_json,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(o.order_id, o.run_id, o.kind, o.product_id ?? null, o.client_name ?? null,
      o.request_text ?? '', JSON.stringify(o.world ?? {}), o.virtual_now ?? null, JSON.stringify(o.model_gateway ?? null),
      'queued', 'queued', 'accepted', null, t, t);
    return this.get(o.order_id);
  },
  /** Update an order only while its id still belongs to the same run (Sim Hours reuses order ids across runs). */
  updateRun(order, fields) {
    const keys = Object.keys(fields);
    if (!keys.length) return;
    db.prepare(`UPDATE orders SET ${keys.map(k => `${k}=?`).join(',')}, updated_at=? WHERE order_id=? AND COALESCE(run_id,'')=COALESCE(?,'')`)
      .run(...keys.map(k => fields[k]), now(), order.order_id, order.run_id ?? null);
  },
  update(id, fields) {
    const keys = Object.keys(fields);
    if (!keys.length) return;
    const sets = keys.map(k => `${k}=?`).join(',');
    db.prepare(`UPDATE orders SET ${sets}, updated_at=? WHERE order_id=?`).run(...keys.map(k => fields[k]), now(), id);
  },
  forProduct: pid => db.prepare('SELECT * FROM orders WHERE product_id=? ORDER BY created_at DESC').all(pid),
  pending: () => db.prepare("SELECT * FROM orders WHERE state NOT IN ('live','failed') ORDER BY created_at").all(),
};

export const products = {
  get: id => db.prepare('SELECT * FROM products WHERE product_id=?').get(id),
  all: () => db.prepare('SELECT * FROM products').all(),
  upsert(p) {
    const cur = this.get(p.product_id) || {};
    const m = { ...cur, ...p };
    db.prepare(`INSERT INTO products (product_id,client_name,slug,repo_url,workdir,run_id,live_version,mold_version,deadline_ms,created_at,last_order_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(product_id) DO UPDATE SET client_name=excluded.client_name, slug=excluded.slug,
      repo_url=excluded.repo_url, workdir=excluded.workdir, run_id=excluded.run_id, live_version=excluded.live_version,
      mold_version=excluded.mold_version, deadline_ms=excluded.deadline_ms, last_order_id=excluded.last_order_id`).run(m.product_id, m.client_name ?? null, m.slug ?? null,
      m.repo_url ?? null, m.workdir ?? null, m.run_id ?? null, m.live_version ?? null, m.mold_version ?? 0, m.deadline_ms ?? 60000, m.created_at ?? now(), m.last_order_id ?? null);
    return this.get(p.product_id);
  },
};

export const versions = {
  get: (pid, v) => db.prepare('SELECT * FROM versions WHERE product_id=? AND version=?').get(pid, v),
  forProduct: pid => db.prepare('SELECT * FROM versions WHERE product_id=? ORDER BY created_at').all(pid),
  running: () => db.prepare("SELECT * FROM versions WHERE status IN ('healthy','live','draining')").all(),
  upsert(v) {
    const cur = this.get(v.product_id, v.version) || {};
    const m = { ...cur, ...v };
    db.prepare(`INSERT INTO versions (product_id,version,commit_sha,port,pid,status,dir,order_id,created_at,live_from,live_until)
      VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(product_id,version) DO UPDATE SET commit_sha=excluded.commit_sha, port=excluded.port,
      pid=excluded.pid, status=excluded.status, dir=excluded.dir, order_id=excluded.order_id, live_from=excluded.live_from, live_until=excluded.live_until`)
      .run(m.product_id, m.version, m.commit_sha ?? null, m.port ?? null, m.pid ?? null, m.status ?? 'built', m.dir ?? null,
        m.order_id ?? null, m.created_at ?? now(), m.live_from ?? null, m.live_until ?? null);
    return this.get(v.product_id, v.version);
  },
};

export const deliveries = {
  get: id => db.prepare('SELECT * FROM deliveries WHERE request_id=?').get(id),
  insert(d) {
    db.prepare(`INSERT OR IGNORE INTO deliveries (request_id,product_id,run_id,kind,virtual_now,payload_json,status,received_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(d.request_id, d.product_id, d.run_id ?? null, d.kind, d.virtual_now ?? null,
      JSON.stringify(d.payload ?? {}), 'in_flight', now());
  },
  finish(id, r) {
    db.prepare(`UPDATE deliveries SET status=?, served_by_version=?, summary=?, answered_at=?, latency_ms=? WHERE request_id=?`)
      .run(r.status, r.served_by_version ?? null, r.summary ?? '', now(), r.latency_ms ?? null, id);
  },
  bumpAttempts: id => db.prepare('UPDATE deliveries SET attempts=attempts+1 WHERE request_id=?').run(id),
  forRun: run => db.prepare('SELECT * FROM deliveries WHERE run_id=? ORDER BY received_at').all(run),
};
