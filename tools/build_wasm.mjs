// 构建 wasm 并拷贝到 src/wasm/（vite 经 ?url 引入）
// 用法: node tools/build_wasm.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const crate = path.join(ROOT, 'rust', 'mcvoxel');
const out = path.join(crate, 'target', 'wasm32-unknown-unknown', 'release', 'mcvoxel.wasm');

execFileSync('cargo', ['build', '--release', '--target', 'wasm32-unknown-unknown'], { cwd: crate, stdio: 'inherit' });
const dst = path.join(ROOT, 'src', 'wasm');
fs.mkdirSync(dst, { recursive: true });
fs.copyFileSync(out, path.join(dst, 'mcvoxel.wasm'));
// target/ 里的产物带执行位（Linux 上 copy 会保留）→ 统一 644，避免 CI 的
// 「重建后 git diff」把 mode 变化也当成差异
fs.chmodSync(path.join(dst, 'mcvoxel.wasm'), 0o644);
console.log('copied →', path.join(dst, 'mcvoxel.wasm'), fs.statSync(path.join(dst, 'mcvoxel.wasm')).size, 'bytes');
