import { defineConfig, loadEnv } from "vite";
import { pathToFileURL } from "node:url";

/** Runs the files in /api and the site's addresses on your own computer, the way Vercel does on the live site. */
const local = () => {
  const use = server => {
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url, "http://localhost"); if (url.pathname === "/play" || /^\/g\/[\w-]+$/.test(url.pathname)) { req.url = "/play.html" + url.search; return next(); } if (/^\/(home|games|explore|credits|signin)$/.test(url.pathname)) { req.url = "/index.html" + url.search; return next(); }
      const name = url.pathname.match(/^\/api\/([a-z]+)$/)?.[1]; if (!name) return next();
      const mod = await import(pathToFileURL(`${process.cwd()}/api/${name}.js`).href).catch(e => { if (e.code !== "ERR_MODULE_NOT_FOUND") console.error(e); }), f = mod?.[req.method]; if (!f) { res.statusCode = mod ? 405 : 404; return res.end(); }
      const chunks = []; for await (const c of req) chunks.push(c); const out = await f(new Request(url, { method: req.method, headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)])), body: chunks.length ? Buffer.concat(chunks) : undefined }));
      res.statusCode = out.status; out.headers.forEach((v, k) => { if (k !== "set-cookie") res.setHeader(k, v); }); const c = out.headers.getSetCookie(); if (c.length) res.setHeader("Set-Cookie", c); res.end(Buffer.from(await out.arrayBuffer()));
    });
  };
  return { name: "local-api", configureServer: use, configurePreviewServer: use };
};
export default defineConfig(({ mode }) => {
  process.env.VBEGAME_LOCAL = "1";
  for (const [k, v] of Object.entries(loadEnv(mode, process.cwd(), ""))) if (v) process.env[k] ??= v;
  return { appType: "mpa", plugins: [local()], worker: { format: "es" }, build: { target: "es2022", chunkSizeWarningLimit: 900, rollupOptions: { input: { main: "index.html", play: "play.html" } } } };
});
