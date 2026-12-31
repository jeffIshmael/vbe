import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { dbOn, sql } from "./db.js";

export const send = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });
export const stop = (message, status = 400, extra) => { throw Object.assign(new Error(message), { status, extra }); };
export const guard = f => async request => { try { const r = await f(request); return r instanceof Response ? r : send(r); } catch (e) { if (!e.status) console.error(e); return send({ error: e.status ? e.message : "Something went wrong on our side. Try again.", ...e.extra }, e.status ?? 500); } };
export const token = (n = 24) => randomBytes(n).toString("base64url");
export const newId = () => { const A = "abcdefghjkmnpqrstuvwxyz23456789"; return [...randomBytes(10)].map(b => A[b % A.length]).join(""); };
export const hash = s => createHash("sha256").update(s).digest("hex");
export const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
export function origin(r) { const h = r.headers.get("x-forwarded-host") ?? r.headers.get("host") ?? new URL(r.url).host, p = r.headers.get("x-forwarded-proto")?.split(",")[0] ?? new URL(r.url).protocol.replace(":", ""); return process.env.SITE_URL?.trim().replace(/\/+$/, "") || `${p}://${h}`; }
export const ip = r => (r.headers.get("x-real-ip") ?? r.headers.get("x-forwarded-for")?.split(",")[0] ?? "local").trim();
export const cookie = (r, name) => r.headers.get("cookie")?.split(/; */).find(c => c.startsWith(name + "="))?.slice(name.length + 1);
export const setCookie = (r, name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${origin(r).startsWith("https:") ? "; Secure" : ""}`;

/** Reads a JSON body. Refuses requests sent from another site's pages. */
export async function body(r, max = 30000) {
  const from = r.headers.get("origin"); if (from && from !== origin(r) && new URL(from).host !== (r.headers.get("x-forwarded-host") ?? r.headers.get("host"))) stop("That request came from another site.", 403);
  if (!/json/.test(r.headers.get("content-type") ?? "")) stop("We could not read that request.", 415); const raw = await r.text(); if (raw.length > max) stop("That is too long.", 413);
  try { const b = JSON.parse(raw); if (b && typeof b === "object") return b; } catch { /* falls through */ } return stop("We could not read that request.");
}
export const admin = u => !!u && (process.env.ADMIN_EMAILS ?? "").toLowerCase().split(/[\s,]+/).includes(u.email);
export async function who(r) { const t = cookie(r, "session"); if (!t || !dbOn()) return null; const [u] = await sql("select u.id, u.email, u.name, u.credits from sessions s join users u on u.id = s.user_id where s.hash = $1 and s.expires > now()", [hash(t)]); return u ?? null; }
export async function must(r) { return await who(r) ?? stop("Sign in first.", 401); }
