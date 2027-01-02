"""The same builder on your own computer, without Modal: npm run builder. Needs Godot 4.7.2 (set GODOT to its path) and Node.
There is no closed-off machine here, so use it only for your own prompts."""
import hmac, json, os, shutil, subprocess, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import play
from run import run
from team import ROOT

KEY = os.environ.get("BUILDER_KEY", "").strip()


def make(job: dict):
    with tempfile.TemporaryDirectory(prefix="city-") as pieces:
        def cut(spec):
            file = pieces + "/game.json"
            with open(file, "w") as f:
                json.dump(spec, f)
            subprocess.run(["node", str(ROOT / "tools/cut-city.mjs"), file, pieces], cwd=ROOT, check=True, timeout=280)
        photo = (lambda spec: play.photo(spec, pieces)) if shutil.which("xvfb-run") else (lambda spec: "")
        run(job, KEY, cut, lambda spec, seed, free: play.drive(spec, pieces, seed, free), photo)


class Door(BaseHTTPRequestHandler):
    def do_POST(self):
        ok = hmac.compare_digest(self.headers.get("authorization", "").encode(), f"Bearer {KEY}".encode())
        job = json.loads(self.rfile.read(int(self.headers.get("content-length", 0)))) if ok else None
        if ok:
            threading.Thread(target=make, args=(job,), daemon=True).start()
        body = json.dumps({"ok": ok}).encode()
        self.send_response(200 if ok else 401)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a): pass


if __name__ == "__main__":
    if not KEY or not os.environ.get("OPENROUTER_API_KEY"):
        sys.exit("Fill in OPENROUTER_API_KEY and BUILDER_KEY in .env first.")
    port = int(os.environ.get("BUILDER_PORT") or 8787)
    print(f"Builder ready at http://localhost:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), Door).serve_forever()
