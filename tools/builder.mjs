// Runs the game builder on this computer, without Modal: npm run builder
import { spawnSync } from "node:child_process"; process.exit(spawnSync(process.platform === "win32" ? "python" : "python3", ["builder/local.py"], { stdio: "inherit" }).status ?? 1);
