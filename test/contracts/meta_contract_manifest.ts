/* Meta 契约：契约清单完整（防漏跑）
 *
 * 背景：verify 不再为每个契约 spawn 一个进程，而是按 test/contracts_manifest.mjs 的
 * CONTRACT_GROUPS 分 5 组进程内复用。分组带来一个风险——新增契约文件忘记登记清单，
 * 或清单里残留已删除的文件，都会让「全部契约」名不副实。
 *
 * 本契约断言（全部为结构断言，不做业务逻辑）：
 *   1. test/contracts/*.ts 目录扫描结果 == 清单 ALL_CONTRACTS（不多不少）
 *   2. 清单内无重复契约（同一契约不能落在两个组里跑两遍）
 *   3. 每组非空，组数在 [4, 8]（合并生效；防止退化成 79 个单进程）
 *   4. 每个契约文件都含至少一条断言调用（防止空壳契约）
 *   5. verify.mjs 确实消费清单并校验 CONTRACT_DONE 哨兵（防止 runner 绕过清单）
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_CONTRACTS, CONTRACT_GROUPS, MANIFEST_VERSION } from '../contracts_manifest.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

const disk = fs.readdirSync(here)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => path.basename(f, '.ts'))
  .sort();

check(MANIFEST_VERSION >= 1, `manifest version ${MANIFEST_VERSION} ≥ 1`);
check(ALL_CONTRACTS.length === new Set(ALL_CONTRACTS).size, `清单无重复（${ALL_CONTRACTS.length} 个）`);

const missing = disk.filter((n) => !ALL_CONTRACTS.includes(n));
const extra = ALL_CONTRACTS.filter((n) => !disk.includes(n));
check(missing.length === 0, `目录中的契约都已登记（missing: ${missing.join(', ') || 'none'}）`);
check(extra.length === 0, `清单不引用不存在的契约（extra: ${extra.join(', ') || 'none'}）`);
check(disk.length === ALL_CONTRACTS.length, `覆盖数一致：目录 ${disk.length} == 清单 ${ALL_CONTRACTS.length}`);

const flat = CONTRACT_GROUPS.flat();
check(flat.length === ALL_CONTRACTS.length, `分组展开数 ${flat.length} == 清单 ${ALL_CONTRACTS.length}`);
check(new Set(flat).size === flat.length, '同一契约只出现在一个组');

check(CONTRACT_GROUPS.length >= 4 && CONTRACT_GROUPS.length <= 8,
  `分组合并生效：组数 ${CONTRACT_GROUPS.length} ∈ [4, 8]`);
CONTRACT_GROUPS.forEach((g, i) => check(g.length > 0, `组 ${i} 非空（${g.length} 个契约）`));

const ASSERT_RE = /\b(?:check|ok)\(|assert\.(?:ok|equal|deepEqual|strictEqual|throws|rejects)\(/;
for (const name of disk) {
  const src = fs.readFileSync(path.join(here, name + '.ts'), 'utf8');
  check(ASSERT_RE.test(src), `${name} 含断言调用（非空壳）`);
}

const verifySrc = fs.readFileSync(path.join(root, 'test', 'verify.mjs'), 'utf8');
check(verifySrc.includes('contracts_manifest.mjs'), 'verify.mjs 消费契约清单');
check(verifySrc.includes('CONTRACT_GROUPS'), 'verify.mjs 使用 CONTRACT_GROUPS 分组');
check(verifySrc.includes('CONTRACT_DONE'), 'verify.mjs 校验每个契约的 CONTRACT_DONE 哨兵');

console.log(JSON.stringify({ checks, contracts: ALL_CONTRACTS.length, groups: CONTRACT_GROUPS.length, status: 'PASS' }));