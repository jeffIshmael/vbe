// The parts of the builder that share code with the site. Reads JSON on stdin and writes JSON on stdout.
//   node builder/tools.mjs spec    {design, city, places}  ->  {spec} or {error}
//   node builder/tools.mjs check   {spec}                  ->  {problems: []}
import { buildSpec } from "../server/build-spec.js"; import { codeProblems, validateSpec } from "../shared/spec.js";
let text = ""; for await (const c of process.stdin) text += c; const b = JSON.parse(text), out = o => process.stdout.write(JSON.stringify(o));
if (process.argv[2] === "spec") try { const spec = buildSpec(b.design, b.city, b.places, "ai"); spec.police.cars = 0; spec.engine = "godot"; out({ spec }); } catch (e) { out({ error: e.message }); }
else { const code = codeProblems(b.spec.code); out({ problems: code.length ? code : validateSpec(b.spec) }); }
