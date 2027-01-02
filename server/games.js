import * as ai from "./ai.js"; import * as demo from "./demo.js"; import { buildSpec, cleanCity, cleanPlaces } from "./build-spec.js"; import { cityInText, cityNear, majorCities, pointInText, searchCities } from "./geo.js"; import { TYPES, validateSpec } from "../shared/spec.js";
import { guess, measure, most } from "./meter.js"; import { STARTERS } from "./starters.js"; import { allow, dbOn, sql } from "./db.js"; import { admin, body, guard, ip, must, newId, stop, who } from "./web.js";

const STARTER = new Set(STARTERS.map(s => s.id));
const promptOf = b => { const p = String(b?.prompt ?? "").trim(); if (p.length < 3) stop("Describe the game you want first."); if (p.length > 600) stop("Keep the prompt under 600 characters."); return p; };
const broke = u => { if (u.credits < most()) stop(`You need at least ${most()} credits to start. What your game does not use comes straight back.`, 402, { need: "credits" }); };
export const cities = guard(async r => {
  const q = new URL(r.url).searchParams, at = q.has("near") ? q.get("near").split(",").map(Number) : null; if (q.has("major")) return { cities: majorCities() };
  const p = at ? { lat: at[0], lon: at[1] } : pointInText(q.get("q") ?? ""); if (p || at) { const c = cityNear(p.lat, p.lon); return { cities: c ? [c] : [] }; } return { cities: searchCities(q.get("q") ?? "") };
});

/** Step one: what does this player want? Free, but only for people who could go on to make the game. */
export const brief = guard(async r => {
  const b = await body(r), u = await must(r), prompt = promptOf(b); broke(u); if (!await allow("brief:" + u.id, 40, 60)) stop("That is a lot of prompts in an hour. Take a short break and try again.", 429);
  const a = ai.aiOn() ? await ai.brief(prompt) : demo.brief(prompt); if (!a.cities.length) a.cities = cityInText(prompt); const at = pointInText(prompt), exact = at && cityNear(at.lat, at.lon); a.cities = [...(exact ? [exact] : []), ...a.cities].slice(0, 5); const cost = ai.aiOn() ? a.cost ?? 0 : guess(prompt, a); delete a.cost; const [n] = await sql("update users set unbilled = unbilled + $2 where id = $1 returning unbilled", [u.id, cost]); return { ...a, used: measure(Number(n.unbilled)) };
});
const REFUND = `with g as (update games set status = 'failed' where id = $1 and status in ('designing', 'testing') and user_id is not null returning id, user_id, credits), l as (insert into ledger (ref, user_id, delta, reason) select 'back:' || id, user_id, credits, $2 from g on conflict do nothing returning user_id, delta) update users set credits = credits + l.delta from l where users.id = l.user_id returning users.credits`;
/** Step two: set credits aside, design the game, then keep only what the work measured. All of it goes back if anything fails. */
export const design = guard(async r => {
  const b = await body(r), u = await must(r), prompt = promptOf(b), city = cleanCity(b.city) ?? stop("Choose a city first."), type = TYPES.includes(b.type) ? b.type : "delivery", places = cleanPlaces(b.places, city); if (places.length < 4) stop("We could not find enough places to drive to in this city. Try a bigger one.", 422);
  const id = newId(), hold = most(), [paid] = await sql(`with u as (update users set credits = credits - $5::int where id = $2 and credits >= $5::int returning id, unbilled), l as (insert into ledger (ref, user_id, delta, reason) select 'make:' || $1::text, id, -$5::int, 'Making a game' from u) insert into games (id, user_id, prompt, status, listed, credits) select $1::text, id, $3, 'designing', $4, $5::int from u returning (select unbilled from u) as unbilled`, [id, u.id, prompt, b.listed !== false, hold]); if (!paid) broke({ credits: 0 });
  try {
    const on = ai.aiOn(), d = on ? await ai.design(prompt, type, city, places) : demo.design(prompt, type, city, places), spec = buildSpec(d, city, places, on ? "ai" : "rules");
    const before = Number(paid.unbilled), cost = before + (on ? d.cost ?? 0 : guess([prompt, places.map(p => p.name)], d)), used = measure(cost);
    const [left] = await sql(`with g as (update games set spec = $2, title = $3, cost = $4, credits = $5::int, status = 'testing' where id = $1 and status = 'designing' returning user_id), l as (update ledger set delta = -$5::int, reason = $6 where ref = 'make:' || $1 and exists (select 1 from g)) update users set credits = credits + $7::int - $5::int, unbilled = greatest(0, unbilled - $8::numeric) from g where users.id = g.user_id returning credits`, [id, JSON.stringify(spec), spec.title, cost, used, `Made ${spec.title}`, hold, before]); if (!left) stop("This took too long.", 504); return { id, credits: left.credits, used };
  } catch (e) { await sql(REFUND, [id, "Credits returned: the design failed"]); if (e.status) e.message += " Your credits are back."; throw e; }
});

