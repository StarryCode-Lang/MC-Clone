// 全量测试编排：node test/run_all.mjs（npm run test:all）
// 顺序：Node 侧快测（wasm 差分 / 表漂移 / 结构奇偶 / 缓存编解码）→ 无头浏览器 autotest。
// 任一步失败即停止并透传其退出码。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const parityOutDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(parityOutDir, { recursive: true });

const steps = [
  ['采集、材质坐标、自然世界规则', 'node', ['test/run_contracts.mjs']],
  ['delta_light 差分测试 (wasm)', 'node', ['tools/delta_test.mjs']],
  ['方块表漂移检查', 'node', ['tools/table_drift_check.mjs']],
  ['区块缓存编解码 round-trip', 'node', ['tools/cache_codec_test.mjs']],
  ['罗盘方向公式', 'node', ['test/compass_check.js']],
  ['结构生成奇偶校验 (vs baseline)', 'node', ['tools/structure_parity_check.mjs',
    path.join(parityOutDir, 'parity_last.json'), '--baseline', 'tools/parity_baseline.json']],
  ['无头浏览器 autotest (25 项)', 'node', ['test/run_autotest.mjs']],
  ['手机/平板触控审计', 'node', ['test/touch_audit.mjs']],
];

let failed = 0;
for (const [label, cmd, args] of steps) {
  console.log(`\n===== ${label} =====`);
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: false });
  if (r.error) { console.error(`[${label}] 启动失败: ${r.error.message}`); failed = 1; break; }
  if (r.status !== 0) { console.error(`[${label}] FAILED (exit ${r.status})`); failed = r.status || 1; break; }
}
console.log(failed === 0 ? '\nTEST:ALL PASS' : `\nTEST:ALL FAILED (exit ${failed})`);
process.exit(failed);
