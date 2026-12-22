// Hand-in entrypoint for The Keeper's Last Watch (Node 22).
// The playable escape room lives under game/ as plain static files.
// Running this file stages game/ and screenshots/ into the output
// folder (MAKEFUN_OUTPUT_DIR locally, /output when graded) and asks
// the vendored make.fun library to describe them in dossier.json.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError } from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Caps mirror the grader's limits for this bounty: four screenshots of
// at most 256 KiB each, and a bounded game/ tree.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outDir, { recursive: true });
for (const part of ["game", "screenshots"]) {
  const src = join(here, part);
  if (!existsSync(src)) throw new Error(`missing ${part}/ beside main.ts`);
  cpSync(src, join(outDir, part), { recursive: true });
}

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, "dossier.json"), dossier);
  console.log(`staged the cottage room: dossier.json is ${dossier.length} bytes in ${outDir}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`the dossier builder refused this entry: ${err.message}`);
  process.exitCode = 1;
}