/** Only the settings a test drive may change are taken from the browser. Everything else stays as designed. */
function tuned(old, got) {
  const s = structuredClone(old), m = s.mission, g = got?.mission ?? {}, num = (o, k, v, hi) => { if (typeof o[k] === "number" && Number.isFinite(v) && v > 0 && v <= hi) o[k] = v; }; num(m, "timeLimitSec", g.timeLimitSec, 900); num(m, "target", g.target, m.target); num(m, "maxKm", g.maxKm, m.maxKm); num(m, "rivalSpeedKmh", g.rivalSpeedKmh, m.rivalSpeedKmh);
  num(s.police, "topSpeedKmh", got?.police?.topSpeedKmh, s.police.topSpeedKmh); num(s.police, "cars", got?.police?.cars, s.police.cars); const keep = Array.isArray(g.places) ? new Set(g.places.map(p => p?.name)) : null; if (keep) m.places = m.places.filter(p => keep.has(p.name)); s.tested = true; return s;
}
const card = g => ({ id: g.id, title: g.title, city: g.spec?.city?.name ?? "", country: g.spec?.city?.country ?? "", type: g.spec?.mission?.type ?? "", vehicle: g.spec?.car?.model ?? "", tagline: g.spec?.tagline ?? "", accent: g.spec?.accent ?? "", by: g.by ?? "Neon District", starter: STARTER.has(g.id), plays: g.plays, likes: g.likes, liked: !!g.liked, ...(g.own ? { used: g.credits } : {}), status: g.status, listed: g.listed, created: g.created, cover: STARTER.has(g.id) ? `/covers/${g.id}.jpg` : g.pic ? `/api/cover?id=${g.id}` : "" });
const COLS = "g.id, g.title, g.spec, g.plays, g.likes, g.status, g.listed, g.created, g.user_id, g.credits, g.user_id = $1 as own, g.cover is not null as pic, u.name as by, exists (select 1 from likes l where l.game_id = g.id and l.user_id = $1) as liked";
const starters = () => STARTERS.map(s => ({ ...s, title: s.spec.title, plays: 0, likes: 0, status: "ready", listed: true }));

export const games = guard(async r => {
  const q = new URL(r.url).searchParams, id = q.get("id"), u = await who(r);
  if (!dbOn()) { if (id) { const s = starters().find(x => x.id === id) ?? stop("We could not find that game.", 404); return { game: { ...card(s), prompt: s.prompt, mine: false }, spec: s.spec }; } return { games: q.has("mine") ? [] : starters().map(card), more: false }; }
  if (id) {
    const [g] = await sql(`select ${COLS}, g.prompt from games g left join users u on u.id = g.user_id where g.id = $2`, [u?.id ?? null, id]), mine = !!u && g?.user_id === u.id; if (!g || g.status === "failed" || (g.status !== "ready" && !mine)) stop(g?.status === "testing" ? "This game is still being made. Try the link again in a minute." : "We could not find that game.", 404); return { game: { ...card(g), prompt: g.prompt, mine }, spec: g.spec };
  }
  if (q.has("mine")) {
    if (!u) stop("Sign in first.", 401); for (const g of await sql("select id from games where user_id = $1 and status = 'designing' and created < now() - interval '5 minutes'", [u.id])) await sql(REFUND, [g.id, "Credits returned: the design failed"]);
    return { games: (await sql(`select ${COLS} from games g left join users u on u.id = g.user_id where g.user_id = $1 and g.status in ('testing', 'ready') order by g.created desc limit 200`, [u.id])).map(card), more: false };
  }
  const page = Math.max(0, Math.min(200, Math.floor(Number(q.get("page")) || 0))), type = TYPES.includes(q.get("type")) ? q.get("type") : null, find = (q.get("q") ?? "").trim().slice(0, 60).toLowerCase(), rows = await sql(`select ${COLS} from games g left join users u on u.id = g.user_id where g.status = 'ready' and g.listed and ($2::text is null or g.spec->'mission'->>'type' = $2) and ($3 = '' or position($3 in lower(g.title || ' ' || (g.spec->'city'->>'name') || ' ' || (g.spec->'city'->>'country'))) > 0) order by ${q.get("sort") === "new" ? "" : "g.likes * 3 + ln(g.plays + 1) desc, "}g.created desc, g.id limit 25 offset $4`, [u?.id ?? null, type, find, page * 24]);
  return { games: rows.slice(0, 24).map(card), more: rows.length > 24 };
});

