// Puts the game builder on Modal: npm run builder:deploy
// Installs Modal's tool in .venv-modal the first time, since many computers do not allow "pip install" outside such a folder.
// Reads the keys from .env, makes the shared BUILDER_KEY if there is none yet, and writes BUILDER_URL back into .env.
import { spawnSync } from "node:child_process"; import { randomBytes } from "node:crypto"; import { existsSync, readFileSync, writeFileSync } from "node:fs";
if (!existsSync(".env")) { console.error("Copy .env.example to .env and fill in your keys first."); process.exit(1); }
const read = () => Object.fromEntries(readFileSync(".env", "utf8").split(/\r?\n/).map(l => l.match(/^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2].replace(/^(["'])(.*)\1$/, "$2")]));
const write = (k, v) => { const t = readFileSync(".env", "utf8"), line = `${k}=${v}`, re = new RegExp(`^\\s*${k}\\s*=.*$`, "m"); writeFileSync(".env", re.test(t) ? t.replace(re, () => line) : t.replace(/\n?$/, "\n") + line + "\n"); };
let env = read(); const missing = ["MODAL_TOKEN_ID", "MODAL_TOKEN_SECRET", "OPENROUTER_API_KEY"].filter(k => !env[k]); if (missing.length) { console.error("Fill these in in .env first: " + missing.join(", ")); process.exit(1); }
if (!env.BUILDER_KEY) { write("BUILDER_KEY", randomBytes(32).toString("base64url")); env = read(); console.log("Made a BUILDER_KEY and saved it in .env."); }
const keys = Object.fromEntries(["MODAL_TOKEN_ID", "MODAL_TOKEN_SECRET", "OPENROUTER_API_KEY", "OPENROUTER_MODEL", "BUILDER_KEY"].filter(k => env[k]).map(k => [k, env[k]]));
const win = process.platform === "win32", mine = win ? ".venv-modal\\Scripts\\python.exe" : ".venv-modal/bin/python", has = p => spawnSync(p, ["-c", "import modal"]).status === 0, run = (p, a) => spawnSync(p, a, { stdio: "inherit" }).status === 0;
let python = [win ? "python" : "python3", mine].find(has);
if (!python) {
  const base = (win ? ["python", "py"] : ["python3", "python3.14", "python3.13", "python3.12", "python3.11"]).find(p => spawnSync(p, ["-c", "import sys; sys.exit(sys.version_info < (3, 11))"]).status === 0); if (!base) { console.error("This needs Python 3.11 or newer. On a Mac: brew install python"); process.exit(1); }
  console.log("Installing Modal's tool in .venv-modal (only the first time)..."); if (!run(base, ["-m", "venv", "--clear", ".venv-modal"]) || !run(mine, ["-m", "pip", "install", "-q", "--disable-pip-version-check", "modal"])) { console.error("Modal's tool could not be installed. The reason is above."); process.exit(1); }
  python = mine;
}
const r = spawnSync(python, ["-m", "modal", "deploy", "builder/app.py"], { env: { ...process.env, ...keys, PYTHONIOENCODING: "utf8" }, encoding: "utf8", stdio: ["inherit", "pipe", "pipe"] }), text = (r.stdout ?? "") + (r.stderr ?? ""); console.log(text);
if (r.status) { console.error("The builder was not deployed. The reason is above."); process.exit(1); }
const url = text.replace(/\x1b\[[0-9;]*m/g, "").replace(/\s+/g, "").match(/https:\/\/[a-z0-9-]+?-start(?:-[a-z0-9]+)?\.modal\.run/)?.[0]; if (!url) { console.error("Deployed, but its address was not in the text above. Copy the address that ends in .modal.run into BUILDER_URL in .env."); process.exit(1); }
write("BUILDER_URL", url); console.log(`The builder is ready. BUILDER_URL is saved in .env.\nNow add BUILDER_URL and BUILDER_KEY from .env to Vercel's environment variables, and redeploy the site.`);
