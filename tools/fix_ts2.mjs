import fs from 'node:fs';
const fixes = [
  ['src/map.ts', "const cv = document.getElementById('compass');", "const cv = document.getElementById('compass') as HTMLCanvasElement;"],
  ['src/menus.ts', "elBob = document.getElementById('setBob') as HTMLInputElement", "elBob = document.getElementById('setBob') as HTMLSelectElement"],
  ['src/creative.ts', 'function makePixIcon(map, colors, half, scale) {', 'function makePixIcon(map, colors, half?, scale?) {'],
];
let ok = 0, bad = [];
for (const [f, from, to] of fixes) {
  let s = fs.readFileSync(f, 'utf8');
  if (!s.includes(from)) { bad.push(f + ' ' + from); continue; }
  fs.writeFileSync(f, s.split(from).join(to)); ok++;
}
console.log('ok:', ok, 'bad:', bad.join(' | '));
