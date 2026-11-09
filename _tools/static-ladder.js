// Print the generated static ladder, so the anchors can be checked against the
// palette before the theme ships them.
//
// usage: node _tools/static-ladder.js [light|dark|both]
'use strict';
const path = require('path');
const { STATIC_STEPS, buildStaticLadder, TOKENS } = require(path.resolve(__dirname, '..', 'src', 'palette.js'));

const mode = process.argv[2] || 'both';
const ladder = buildStaticLadder();
const families = Object.keys(STATIC_STEPS);

function luminance(hex) {
  const value = hex.replace('#', '');
  const channel = (i) => {
    const c = parseInt(value.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

for (const family of families) {
  console.log('\n' + family);
  const header = ['step', ...(mode === 'both' ? ['light', 'dark'] : [mode])];
  console.log('  ' + header.map((h) => h.padEnd(10)).join(''));
  for (const step of STATIC_STEPS[family]) {
    const token = ladder['--dsw-static-' + family + '-' + step];
    const cells = [step.padEnd(10)];
    if (mode === 'both' || mode === 'light') {
      cells.push((token.light + ' ' + luminance(token.light).toFixed(2)).padEnd(10));
    }
    if (mode === 'both' || mode === 'dark') {
      cells.push((token.dark + ' ' + luminance(token.dark).toFixed(2)).padEnd(10));
    }
    console.log('  ' + cells.join(''));
  }
}

// The anchors a component's dark override depends on: if these drift, the dark
// surfaces of every tool card drift with them.
console.log('\ndark anchors');
for (const [token, expected] of [
  ['--dsw-static-neutral-bluish-875', 'layer-1 #10151E'],
  ['--dsw-static-neutral-bluish-850', 'layer-2 #161C26'],
  ['--dsw-static-neutral-bluish-800', 'layer-3 #1E2531'],
  ['--dsw-static-neutral-850', 'card header, dark'],
]) {
  console.log('  ' + token + ' = ' + ladder[token].dark + '   (' + expected + ')');
}

console.log('\ntokens in the map: ' + Object.keys(TOKENS).length);
