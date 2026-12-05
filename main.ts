// Deterministic Node 22 entrypoint for token-radar-01.
// Reads /input/snapshot.json (or --input), runs the single-source-of-truth engine
// in dashboard/model.js, and writes board.json, data.js, dashboard/, screenshots/, and dossier.json.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const require = createRequire(import.meta.url);
const model = require('./dashboard/model.js') as {
  parseSnapshot: (raw: string) => { as_of: string; protocols: unknown[]; watchlist: string[] };
  buildRadar: (snapshot: unknown) => { board: unknown[]; radar: Record<string, unknown> };
  boardIssue: (board: unknown[], snapshot: unknown) => string | null;
  dataScript: (radar: unknown) => string;
};

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found === undefined ? fallback : found.slice(prefix.length);
}

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function copyFlatDir(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names = readdirSync(from).filter((n) => !n.startsWith('.')).sort(byCodeUnit);
  const copied: string[] = [];
  for (const name of names) {
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(to, name));
    copied.push(name);
  }
  return copied;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token-radar: missing snapshot at ${inputFile}\n`);
  process.exit(2);
}

const outDir = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const prepOnly = process.argv.includes('--prep-only');

const snapshot = model.parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = model.buildRadar(snapshot);
const issue = model.boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token-radar: gate violation: ${issue}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), model.dataScript(radar));

const dashFiles = copyFlatDir(join(here, 'dashboard'), join(outDir, 'dashboard'));
if (prepOnly) {
  process.stdout.write(`token-radar: prep-only wrote board.json (${board.length} rows), data.js, and ${dashFiles.length} dashboard files\n`);
  process.exit(0);
}

const shots = copyFlatDir(join(here, 'screenshots'), join(outDir, 'screenshots'));
if (shots.length < 3 || shots.length > 4) {
  process.stderr.write(`token-radar: screenshots/ must contain 3..4 images, found ${shots.length}\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token-radar: invalid screenshot filename ${name}\n`);
    process.exit(1);
  }
}

const dossier = buildDossier(outDir, {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: SCREENSHOT_CAPS,
  dashboard: DASHBOARD_CAPS,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);

const counts = radar['counts'] as Record<string, unknown>;
process.stdout.write(
  `token-radar: total=${counts['total']} ranked=${counts['ranked']} watchlist=${counts['watchlist']} live=${counts['live_total']} quarantined=${counts['quarantined']} dossier_bytes=${dossier.length}\n`,
);