export const change = guard(async r => {
  const b = await body(r, 700000), id = String(b.id ?? ""); if (b.do === "play") { if (!dbOn()) return { ok: true }; if (await allow(`play:${id}:${ip(r)}`, 1, 30)) await sql("update games set plays = plays + 1 where id = $1 and status = 'ready'", [id]); return { ok: true }; }
  const u = await must(r);
  if (b.do === "like") {
    const [g] = await sql("select id from games where id = $1 and status = 'ready'", [id]); if (!g) stop("We could not find that game.", 404);
    const [n] = b.on ? await sql("with l as (insert into likes (user_id, game_id) values ($1, $2) on conflict do nothing returning 1) update games set likes = likes + (select count(*)::int from l) where id = $2 returning likes", [u.id, id]) : await sql("with l as (delete from likes where user_id = $1 and game_id = $2 returning 1) update games set likes = greatest(0, likes - (select count(*)::int from l)) where id = $2 returning likes", [u.id, id]); return { likes: n.likes, liked: !!b.on };
  }
  const [g] = await sql("select id, spec, status, user_id from games where id = $1", [id]), mine = g?.user_id === u.id; if (!g || (!mine && !admin(u))) stop("We could not find that game.", 404);
  if (b.do === "list") { await sql("update games set listed = $2 where id = $1", [id, !!b.on]); return { listed: !!b.on }; }
  if (b.do === "delete") { if (STARTER.has(id)) stop("Starter games stay."); if (g.status !== "ready") stop("Finish this game first."); await sql("delete from games where id = $1", [id]); return { ok: true }; }
  if (!mine || g.status !== "testing") stop("This game is already finished.", 409);
  if (b.do === "failed") { if (!await allow("failed:" + u.id, 5, 1440)) stop("Several games have failed today. Write to us and we will sort out your credits.", 429); const [c] = await sql(REFUND, [id, "Credits returned: the game failed its test"]); return { credits: c?.credits ?? u.credits }; }
  if (b.do === "ready") {
    const spec = tuned(g.spec, b.spec), bad = validateSpec(spec); if (bad.length) { console.error(bad); stop("The finished game did not pass our checks."); }
    let pic = null; if (typeof b.cover === "string" && b.cover.length < 600000) { const c = Buffer.from(b.cover, "base64"); if (c.length > 500 && c[0] === 0xff && c[1] === 0xd8 && c[2] === 0xff) pic = c; } await sql("update games set spec = $2, cover = $3, status = 'ready' where id = $1 and status = 'testing'", [id, JSON.stringify(spec), pic]); return { ok: true };
  }
  return stop("We could not read that request.");
});
export async function cover(r) { const id = new URL(r.url).searchParams.get("id") ?? "", [g] = dbOn() ? await sql("select cover from games where id = $1 and status = 'ready'", [id]).catch(() => []) : []; return g?.cover ? new Response(g.cover, { headers: { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=86400, s-maxage=604800" } }) : new Response("Not found", { status: 404 }); }
