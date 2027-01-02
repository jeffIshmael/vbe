// The closed-off side of a Godot game. The page's side is src/godot.ts; the game's side is godot/scripts/source.gd.
(() => {
  const page = window.parent, tell = (what, data, move) => page.postMessage({ what, data }, "*", move || []); if (page === window) return;
  let give = () => {}, order = () => {}, spec = "", edges = "[0,0,0,0]", ratio = 1; const ENGINE = "/godot/4.7.2/engine";
  window.neonhost = { join(piece, told) { give = piece; order = told; }, spec: () => spec, scale: () => ratio, edges: () => edges, piece: (ix, iz) => tell("piece", [ix, iz]), tell: (what, json) => tell("game", [what, json]) };
  const start = d => {
    spec = d.spec; edges = d.edges; ratio = d.ratio; const s = document.createElement("script"); s.src = ENGINE + ".js"; s.onerror = () => tell("fail", "The game engine did not load. Check your connection, then reload.");
    s.onload = async () => {
      if (Engine.getMissingFeatures({ threads: false }).length) return tell("fail", "This game needs WebGL 2, which this browser does not have switched on.");
      const canvas = document.getElementById("view"); let said = 0;
      try { await new Engine({ canvas, executable: ENGINE, mainPack: "/godot/base.pck", canvasResizePolicy: 2, focusCanvas: false, experimentalVK: false, args: [], fileSizes: {}, onProgress: (got, all) => tell("files", all ? got / all : Math.min(.95, got / 4.1e7)), onPrintError: (...a) => { console.error(...a); if (said++ < 20) tell("log", a.join(" ").slice(0, 500)); } }).startGame(); tell("files", 1); } catch (e) { tell("fail", "The game did not start. Reload to try again."); console.error(e); }
    }; document.head.append(s);
  };
  addEventListener("message", e => {
    if (e.source !== page || !e.data) return; const { what, data } = e.data;
    if (what === "start") start(data); else if (what === "piece") give(data[0], data[1], data[2]); else if (what === "order") { order(data); document.getElementById("view").focus(); } else if (what === "fit") { edges = data.edges; ratio = data.ratio; }
  });
  tell("hello");
})();
