// Lanterndeep hand-in program.
//
// Copies game/ and screenshots/ from this repository into the output
// directory (MAKEFUN_OUTPUT_DIR, or /output in the grader) and writes
// dossier.json there with buildDossier from the kit's vendor library.
//
// The output directory itself is never removed: in the grading sandbox it
// can be a root-owned mount point, so deleting it would fail the run. Only
// the three entries this program owns are cleared, entry by entry, so a
// second run over the first writes exactly the same bytes.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps this bounty grades under: a 160 KiB dossier text, at most four
// screenshots of at most 256 KiB, and the game tree limits.
const CAPS = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function clearOwnedEntries(dir: string): void {
  for (const name of ['game', 'screenshots', 'dossier.json']) {
    const target = join(dir, name);
    if (existsSync(target)) rmSync(target, { recursive: true, force: true });
  }
}

function copyTree(from: string, to: string): number {
  cpSync(from, to, { recursive: true, dereference: false });
  let count = 0;
  for (const entry of readdirSync(to, { recursive: true })) {
    void entry;
    count += 1;
  }
  return count;
}

function main(): void {
  mkdirSync(outDir, { recursive: true });
  clearOwnedEntries(outDir);

  const gameFiles = copyTree(join(repoRoot, 'game'), join(outDir, 'game'));
  const shotFiles = copyTree(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));

  const dossier = buildDossier(outDir, CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  console.log(
    `lanterndeep: copied game/ (${gameFiles} entries) and screenshots/ (${shotFiles} entries), ` +
      `wrote dossier.json (${dossier.length} bytes) to ${outDir}`,
  );
}

main();
