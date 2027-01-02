import { randomInt } from "node:crypto";
import { allow, dbOn, live, sql } from "./db.js";
import { admin, body, cookie, guard, hash, ip, must, newId, origin, same, send, setCookie, stop, token, who } from "./web.js";
import { aiOn } from "./ai.js"; import { buying } from "./credits.js";

const env = k => process.env[k]?.trim();
export const googleOn = () => dbOn() && !!(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));
/** Without an email service, codes are only printed in the terminal, and only on your own computer. */
export const emailOn = () => dbOn() && (!!(env("RESEND_API_KEY") && env("EMAIL_FROM")) || !live());
const safe = p => typeof p === "string" && /^\/(?![\/\\])[\w\-/?=&]*$/.test(p) ? p : "/home", DAYS = 60;

async function enter(request, email, name) {
  const [u] = await sql("insert into users (id, email, name) values ($1, $2, $3) on conflict (email) do update set email = excluded.email returning id", [newId(), email, (name?.trim() || `Player ${randomInt(1000, 9999)}`).slice(0, 40)]);
  const t = token(32); await sql("insert into sessions (hash, user_id, expires) values ($1, $2, now() + make_interval(days => $3))", [hash(t), u.id, DAYS]); await sql("delete from sessions where expires < now()"); return setCookie(request, "session", t, DAYS * 86400);
}
async function mail(to, code) {
  if (!env("RESEND_API_KEY") || !env("EMAIL_FROM")) { console.log(`\n  Sign-in code for ${to}: ${code}\n`); return; }
  const r = await fetch((env("RESEND_BASE_URL") || "https://api.resend.com") + "/emails", { method: "POST", signal: AbortSignal.timeout(12000), headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: env("EMAIL_FROM"), to: [to], subject: `${code} is your Neon District code`, text: `Your Neon District sign-in code is ${code}\n\nIt works for 10 minutes. If you did not ask for it, you can ignore this email.` }) });
  if (!r.ok) { console.error("email failed:", r.status, (await r.text()).slice(0, 300)); stop("We could not send that email. Check the address and try again.", 502); }
}

export const me = guard(async r => { const u = await who(r); return { user: u && { ...u, admin: admin(u) || !live() }, site: { ai: aiOn(), google: googleOn(), email: emailOn(), ...buying(u) } }; });

/** Email sign-in: ask for a code, then hand it back. Also signing out and changing your name. */
export const auth = guard(async r => {
  const b = await body(r, 4000);
  if (b.do === "out") { const t = cookie(r, "session"); if (t && dbOn()) await sql("delete from sessions where hash = $1", [hash(t)]); return send({ ok: true }, 200, { "Set-Cookie": setCookie(r, "session", "", 0) }); }
  if (b.do === "name") { const u = await must(r), name = String(b.name ?? "").replace(/\s+/g, " ").trim().slice(0, 40); if (!name) stop("Type a name first."); await sql("update users set name = $2 where id = $1", [u.id, name]); return { name }; }
  if (!emailOn()) stop("Email sign-in is not switched on yet.", 503); const email = String(b.email ?? "").trim().toLowerCase(); if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(email) || email.length > 200) stop("Check that email address.");
  if (b.do === "send") {
    if (!await allow("mail:" + email, 5, 60) || !await allow("mailip:" + ip(r), 20, 60)) stop("Too many codes requested. Wait an hour and try again.", 429);
    const code = String(randomInt(1e6)).padStart(6, "0");
    await sql("insert into codes (email, hash, expires) values ($1, $2, now() + interval '10 minutes') on conflict (email) do update set hash = excluded.hash, expires = excluded.expires, tries = 0", [email, hash(email + code)]); await mail(email, code); return { sent: true, terminal: !env("RESEND_API_KEY") };
  }
  if (b.do === "code") {
    if (!await allow("code:" + ip(r), 60, 60)) stop("Too many tries. Wait an hour and try again.", 429); const [c] = await sql("update codes set tries = tries + 1 where email = $1 and expires > now() and tries < 6 returning hash", [email]);
    if (!c) stop("That code has expired. Ask for a new one."); if (!same(c.hash, hash(email + String(b.code ?? "").replace(/\D/g, "")))) stop("That code is not right."); const [once] = await sql("delete from codes where email = $1 and hash = $2 returning email", [email, c.hash]); if (!once) stop("That code has been used. Ask for a new one."); return send({ ok: true }, 200, { "Set-Cookie": await enter(r, email) });
  }
  return stop("We could not read that request.");
});

/** Google sign-in. The same address starts it and receives the answer. */
export async function google(r) {
  const go = (to, ...cookies) => { const h = new Headers({ Location: to, "Cache-Control": "no-store" }); for (const c of cookies) h.append("Set-Cookie", c); return new Response(null, { status: 302, headers: h }); };
  const q = new URL(r.url).searchParams, back = origin(r) + "/api/google", gone = setCookie(r, "gstate", "", 0), fail = () => go("/signin?failed=google", gone); if (!googleOn()) return go("/signin?failed=google");
  if (!q.has("code") && !q.has("error")) {
    const state = token(), verifier = token(40), challenge = Buffer.from(hash(verifier), "hex").toString("base64url");
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth"); u.search = new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), redirect_uri: back, response_type: "code", scope: "openid email profile", state, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account" }).toString();
    return go(u.href, setCookie(r, "gstate", `${state}.${verifier}.${Buffer.from(safe(q.get("next"))).toString("base64url")}`, 600));
  }
  try {
    const [state, verifier, next] = (cookie(r, "gstate") ?? "").split("."); if (!state || !q.get("code") || !same(state, q.get("state") ?? "")) return fail();
    const t = await fetch(env("GOOGLE_TOKEN_URL") || "https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(12000), body: new URLSearchParams({ code: q.get("code"), client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), redirect_uri: back, grant_type: "authorization_code", code_verifier: verifier }) }), j = await t.json(); if (!j.id_token) { console.error("google sign-in failed:", j.error, j.error_description); return fail(); }
    const c = JSON.parse(Buffer.from(j.id_token.split(".")[1], "base64url").toString()); // straight from Google over a private connection, so the signature needs no second check
    if (c.aud !== env("GOOGLE_CLIENT_ID") || !/^(https:\/\/)?accounts\.google\.com$/.test(c.iss) || c.exp * 1000 < Date.now() || !c.email || c.email_verified !== true) return fail();
    return go(safe(Buffer.from(next ?? "", "base64url").toString()), await enter(r, c.email.toLowerCase(), c.given_name || c.name), gone);
  } catch (e) { console.error(e); return fail(); }
}
