// Everyone starts with no credits and buys what they need; there is no subscription. meter.js decides how many a game takes.
import { createHmac } from "node:crypto";
import { allow, live, sql } from "./db.js";
import { aiOn } from "./ai.js"; import { most } from "./meter.js"; import { teamOn } from "./build.js";
import { admin, body, guard, must, newId, origin, same, stop } from "./web.js";

const env = k => process.env[k]?.trim(), key = () => env("PAYSTACK_SECRET_KEY") ? "paystack" : env("STRIPE_SECRET_KEY") ? "stripe" : "";
/** The price of one credit, such as CREDIT_PRICE=5 with CREDIT_CURRENCY=KES. Nothing is on sale until a price, a payment key and the AI key are all set. */
export function buying() { const price = Number(env("CREDIT_PRICE")) || 0, currency = (env("CREDIT_CURRENCY") || "USD").toUpperCase(), min = Math.max(1, Math.floor(Number(env("MIN_CREDITS")) || most(teamOn()))); return { price, currency, min, max: Math.max(5000, min), hold: most(teamOn()), team: teamOn(), open: !!key() && price > 0 && aiOn() }; }

async function call(path, data, form) {
  const pay = key(), base = pay === "paystack" ? env("PAYSTACK_BASE_URL") || "https://api.paystack.co" : env("STRIPE_BASE_URL") || "https://api.stripe.com";
  const r = await fetch(base + path, { method: data ? "POST" : "GET", signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${env(pay === "paystack" ? "PAYSTACK_SECRET_KEY" : "STRIPE_SECRET_KEY")}`, ...(data && !form ? { "Content-Type": "application/json" } : {}) }, body: data ? (form ? new URLSearchParams(data) : JSON.stringify(data)) : undefined }), j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(pay, r.status, JSON.stringify(j).slice(0, 300)); stop("The payment service did not answer. You have not been charged. Try again.", 502); } return j;
}
/** Asks the payment service itself whether an order was paid in full, then adds the credits. Safe to run many times: an order only ever counts once. */
async function settle(ref) {
  const [o] = await sql("select * from orders where ref = $1", [ref]); if (!o) return null; if (o.paid) return o;
  let paid = false; if (o.provider !== key()) return o;
  if (o.provider === "paystack") { const { data: d } = await call("/transaction/verify/" + encodeURIComponent(ref)); paid = d?.status === "success" && Number(d.amount) >= o.amount && d.currency === o.currency; }
  else { const s = await call("/v1/checkout/sessions/" + encodeURIComponent(o.session ?? "")); paid = s.payment_status === "paid" && Number(s.amount_total) >= o.amount && String(s.currency).toUpperCase() === o.currency && s.client_reference_id === ref; }
  if (paid) await sql(`with o as (update orders set paid = true where ref = $1 and not paid returning *), l as (insert into ledger (ref, user_id, delta, reason) select 'buy:' || ref, user_id, credits, 'Bought credits' from o on conflict do nothing returning user_id, delta) update users set credits = credits + l.delta from l where users.id = l.user_id`, [ref]);
  return { ...o, paid };
}

export const history = guard(async r => { const u = await must(r); return { credits: u.credits, rows: await sql("select delta, reason, created from ledger where user_id = $1 order by created desc limit 50", [u.id]) }; });
export const credits = guard(async r => {
  const b = await body(r, 2000), u = await must(r);
  if (b.do === "test") { if (live() && !admin(u)) stop("Only the site's owner can do that.", 403); const n = Math.max(100, most(teamOn())); await sql("with l as (insert into ledger (ref, user_id, delta, reason) values ($1, $2, $3::int, 'Test credits') returning user_id) update users set credits = credits + $3::int from l where users.id = l.user_id", ["test:" + newId(), u.id, n]); return { credits: u.credits + n }; }
  if (b.do === "check") { const o = await settle(String(b.ref ?? "").slice(0, 60)); if (!o || o.user_id !== u.id) stop("We could not find that payment.", 404); return { paid: o.paid, credits: (await must(r)).credits, bought: o.credits }; }
  const s = buying(), n = Math.floor(Number(b.credits)); if (!s.open) stop("Credits are not on sale yet.", 503); if (!(n >= s.min && n <= s.max)) stop(`Choose from ${s.min} to ${s.max} credits.`); if (!await allow("buy:" + u.id, 20, 60)) stop("Too many payment attempts. Wait an hour and try again.", 429);
  const ref = "nd" + newId() + newId(), amount = Math.round(n * s.price * 100), pay = key(), back = `${origin(r)}/credits?paid=${ref}`; await sql("insert into orders (ref, user_id, credits, amount, currency, provider) values ($1, $2, $3, $4, $5, $6)", [ref, u.id, n, amount, s.currency, pay]);
  if (pay === "paystack") { const { data } = await call("/transaction/initialize", { email: u.email, amount: String(amount), currency: s.currency, reference: ref, callback_url: back }); return { url: data.authorization_url }; }
  const c = await call("/v1/checkout/sessions", { mode: "payment", success_url: back, cancel_url: origin(r) + "/credits", client_reference_id: ref, customer_email: u.email, "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": s.currency.toLowerCase(), "line_items[0][price_data][unit_amount]": String(amount), "line_items[0][price_data][product_data][name]": `${n} Neon District credits` }, true); await sql("update orders set session = $2 where ref = $1", [ref, c.id]); return { url: c.url };
});
/** The payment service calls this after a payment, which covers players who close the page before coming back. */
export const webhook = guard(async r => {
  const raw = await r.text(); let ref, j;
  if (key() === "paystack") { if (!same(createHmac("sha512", env("PAYSTACK_SECRET_KEY")).update(raw).digest("hex"), r.headers.get("x-paystack-signature") ?? "")) stop("Bad signature.", 401); j = JSON.parse(raw); ref = j.data?.reference; }
  else if (key() === "stripe" && env("STRIPE_WEBHOOK_SECRET")) { const p = (r.headers.get("stripe-signature") ?? "").split(",").map(x => x.trim().split("=")), t = p.find(x => x[0] === "t")?.[1], good = createHmac("sha256", env("STRIPE_WEBHOOK_SECRET")).update(`${t}.${raw}`).digest("hex"); if (Math.abs(Date.now() / 1000 - Number(t)) > 600 || !p.some(x => x[0] === "v1" && same(x[1], good))) stop("Bad signature.", 401); j = JSON.parse(raw); ref = j.data?.object?.client_reference_id; }
  else stop("Not switched on.", 503); if (ref) await settle(String(ref)); return { ok: true };
});
