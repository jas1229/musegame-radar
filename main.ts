// Token Launch Radar — radar-4 entrypoint (Node 22, standard library only).
//
// This program turns the sealed snapshot into the ranked board the judge reads.
// It parses /input/snapshot.json (or the file or directory named by --input),
// fits the radar-4 value model on the snapshot's own live-token protocols,
// validates it in 5 folds against the category-median model it replaces,
// scores every pre-token protocol, and writes the results to the output
// directory: board.json holds the ranking, data.js holds the same board in
// the shape the dashboard renders, and the dashboard/ and screenshots/
// folders are copied through. Last comes dossier.json, the summary the judge
// reads, built with the vendored make.fun library from the finished output
// directory.
//
// The dashboard is a static page (dashboard/index.html, dashboard/app.css and
// dashboard/app.js) with no framework and no network calls: it reads data.js,
// which this program writes from the same board, so the page and the board
// can never disagree about a row.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import * as fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRadar, boardIssue, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier as makeDossier } from './vendor/makefun-board.ts';

const entryDir = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse entry. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = {
  max: 4,
  max_bytes: 524_288,
};
const IMAGE_NAME = new RegExp('^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$');

/** The value after `--name <value>` or `--name=<value>` on the command line, or the fallback. */
function flagValue(name: string, fallback: string): string {
  const argv = process.argv;
  const plainAt = argv.indexOf(`--${name}`);
  if (plainAt >= 0 && plainAt + 1 < argv.length) return argv[plainAt + 1]!;
  const joined = argv.find((a) => a.startsWith(`--${name}=`));
  if (joined === undefined) return fallback;
  return joined.slice(name.length + 3);
}

const inputGiven = flagValue('input', '/input');
const snapshotPath = inputGiven.endsWith('.json') ? inputGiven : join(inputGiven, 'snapshot.json');
if (!fs.existsSync(snapshotPath)) {
  process.stderr.write(`token radar: no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const outputDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snap = parseSnapshot(fs.readFileSync(snapshotPath, 'utf8'));
const { board, radar } = buildRadar(snap);
const boardProblem = boardIssue(board, snap);
if (boardProblem !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${boardProblem}\n`);
  process.exit(1);
}

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(join(outputDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
fs.writeFileSync(join(outputDir, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping any name that starts with a dot. */
function copyDirFiles(from: string, to: string): string[] {
  if (!fs.existsSync(from)) return [];
  fs.mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of fs.readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!fs.statSync(path).isFile()) continue;
    fs.copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyDirFiles(join(entryDir, 'dashboard'), join(outputDir, 'dashboard'));
const shots = copyDirFiles(join(entryDir, 'screenshots'), join(outputDir, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier goes last: the scorer rebuilds it from this /output and compares bytes.
const dossierOptions = {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: SCREENSHOT_CAPS,
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
};
fs.writeFileSync(join(outputDir, 'dossier.json'), makeDossier(outputDir, dossierOptions));

const firstLine = `token radar: ${snap.protocols.length} protocols, ${snap.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n`;
const secondLine = `token radar: wrote ${join(outputDir, 'board.json')}, ${join(outputDir, 'data.js')}, ${join(outputDir, 'dashboard')} (3 files), ${join(outputDir, 'screenshots')} (${shots.length} images) and ${join(outputDir, 'dossier.json')}\n`;
const thirdLine = `token radar: radar-4 fitted on ${radar.fitted.n_peers} live peers, held-out median error x${radar.fitted.validation[2]!.factor} vs radar-3 x${radar.fitted.validation[0]!.factor}\n`;
process.stdout.write(firstLine + secondLine + thirdLine);
