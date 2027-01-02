"""Talks to the AI through OpenRouter and keeps count of what it costs."""
import json, os, threading, time, urllib.error, urllib.request

MODEL = "openai/gpt-6.3-astra"


class Stop(Exception):
    """The work cannot go on. The message is shown to the player."""


class AI:
    def __init__(self, budget: float):
        self.budget, self.cost, self.calls = budget, 0.0, 0
        self._lock = threading.Lock()

    def ask(self, name: str, system: str, content: str, schema: dict, effort="low", most=6000) -> dict:
        """One question with a fixed shape of answer. `schema` maps each field to its JSON schema."""
        if self.cost >= self.budget:
            raise Stop("This game needed more AI work than one game may use.")
        shape = {"type": "object", "properties": schema, "required": list(schema), "additionalProperties": False}
        body = json.dumps({
            "model": os.environ.get("OPENROUTER_MODEL", "").strip() or MODEL,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}],
            "max_tokens": most, "reasoning": {"effort": effort}, "usage": {"include": True},
            "response_format": {"type": "json_schema", "json_schema": {"name": name, "strict": True, "schema": shape}},
            "provider": {"require_parameters": True},
        }).encode()
        url = (os.environ.get("OPENROUTER_BASE_URL", "").strip() or "https://openrouter.ai/api/v1") + "/chat/completions"
        why = ""
        for attempt in range(3):
            if attempt:
                time.sleep(2 * attempt)
            request = urllib.request.Request(url, body, {"Authorization": "Bearer " + os.environ["OPENROUTER_API_KEY"].strip(), "Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(request, timeout=300) as r:
                    answer = json.load(r)
            except urllib.error.HTTPError as e:
                why = f"{e.code} {e.read()[:300]!r}"
                if e.code in (401, 403):
                    raise Stop("The AI key was not accepted.") from e
                if e.code == 402:
                    raise Stop("The AI account is out of credit.") from e
                if 400 <= e.code < 500 and e.code not in (408, 429):
                    break
                continue
            except (OSError, ValueError) as e:
                why = repr(e)
                continue
            with self._lock:
                self.calls += 1
                self.cost += float((answer.get("usage") or {}).get("cost") or 0)
            try:
                out = json.loads(answer["choices"][0]["message"]["content"])
                if all(k in out for k in schema):
                    return out
                why = "missing fields"
            except (KeyError, IndexError, TypeError, ValueError) as e:
                why = "unreadable answer: " + repr(e)
            if self.cost >= self.budget:
                break
        print("AI request failed:", name, why)
        raise Stop("The AI did not give a usable answer.")
