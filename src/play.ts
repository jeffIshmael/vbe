import { fail, openGame } from "./open";
// One page for every game. Games made by the AI team run in Godot. Add ?engine=godot to any other delivery or taxi game to play it there too.
const wrong = (e: unknown) => { console.error(e); fail(e instanceof Error ? e.message : "Something went wrong. Reload to try again."); };
(async () => {
  const { spec } = await openGame(), { canPlay, run } = await import("./godot");
  if ((spec.engine === "godot" || new URLSearchParams(location.search).get("engine") === "godot") && canPlay(spec)) await run(); else await (await import("./main")).boot();
})().catch(wrong);
