import type { GameSpec } from "../shared/spec.js";
// A whole game fits in its own link, so sharing needs no database.
const pipe = async (b: BufferSource, t: GenericTransformStream) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>)).arrayBuffer());
export async function pack(s: GameSpec) { const b = await pipe(new TextEncoder().encode(JSON.stringify(s)), new CompressionStream("deflate-raw")); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
export async function unpack(h: string): Promise<unknown> { const b = Uint8Array.from(atob(h.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)); if (b.length > 2e4) throw new Error("too long"); return JSON.parse(new TextDecoder().decode(await pipe(b, new DecompressionStream("deflate-raw")))); }
