// The Keeper's Last Watch hand-in program (Node 22, standard library only).
// The game is the static site under game/; this program copies game/ and
// screenshots/ into the output directory and writes dossier.json there with
// the vendored make.fun library. Locally: MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError } from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputDir, { recursive: true });
for (const name of ["game", "screenshots"]) {
  const from = join(repoRoot, name);
  if (!existsSync(from)) throw new Error(`The Keeper's Last Watch: ${name}/ is missing beside main.ts`);
  cpSync(from, join(outputDir, name), { recursive: true });
}
try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  console.log(`The Keeper's Last Watch: wrote dossier.json (${dossier.length} bytes) to ${outputDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`The Keeper's Last Watch: dossier refused — ${err.message}`);
    process.exitCode = 1;
  } else throw err;
}
