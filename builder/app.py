"""The game builder on Modal. Deploy it with `npm run builder:deploy`, which reads the keys from .env.

  start   the address the site calls; checks the shared key and hands the job on
  make    the coordinator and its agents; has the AI key, and never runs the code they write
  cut     loads the real city from Overture Maps
  drive   runs the made game in Godot, and photo takes its cover; no keys and no network, a fresh machine every time
"""
import hmac, json, os, shutil, subprocess, sys
from pathlib import Path

import modal

try:
    from fastapi import HTTPException, Request  # only needed on Modal
except ImportError:
    HTTPException = Request = None

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
GODOT = "https://github.com/godotengine/godot/releases/download/4.7.2-stable/Godot_v4.7.2-stable_linux.x86_64.zip"
app = modal.App("neon-district-builder")
cities = modal.Volume.from_name("neon-district-cities", create_if_missing=True)
secret = modal.Secret.from_dict({k: os.environ.get(k, "") for k in ("OPENROUTER_API_KEY", "OPENROUTER_MODEL", "BUILDER_KEY")})

skip = ["node_modules", "dist", ".git", ".data", ".env*", "**/.godot", "**/build", "public", "**/__pycache__"]
node = (modal.Image.debian_slim(python_version="3.13").apt_install("curl", "ca-certificates", "xz-utils")
        .run_commands("curl -fsSL https://nodejs.org/dist/v22.20.0/node-v22.20.0-linux-x64.tar.xz | tar -xJ -C /usr/local --strip-components=1")
        .pip_install("fastapi[standard]"))
team_image = (node.add_local_file(REPO / "package.json", "/app/package.json", copy=True).add_local_file(REPO / "package-lock.json", "/app/package-lock.json", copy=True)
              .run_commands("cd /app && npm ci --no-audit --no-fund").add_local_dir(REPO, "/app", ignore=skip, copy=True))
godot_image = (modal.Image.debian_slim(python_version="3.13").apt_install("curl", "ca-certificates", "unzip", "xvfb", "xauth", "libgl1", "libgl1-mesa-dri", "libegl1", "libfontconfig1", "libxcursor1", "libxinerama1", "libxrandr2", "libxi6", "libxkbcommon0", "libasound2")
               .run_commands(f"curl -fsSL -o /tmp/g.zip {GODOT} && unzip -q /tmp/g.zip -d /opt && mv /opt/Godot_v4.7.2-stable_linux.x86_64 /usr/local/bin/godot && rm /tmp/g.zip")
               .add_local_dir(REPO / "godot", "/app/godot", ignore=["**/.godot", "build"], copy=True)
               .run_commands("godot --headless --path /app/godot --import")
               .add_local_dir(REPO / "builder", "/app/builder", ignore=["**/__pycache__"], copy=True))
sys.path[:0] = [str(HERE), "/app/builder"]
closed = dict(image=godot_image, volumes={"/cities": cities.read_only()}, block_network=True, restrict_modal_access=True, single_use_containers=True, allow_pickle=False, timeout=240, cpu=2, memory=3072)


@app.function(image=team_image, volumes={"/cities": cities}, timeout=300, cpu=2, memory=3072)
def cut(game: str, spec: dict):
    Path("/tmp/game.json").write_text(json.dumps(spec))
    subprocess.run(["node", "tools/cut-city.mjs", "/tmp/game.json", f"/cities/{game}"], cwd="/app", check=True, timeout=280)
    cities.commit()


@app.function(image=team_image, volumes={"/cities": cities}, timeout=120)
def forget(game: str):
    cities.reload()
    shutil.rmtree(f"/cities/{game}", ignore_errors=True)
    cities.commit()


@app.function(**closed)
def drive(game: str, spec: str, seed: int, free: bool) -> str:
    import play
    return json.dumps(play.drive(json.loads(spec), f"/cities/{game}", seed, free))


@app.function(**closed)
def photo(game: str, spec: str) -> str:
    import play
    return play.photo(json.loads(spec), f"/cities/{game}")


@app.function(image=team_image, secrets=[secret], timeout=1500)
def make(job: dict):
    from run import run
    game = job["id"]
    try:
        run(job, os.environ["BUILDER_KEY"], lambda spec: cut.remote(game, spec),
            lambda spec, seed, free: json.loads(drive.remote(game, json.dumps(spec), seed, free)), lambda spec: photo.remote(game, json.dumps(spec)))
    finally:
        forget.spawn(game)


@app.function(image=team_image, secrets=[secret])
@modal.fastapi_endpoint(method="POST")
def start(job: dict, request: Request):
    key = os.environ["BUILDER_KEY"]
    if not key or not hmac.compare_digest(request.headers.get("authorization", "").encode(), f"Bearer {key}".encode()):
        raise HTTPException(401, "Wrong key")
    make.spawn(job)
    return {"ok": True}
