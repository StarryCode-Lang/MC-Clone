// 存档分段格式单测（node 直连，Node >=23.6 原生类型剥离）：
//   node tools/checks/save_segment_test.mjs
// 覆盖：切分/拼回往返（44 个字段全保留）、分片分布、分片清单指纹稳定性、savedAt 口径。
import { SAVE_SEGMENTS, assembleSave, groupEditsByShard, manifestKey, segKey, editShardKey,
  editChunkKey, segmentIds, shardOf, slotPrefix, backupPrefix, splitSave, EDIT_SHARD_COUNT } from '../../src/storage/save_segments.ts';
import { hashNumberArray, hashStructure, saveContentFingerprint } from '../../src/storage/save_transaction.ts';

let ok = true;
const fail = (msg) => { ok = false; console.log('FAIL ' + msg); };
const pass = (msg) => console.log('PASS ' + msg);

/* —— 1. 造一份完整 SaveData（字段集与 buildSave 一致：44 个键）—— */
function makeSave(editCount = 50) {
  const edits = {};
  for (let i = 0; i < editCount; i++) edits[(i % 7) + ',' + (-(i % 5))] = [i * 13, (i % 250) + 1, i * 13 + 1, 3];
  return {
    ver: 4, seed: 1337, worldStyle: 'natural-v1', savedAt: 1700000000000,
    player: { x: 1.5, y: 64, z: 2.5, yaw: 0.5, pitch: -0.2, health: 20, hunger: 20, saturation: 5, exhaustion: 0, air: 10, xp: 3 },
    inv: [[12, 3], 0, [134, 1]], armor: [[168, 1, 55], 0, 0, 0], sel: 2, creative: false, difficulty: 2,
    dayTime: 1234, weather: 'clear', respawn: { x: 1, y: 2, z: 3 }, edits,
    chests: { '1,2,3': [[3, 12], 0] }, furnaces: {}, campfires: {}, brews: {}, dispensers: {}, hoppers: {},
    crafters: {}, observers: [], frames: {}, frameRot: {}, signs: undefined, paintings: undefined,
    leashKnots: undefined, rest: 0, markers: undefined, home: undefined, rules: { keepInventory: false, doDaylightCycle: true },
    crossbow: undefined, crafted: undefined, stats: { a: 1 }, tradeXp: undefined, tradeState: undefined,
    raidState: undefined, gossip: undefined, achv: [], entities: [['pig', 1, 2, 3, 0.5, 8]], fluid: [], effects: [],
    cursorStack: null, heldOverflow: undefined,
  };
}

const save = makeSave();
const keyCount = Object.keys(save).length;

/* —— 2. 切分 → 拼回 往返（逐字段深比较）—— */
const parts = splitSave(save);
const manifest = { ver: save.ver, seed: save.seed, worldStyle: save.worldStyle, savedAt: save.savedAt };
const rebuilt = assembleSave(manifest, parts.segs, parts.edits);
const missing = Object.keys(save).filter(k => !(k in rebuilt));
const extra = Object.keys(rebuilt).filter(k => !(k in save));
if (missing.length || extra.length) fail('字段集合不一致 missing=' + missing.join(',') + ' extra=' + extra.join(','));
else pass('字段集合一致（' + keyCount + ' 个字段全部保留）');
{
  let diff = '';
  for (const k of Object.keys(save)) {
    if (JSON.stringify(save[k]) !== JSON.stringify(rebuilt[k])) { diff = k; break; }
  }
  if (diff) fail('字段内容不一致: ' + diff);
  else pass('字段内容逐项一致');
}

/* —— 3. 段划分覆盖：固定段 + 编辑表 = 全部字段（edits 由分片承载，不在固定段里）—— */
{
  const fixed = new Set(SAVE_SEGMENTS.flatMap(s => s.keys));
  const all = Object.keys(save);
  const notCovered = all.filter(k => !fixed.has(k) && k !== 'edits');
  const segIds = segmentIds();
  if (notCovered.length) fail('未被任何段覆盖的字段: ' + notCovered.join(','));
  else if (segIds.length !== 4) fail('段数不对: ' + segIds.length);
  else pass('段划分覆盖全部字段（固定段 ' + segIds.join('/') + ' + 编辑表分片）');
}

