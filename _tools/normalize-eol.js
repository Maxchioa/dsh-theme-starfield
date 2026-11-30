// Normalise text sources to LF.
//
// The repo's convention is LF (git stores it that way), but a few rounds of
// PowerShell `Set-Content` rewrites left some files with mixed endings — 941 CRLF
// against 1073 LF in src/field.js alone — which breaks exact-match edits and makes
// diffs noisy.
//
// usage: node _tools/normalize-eol.js [--check]
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const checkOnly = process.argv.includes('--check');
const TARGETS = ['src', 'tools', '_tools', 'docs', 'preview'];
const EXTENSIONS = new Set(['.js', '.css', '.html', '.md', '.json', '.py', '.yml', '.yaml']);

const files = [];
for (const dir of TARGETS) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) continue;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (!EXTENSIONS.has(path.extname(entry.name))) continue;
    if (entry.name.startsWith('backup-')) continue;
    files.push(path.join(abs, entry.name));
  }
}
for (const name of ['README.md', 'package.json']) {
  const abs = path.join(root, name);
  if (fs.existsSync(abs)) files.push(abs);
}

let changed = 0;
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes('\r\n')) continue;
  const normalised = text.replace(/\r\n/g, '\n');
  changed += 1;
  if (checkOnly) console.log('would normalise: ' + path.relative(root, file));
  else fs.writeFileSync(file, normalised);
}
console.log((checkOnly ? 'CRLF found in ' : 'normalised ') + changed + ' of ' + files.length + ' files');
process.exit(checkOnly && changed > 0 ? 1 : 0);
