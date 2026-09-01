// 修复 config↔render ESM 循环：config 通过注册器拿到 renderer（applySettings 延迟使用）
import fs from 'node:fs';

let ok = 0; const bad = [];
function rep(f, from, to) {
  let s = fs.readFileSync(f, 'utf8');
  if (!s.includes(from)) { bad.push(f + ' MISSING: ' + from.slice(0, 70)); return; }
  fs.writeFileSync(f, s.split(from).join(to)); ok++;
}

// 1. config.ts：去掉 renderer 静态导入，加注册器；applySettings 内 renderer → _renderer
rep('src/config.ts', "import { renderer } from './render';\n", '');
rep('src/config.ts', 'let lang = settings.lang', 'let _renderer: any = null;\nexport function _registerRenderer(r: any) { _renderer = r; }\nlet lang = settings.lang');
rep('src/config.ts', 'export function applySettings() {\n  renderer.setPixelRatio', 'export function applySettings() {\n  if (!_renderer) return;\n  _renderer.setPixelRatio');

// 2. render.ts：renderer 创建后注册
rep('src/render.ts', "import { RD, SEED, applySettings, settings } from './config';", "import { RD, SEED, applySettings, settings, _registerRenderer } from './config';");
rep('src/render.ts', 'renderer.setPixelRatio(Math.min(devicePixelRatio, 2));', '_registerRenderer(renderer);\nrenderer.setPixelRatio(Math.min(devicePixelRatio, 2));');

console.log('ok:', ok, 'bad:', bad.join(' | ') || '(none)');
