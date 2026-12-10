// Check a recap (the DM's "previously" file, kept outside the repo) against this build of the app, and its words
// against the DM's own list of what the players have not been told.
//   npm run recap:check -- path/to/recap.json [path/to/not-yet-known.txt]
// The second file is one term a line (a name, a place, a secret's key word); lines starting with # are notes.
// Prints what will not be staged as written (errors), what will differ (warnings) and every line of the recap that
// uses a term from the list; exit 1 on errors or on any such line.
import { readFileSync } from 'node:fs';
import { beatSeconds, lintRecap, validateRecap } from '../../app/src/core/recap.ts';
import { repoContext } from '../encounters/context.ts';

const [file, denyFile] = process.argv.slice(2);
if (!file) { console.error('usage: npm run recap:check -- <recap.json> [not-yet-known.txt]'); process.exit(2); }
const { creatures, scenes } = repoContext();
const { recap, problems } = validateRecap(JSON.parse(readFileSync(file, 'utf8')), { creatures, scenes });
for (const p of problems) console.log(`${p.level === 'error' ? 'ERROR' : 'warn '} ${p.beat ?? '(recap)'}: ${p.text}`);
const deny = denyFile ? readFileSync(denyFile, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')) : [];
const hits = lintRecap(recap, deny);
for (const h of hits) console.log(`SPOILER ${h.beat}: "${h.term}" in "${h.text}"`);
const errors = problems.filter((p) => p.level === 'error').length, secs = Math.round(recap.beats.reduce((n, b) => n + beatSeconds(b) + 1.5, 0));
console.log(`${recap.beats.length} beats · about ${Math.floor(secs / 60)} min ${secs % 60} s · ${errors} errors · ${problems.length - errors} warnings${denyFile ? ` · ${hits.length} lines the players should not read (${deny.length} terms checked)` : ''}`);
process.exit(errors || hits.length ? 1 : 0);
