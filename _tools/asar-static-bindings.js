// Find component-local CSS variables that are bound to a --dsw-static-* value.
//
// These are the surfaces a token theme cannot reach: a component declares e.g.
// `--changes-fill: var(--dsw-static-neutral-50)` on its own hashed class and
// paints with it, so overriding the alias layer never touches it. A static is
// also scheme-agnostic by design — components add their own
// `body[data-ds-dark-theme]` rule — which is why retuning one is a decision, not
// a mechanical fix.
//
// usage: node _tools/asar-static-bindings.js <app.asar> [family]
'use strict';
const fs = require('fs');

const [, , asarPath, family] = process.argv;
if (!asarPath) {
  console.error('usage: node _tools/asar-static-bindings.js <app.asar> [neutral|bluish|blue|green|red|amber]');
  process.exit(2);
}

const fd = fs.openSync(asarPath, 'r');
const head = Buffer.alloc(16);
fs.readSync(fd, head, 0, 16, 0);
const jsonLen = head.readUInt32LE(12);
const jsonBuf = Buffer.alloc(jsonLen);
fs.readSync(fd, jsonBuf, 0, jsonLen, 16);
const index = JSON.parse(jsonBuf.toString('utf8'));
const base = 8 + head.readUInt32LE(4);

const targets = [];
(function walk(node, prefix) {
  for (const [name, child] of Object.entries(node.files || {})) {
    const p = prefix ? prefix + '/' + name : name;
    if (child.files) walk(child, p);
    else if (/lib\/client\.js$/.test(p)) targets.push({ path: p, size: child.size, offset: Number(child.offset) });
  }
})(index, '');

const filter = family ? new RegExp('--dsw-static-' + family) : /--dsw-static-/;
// `--some-var: var(--dsw-static-…)` inside a rule.
const binding = /(--[a-z0-9-]+)\s*:\s*(var\(--dsw-static-[a-z0-9-]+\))/gi;

const byVar = new Map();
for (const entry of targets) {
  const buf = Buffer.alloc(entry.size);
  fs.readSync(fd, buf, 0, entry.size, base + entry.offset);
  const text = buf.toString('utf8');
  let m;
  while ((m = binding.exec(text)) !== null) {
    if (!filter.test(m[2])) continue;
    const name = m[1];
    const staticToken = m[2].slice(4, -1);
    const key = name + '  <-  ' + staticToken;
    if (!byVar.has(key)) byVar.set(key, new Set());
    byVar.get(key).add(entry.path.replace(/^dsh\/node_modules\/@deepseek-ai\//, '').replace('/lib/client.js', ''));
  }
}

console.log('component-local variables bound to statics: ' + byVar.size + '\n');
const rows = [...byVar.entries()].sort((a, b) => a[0].localeCompare(b[0]));
for (const [key, packages] of rows) {
  console.log(key);
  console.log('    ' + [...packages].join(', '));
}
