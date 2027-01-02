// Storage. On the live site this is Postgres, found through DATABASE_URL. On your own computer, without that setting,
// a small built-in database keeps its files in .data/ so everything works straight after npm install.
import { STARTERS } from "./starters.js";

const SCHEMA = `
create table if not exists users (id text primary key, email text unique not null, name text not null, credits int not null default 0 check (credits >= 0), created timestamptz not null default now());
create table if not exists sessions (hash text primary key, user_id text not null references users(id) on delete cascade, expires timestamptz not null);
create table if not exists codes (email text primary key, hash text not null, expires timestamptz not null, tries int not null default 0);
create table if not exists games (id text primary key, user_id text references users(id) on delete set null, prompt text not null default '', title text not null default '', spec jsonb, status text not null, listed boolean not null default true, plays int not null default 0, likes int not null default 0, cost numeric not null default 0, cover bytea, created timestamptz not null default now());
create index if not exists games_user on games (user_id, created desc);
create index if not exists games_open on games (created desc) where status = 'ready' and listed;
create table if not exists likes (user_id text not null references users(id) on delete cascade, game_id text not null references games(id) on delete cascade, primary key (user_id, game_id));
create table if not exists ledger (ref text primary key, user_id text not null references users(id) on delete cascade, delta int not null, reason text not null, created timestamptz not null default now());
create index if not exists ledger_user on ledger (user_id, created desc);
create table if not exists orders (ref text primary key, user_id text not null references users(id) on delete cascade, credits int not null, amount int not null, currency text not null, provider text not null, session text, paid boolean not null default false, created timestamptz not null default now());
create table if not exists hits (key text not null, at timestamptz not null default now());
create index if not exists hits_key on hits (key, at);
alter table games add column if not exists credits int not null default 0;
alter table games add column if not exists steps jsonb not null default '[]';
alter table games add column if not exists prior numeric not null default 0;
alter table games add column if not exists why text not null default '';
alter table users add column if not exists unbilled numeric not null default 0;
`;
const url = () => process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim();
export const live = () => !!(process.env.VERCEL || (process.env.NODE_ENV === "production" && !process.env.LOCAL_SITE));
export const dbOn = () => !!url() || !live();
let ready;
async function open() {
  let run, script;
  if (url()) { const { default: pg } = await import("pg"), pool = new pg.Pool({ connectionString: url(), max: 4, idleTimeoutMillis: 8000, connectionTimeoutMillis: 10000 }); pool.on("error", e => console.error("database connection dropped:", e.message)); run = (q, p) => pool.query(q, p); script = q => pool.query(q); }
  else { const name = "@electric-sql/pglite", { PGlite } = await import(name), { mkdirSync } = await import("node:fs"); const dir = process.env.DATA_DIR || ".data/db"; mkdirSync(dir, { recursive: true }); const lite = new PGlite(dir); run = (q, p) => lite.query(q, p); script = q => lite.exec(q); }
  for (let n = 0; ; n++) try { await script(SCHEMA); break; } catch (e) { if (n > 3) throw e; await new Promise(r => setTimeout(r, 150 * (n + 1))); } // two servers starting at once can trip over each other
  for (const [i, s] of STARTERS.entries()) await run("insert into games (id, title, prompt, spec, status, created) values ($1, $2, $3, $4, 'ready', timestamptz '2026-12-30' - make_interval(mins => $5)) on conflict (id) do update set title = $2, prompt = $3, spec = $4, created = excluded.created", [s.id, s.spec.title, s.prompt, JSON.stringify(s.spec), i]);
  return run;
}
/** Runs one statement and returns its rows. */
export async function sql(q, p = []) { ready ??= open().catch(e => { ready = undefined; throw e; }); return (await (await ready)(q, p)).rows; }
/** True while a key has been used fewer than max times in the last minutes. */
export async function allow(key, max, minutes) {
  const [r] = await sql("select count(*)::int as n from hits where key = $1 and at > now() - make_interval(mins => $2)", [key, minutes]); if (r.n >= max) return false;
  await sql("insert into hits (key) values ($1)", [key]); if (Math.random() < .02) await sql("delete from hits where at < now() - interval '2 days'"); return true;
}
