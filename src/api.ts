/** What the server says about a game in a list. */
export interface Card { id: string; title: string; city: string; country: string; type: "" | "taxi" | "delivery" | "race" | "escape"; vehicle: string; tagline: string; accent: string; by: string; starter: boolean; plays: number; likes: number; liked: boolean; status: "ready" | "testing" | "building"; listed: boolean; created?: string; used?: number; cover: string }
export interface User { id: string; email: string; name: string; credits: number; admin: boolean }
export interface Site { ai: boolean; google: boolean; email: boolean; price: number; currency: string; min: number; max: number; hold: number; team?: boolean; test?: boolean; open: boolean }
export class ApiError extends Error { constructor(m: string, public status: number, public need = "") { super(m); } }
export async function api<T>(path: string, body?: unknown): Promise<T> {
  let r: Response; try { r = await fetch("/api/" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined); } catch { throw new ApiError("We could not reach the server. Check your connection and try again.", 0); }
  const j = await r.json().catch(() => null); if (!r.ok || !j) throw new ApiError(j?.error ?? "Something went wrong. Try again.", r.status, j?.need); return j;
}