/* —— 4. 分片：确定性 + 覆盖全部区块 —— */
{
  const grouped = groupEditsByShard(parts.edits);
  const total = [...grouped.values()].reduce((n, b) => n + Object.keys(b).length, 0);
  if (total !== Object.keys(parts.edits).length) fail('分片丢失区块');
  else pass('分片覆盖全部 ' + total + ' 个区块');
  if (shardOf('1,2') !== shardOf('1,2')) fail('分片不稳定');
  else pass('分片号稳定（EDIT_SHARD_COUNT=' + EDIT_SHARD_COUNT + '）');
  const used = new Set([...grouped.keys()]);
  if (used.size < 2) fail('分片分布过窄（全部落在一片）');
  else pass('分片分布：命中 ' + used.size + ' 片');
}

/* —— 5. 键名（版本前缀，避免与旧版单条大记录冲突）—— */
{
  const prefix = slotPrefix('natural-v1');
  if (manifestKey(prefix) === 'natural-v1') fail('清单键与旧键相同');
  else if (!manifestKey(prefix).startsWith('mc2:')) fail('清单键缺版本前缀');
  else if (!segKey(prefix, 'meta').includes(':seg:')) fail('段键格式错');
  else if (!editChunkKey(prefix, 3, '1,2').includes(':ec:3:')) fail('区块键格式错');
  else if (backupPrefix('natural', 2) !== 'mc2b:natural:2') fail('备份前缀错');
  else if (backupPrefix('nether', 1) === backupPrefix('natural', 1)) fail('不同家族备份前缀不能相同');
  else pass('键名带版本前缀：' + manifestKey(prefix) + ' / ' + editShardKey(prefix, 0) + ' / ' + editChunkKey(prefix, 0, '1,2'));
}

/* —— 6. 指纹：数字数组哈希稳定 + 内容变化即变；分片清单哈希稳定 —— */
{
  const a = hashNumberArray([1, 2, 3]);
  const b = hashNumberArray([1, 2, 3]);
  const c = hashNumberArray([1, 2, 4]);
  if (a !== b) fail('数组哈希不稳定');
  else if (a === c) fail('数组内容变化但哈希相同');
  else pass('区块哈希稳定且敏感');
  const m1 = hashStructure({ '1,2': a, '3,4': b });
  const m2 = hashStructure({ '3,4': b, '1,2': a });
  if (m1 !== m2) fail('分片清单哈希对键序敏感');
  else pass('分片清单哈希与键序无关');
}

/* —— 7. savedAt 口径：固定段指纹忽略 savedAt（时间推进不算内容变化）—— */
{
  const p1 = splitSave(save);
  const later = { ...save, savedAt: save.savedAt + 60000 };
  const p2 = splitSave(later);
  const f1 = saveContentFingerprint(p1.segs.meta);
  const f2 = saveContentFingerprint(p2.segs.meta);
  if (f1 !== f2) fail('meta 段指纹被 savedAt 影响');
  else pass('meta 段指纹忽略 savedAt（时间推进不触发重写）');
}

/* —— 8. 拼回时 savedAt 以总清单为准（段里的可能过期）—— */
{
  const stale = { ...save, savedAt: 1 };
  const sp = splitSave(stale);
  const rebuilt2 = assembleSave({ ver: 4, seed: 1337, savedAt: 999 }, sp.segs, sp.edits);
  if (rebuilt2.savedAt !== 999) fail('savedAt 未以总清单为准');
  else pass('savedAt 以总清单为准');
}

console.log(ok ? 'SAVE SEGMENT ALL PASS' : 'SAVE SEGMENT FAILED');
process.exit(ok ? 0 : 1);
