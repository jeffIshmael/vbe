"""Sends what the team does back to the site, as it happens."""
import json, threading, time, urllib.error, urllib.request


class Cancelled(Exception):
    """The site no longer wants this game."""


class Report:
    def __init__(self, url: str, key: str, game: str):
        self.url, self.key, self.game, self.n = url, key, game, 0
        self._lock = threading.Lock()

    def _send(self, data: dict, tries: int) -> dict:
        body = json.dumps({"id": self.game, **data}).encode()
        for i in range(tries):
            if i:
                time.sleep(min(20, 2 ** i))
            try:
                with urllib.request.urlopen(urllib.request.Request(self.url, body, {"Authorization": "Bearer " + self.key, "Content-Type": "application/json"}), timeout=30) as r:
                    return json.load(r)
            except urllib.error.HTTPError as e:
                print("The site answered", e.code, e.read()[:200])
                if e.code in (404, 409):
                    raise Cancelled() from e
                if e.code < 500 and e.code != 429:
                    return {}
            except (OSError, ValueError) as e:
                print("The site did not answer:", repr(e))
        return {}

    def step(self, who: str, state: str, text: str, cost: float):
        with self._lock:
            self.n += 1
            print(f"[{who}] {state}: {text} (${cost:.3f})")
            self._send({"step": {"n": self.n, "who": who, "state": state, "text": text}, "cost": cost}, 2)

    def done(self, result: dict):
        self._send({"done": result}, 6)

    def failed(self, why: str, cost: float):
        self._send({"failed": why, "cost": cost}, 6)
