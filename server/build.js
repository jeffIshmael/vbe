// The AI team on Modal: hands it a game to make, and takes in what it reports while it works.
import { aiOn } from "./ai.js"; import { allow, sql } from "./db.js"; import { measure } from "./meter.js"; import { body, guard, must, origin, same, stop } from "./web.js"; import { validateSpec } from "../shared/spec.js";

const env = k => process.env[k]?.trim();
export const teamOn = () => aiOn() && !!(env("BUILDER_URL") && env("BUILDER_KEY"));
/** The kinds of game the Godot base game can play. Races and getaways still use the one-call designer. */
export const teamMakes = type => teamOn() && (type === "delivery" || type === "taxi");
export const WHO = ["coordinator", "designer", "world", "gameplay", "scenery", "tester"];
const STALE = "interval '30 minutes'";

/** Gives back everything a game took, once. `why` goes in the credit history. */
export const REFUND = `with g as (update games set status = 'failed' where id = $1 and status in ('designing', 'testing', 'building') and user_id is not null returning id, user_id, credits), l as (insert into ledger (ref, user_id, delta, reason) select 'back:' || id, user_id, credits, $2 from g on conflict do nothing returning user_id, delta) update users set credits = credits + l.delta from l where users.id = l.user_id returning users.credits`;
/** Settles the bill of a designed game: keeps what it used, gives the rest of the hold back, and moves it on to its next status. */
export async function settleGame(id, spec, cost, used, before, next, pic = null) {
  const [left] = await sql(`with old as (select id, credits from games where id = $1), g as (update games set spec = $2, title = $3, cost = $4, credits = $5::int, status = $8, cover = $9 where id = $1 and status in ('designing', 'building') returning user_id), l as (update ledger set delta = -$5::int, reason = $6 where ref = 'make:' || $1 and exists (select 1 from g)) update users set credits = users.credits + old.credits - $5::int, unbilled = greatest(0, unbilled - $7::numeric) from g, old where users.id = g.user_id returning users.credits`, [id, JSON.stringify(spec), spec.title, cost, used, `Made ${spec.title}`, before, next, pic]); return left?.credits;
}
/** Games whose builder went silent give their credits back. */
export async function clearStale(user) { for (const g of await sql(`select id from games where user_id = $1 and ((status = 'designing' and created < now() - interval '5 minutes') or (status = 'building' and created < now() - ${STALE}))`, [user])) { await sql(REFUND, [g.id, "Credits returned: the game was not finished"]); await sql("update games set why = 'It took too long, so we stopped.' where id = $1 and why = ''", [g.id]); } }

export async function startTeam(r, game, { prompt, type, city, places, budget }) {
  let why; try {
    const a = await fetch(env("BUILDER_URL"), { method: "POST", signal: AbortSignal.timeout(40000), headers: { Authorization: `Bearer ${env("BUILDER_KEY")}`, "Content-Type": "application/json" }, body: JSON.stringify({ id: game, prompt, type, city, places, budget, callback: origin(r) + "/api/build" }) }); if (a.ok) return; why = a.status + " " + (await a.text()).slice(0, 200);
  } catch (e) { why = String(e); } console.error("The game builder did not start:", why); stop("The game builder did not answer. Try again in a moment.", 502);
}

/** What the page shows while a game is being made. Only its owner can look. */
export const progress = guard(async r => {
  const u = await must(r), id = new URL(r.url).searchParams.get("id") ?? ""; await clearStale(u.id);
  const [g] = await sql("select id, title, prompt, status, steps, cost, why, credits, prior from games where id = $1 and user_id = $2", [id, u.id]); if (!g) stop("We could not find that game.", 404);
  return { id, title: g.title, prompt: g.prompt, status: g.status, steps: g.steps, why: g.why, used: g.status === "building" ? (g.steps.length ? measure(Number(g.prior) + Number(g.cost), true) : 0) : g.status === "failed" ? 0 : g.credits, credits: (await must(r)).credits };
});

/** The builder's reports: each step as it happens, then the finished game or the reason there is none. */
export const reported = guard(async r => {
  if (!env("BUILDER_KEY") || !same(r.headers.get("authorization") ?? "", "Bearer " + env("BUILDER_KEY"))) stop("Wrong key.", 401);
  const b = await body(r, 900000), id = String(b.id ?? ""), cost = Math.max(0, Number(b.cost ?? b.done?.cost) || 0), [g] = await sql("select id, status, prior from games where id = $1", [id]); if (!g) stop("No such game.", 404);
  if (b.done && g.status === "ready") return { ok: true }; if (b.failed && g.status === "failed") return { ok: true }; if (g.status !== "building") stop("This game is not being made any more.", 409);
  if (b.step) {
    const s = b.step, step = { n: Math.floor(Number(s.n)) || 0, who: WHO.includes(s.who) ? s.who : "coordinator", state: ["start", "done", "fail"].includes(s.state) ? s.state : "start", text: String(s.text ?? "").slice(0, 200), at: Date.now() };
    await sql("update games set steps = steps || $2::jsonb, cost = greatest(cost, $3) where id = $1 and status = 'building' and jsonb_array_length(steps) < 120", [id, JSON.stringify([step]), cost]); return { ok: true };
  }
  const end = async (why, note) => { await sql("update games set why = $2, cost = greatest(cost, $3) where id = $1", [id, why, cost]); await sql(REFUND, [id, note]); };
  if (b.failed) { await end(String(b.failed).slice(0, 200), "Credits returned: the game could not be made"); return { ok: true }; }
  if (b.done) {
    const spec = b.done.spec, bad = validateSpec(spec); if (!spec?.tested) bad.push("not tested"); if (bad.length) { console.error("The builder sent a game we cannot use:", bad); await end("The finished game did not pass our checks.", "Credits returned: the game did not pass our checks"); return { ok: true }; }
    const c = typeof b.done.cover === "string" ? Buffer.from(b.done.cover, "base64") : Buffer.alloc(0), pic = c.length > 500 && c[0] === 0xff && c[1] === 0xd8 && c[2] === 0xff ? c : null, total = Number(g.prior) + cost;
    await settleGame(id, spec, total, measure(total, true), Number(g.prior), "ready", pic); return { ok: true };
  } return stop("We could not read that report.");
});
