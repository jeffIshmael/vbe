import { fail, openGame } from "./open";
// One page for every game. Add ?engine=godot to a delivery or taxi game to play it in Godot.
const wrong = (e: unknown) => { console.error(e); fail(e instanceof Error ? e.message : "Something went wrong. Reload to try again."); };
(async () => {
  const { spec } = await openGame(), { canPlay, run } = await import("./godot");
  if (new URLSearchParams(location.search).get("engine") === "godot" && canPlay(spec)) await run(); else await (await import("./main")).boot();
})().catch(wrong);
