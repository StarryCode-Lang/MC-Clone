// 结构奇偶指纹缓存的输入指纹（verify 与 tools/checks/structure_parity_check.mjs 共用）。
//
// 指纹 = 格式版本 + src/**/* 全部内容 + parity_entry_impl.ts + seed。
// 任一输入变化 → 指纹变化 → 旧缓存失效、重新生成世界并重算指纹；
// 未变化时复用上次生成结果，但 **基线比对仍然每次执行**（缓存的是纯函数输出，
// 不是断言结果）。
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const CACHE_FORMAT = 'parity-cache-v1';

function walk(dir, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
}

export function updateSourceStamp(h, root) {
  const files = [];
  walk(path.join(root, 'src'), files);
  files.sort();
  for (const f of files) {
    h.update(path.relative(root, f));
    try { h.update(fs.readFileSync(f)); } catch { /* 扫描期间消失：只以路径参与 */ }
  }
}

export function computeParityStamp(root) {
  const h = createHash('sha1');
  h.update(CACHE_FORMAT);
  updateSourceStamp(h, root);
  // 入口与生成器实现同样是输入（放在 tools 下，不在 src 扫描范围）。
  for (const rel of ['tools/checks/parity_entry_impl.ts']) {
    try { h.update(rel); h.update(fs.readFileSync(path.join(root, rel))); } catch { /* 缺失按空处理 */ }
  }
  h.update(process.env.PARITY_SEED || '1337');
  return h.digest('hex');
}
