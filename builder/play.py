"""Runs a game in Godot without a screen: checks its scripts, has the test driver play it, and takes the cover picture.
Scripts written by AI run here, so on Modal this happens on a machine with no keys and no network (see app.py)."""
import base64, json, os, re, subprocess, tempfile
from pathlib import Path

GAME = Path(os.environ.get("GAME_DIR") or Path(__file__).resolve().parent.parent / "godot")
GODOT = os.environ.get("GODOT") or "godot"


def _run(args: list[str], seconds: int) -> tuple[str, bool]:
    try:
        r = subprocess.run(args, capture_output=True, text=True, errors="replace", timeout=seconds, cwd="/tmp")
        return r.stdout + r.stderr, False
    except subprocess.TimeoutExpired as e:
        text = lambda b: b.decode("utf8", "replace") if isinstance(b, bytes) else b or ""
        return text(e.stdout) + text(e.stderr), True


def problems(log: str) -> list[str]:
    """The script errors in a Godot log, each once, with the file and line they came from."""
    out, lines = [], log.splitlines()
    for i, line in enumerate(lines):
        if "SCRIPT ERROR:" not in line:
            continue
        where = next((m for l in lines[i + 1:i + 8] if (m := re.search(r"res://made/(\w+)\.gd:(\d+)", l))), None)
        text = line.split("SCRIPT ERROR:", 1)[1].strip()
        text = f"{where[1]} line {where[2]}: {text}" if where else text
        if text not in out:
            out.append(text)
    return out[:12]


def drive(spec: dict, pieces: str, seed=1, free=False) -> dict:
    """One whole game by the test driver, much faster than real time. With `free` the clock does not matter."""
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / "game.json"
        file.write_text(json.dumps(spec))
        log, late = _run([GODOT, "--headless", "--path", str(GAME), "--", "--test", f"--spec={file}", f"--pieces={pieces}", f"--seed={seed}", *(["--free"] if free else [])], 150)
    found = re.search(r"^game: tested (\{.*\})$", log, re.M)
    out = json.loads(found[1]) if found else {"won": False, "marks": [], "seconds": 0, "money": 0, "broken": []}
    out["problems"] = problems(log)
    if not found and not out["problems"]:
        out["problems"] = ["The game froze. A loop in a script may never end, or too much happens in tick." if late else "The game stopped before the test drive ended. " + log[-400:]]
    return out


def photo(spec: dict, pieces: str) -> str:
    """The cover picture as base64 JPEG, or an empty string. Needs Xvfb and Mesa."""
    with tempfile.TemporaryDirectory() as tmp:
        file, shot = Path(tmp) / "game.json", Path(tmp) / "cover.jpg"
        file.write_text(json.dumps(spec))
        log, _ = _run(["xvfb-run", "-a", "-s", "-screen 0 880x550x24", GODOT, "--path", str(GAME), "--rendering-driver", "opengl3", "--audio-driver", "Dummy", "--resolution", "880x550", "--", f"--photo={shot}", f"--spec={file}", f"--pieces={pieces}"], 120)
        if shot.exists() and shot.stat().st_size < 400_000:
            return base64.b64encode(shot.read_bytes()).decode()
        print("No cover picture:", log[-500:])
        return ""
