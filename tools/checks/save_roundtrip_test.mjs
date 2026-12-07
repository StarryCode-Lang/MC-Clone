// 存档数据编解码 round-trip 测试：node tools/checks/save_roundtrip_test.mjs
// 模拟 chunkEdits Map → serialize → JSON → deserialize → Map 的完整往返，
// 并校验物品栏 / 箱子内容物 / 熔炉状态 / 实体快照编解码。Node >=23.6 原生类型剥离。
const { serializeEdits, deserializeEdits, serializeSlots, deserializeSlots,
  serializeFurnaces, deserializeFurnaces, serializeBrews, deserializeBrews,
  serializeEntities, deserializeEntities,
  serializeEffects, deserializeEffects,
  validateSaveData, migrateSaveData, serializeDispensers, deserializeDispensers, serializeHoppers, deserializeHoppers } = await import('../../src/savedata.ts');
const { createSaveBackup, parseSaveBackup } = await import('../../src/storage/save_backup.ts');

let ok = true;
const fail = (msg) => { ok = false; console.log('FAIL ' + msg); };

// ---- 1. chunkEdits 往返 ----
// 第0波起内存键为数值 ckey（(cx&0xffff)<<16|(cz&0xffff)），存档 JSON 仍是 "cx,cz" 字符串键。
const ckeyOf = (cx, cz) => ((cx & 0xffff) << 16) | (cz & 0xffff);
function makeEdits() {
  const edits = new Map();
  const add = (cx, cz, pairs) => {
    const m = new Map();
    for (const [i, t] of pairs) m.set(i, t);
    edits.set(ckeyOf(cx, cz), m);
  };
  add(1, 2, [[123, 3], [4567, 0], [78901, 46], [130815, 29]]);
  add(-3, 0, [[0, 1], [131071, 6]]);
  add(1000, -77, [[65535, 255]]); // 边界：最大索引 / 最大方块 ID
  return edits;
}
function editsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, m] of a) {
    const m2 = b.get(k);
    if (!m2 || m2.size !== m.size) return false;
    for (const [i, t] of m) if (m2.get(i) !== t) return false;
  }
  return true;
}
const e1 = makeEdits();
const json = JSON.stringify({ edits: serializeEdits(e1) });
const e2 = deserializeEdits(JSON.parse(json).edits);
if (!editsEqual(e1, e2)) fail('chunkEdits roundtrip mismatch');
else console.log(`PASS chunkEdits roundtrip (${e1.size} chunks, ${json.length} bytes JSON)`);

// ---- 2. 空编辑记录 ----
const e3 = deserializeEdits(serializeEdits(new Map()));
if (e3.size !== 0) fail('empty edits');
else console.log('PASS empty edits');

// ---- 3. 损坏输入不抛异常 ----
const e4 = deserializeEdits({ a: 'not-an-array', b: [1, 2, 3], c: null, d: [[5]] });
if (e4.size !== 0) fail('corrupt input handling');
else console.log('PASS corrupt input tolerated (reject malformed pairs)');

// ---- 3b. 游标物品使用与物品栏相同的紧凑槽位格式 ----
const validCursorSave = { ver: 2, seed: 1337, player: { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, health: 20, hunger: 20, air: 10 }, inv: [0, 0, 0, 0, 0, 0, 0, 0, 0], cursorStack: [12, 3] };
if (!validateSaveData(validCursorSave) || validateSaveData({ ...validCursorSave, cursorStack: { type: 12, count: 3 } })) fail('cursor save schema');
else console.log('PASS cursor save schema ([type,count])');
const malformedSave = [
  { ...validCursorSave, inv: [[12, 65]] },
  { ...validCursorSave, edits: { '1,2': [0, 3, 4] } },
  { ...validCursorSave, chests: { '1,2,3': [[12, 65]] } },
  { ...validCursorSave, furnaces: { '1,2,3': [0, 0, 0, -1, 0, 1] } },
  { ...validCursorSave, entities: [['pig', 0, 0, 0, 0, Infinity]] },
  { ...validCursorSave, ver: 5 }, // ver 4 自 D433 起合法（物品 ID 段迁移），ver 5 仍拒绝
  { ...validCursorSave, seed: -1 },
  { ...validCursorSave, seed: 0x100000000 },
  { ...validCursorSave, player: { ...validCursorSave.player, x: NaN } },
  { ...validCursorSave, sel: 9 },
  { ...validCursorSave, savedAt: Infinity },
  { ...validCursorSave, respawn: { x: 0, y: NaN, z: 0 } },
];
if (malformedSave.some(validateSaveData)) fail('malformed nested save fields accepted');
else console.log('PASS nested save schema validation');

// ---- 3b-2. ver 3：方块 ID 重编号迁移（2026-10-26）与 heldOverflow 兜底字段 ----
if (!validateSaveData({ ...validCursorSave, ver: 3 })) fail('ver 3 save schema rejected');
else console.log('PASS ver 3 accepted');
const badOverflow = [
  { ...validCursorSave, heldOverflow: [[12]] },            // 槽位形状不足
  { ...validCursorSave, heldOverflow: [[12, 65]] },        // count > 64
  { ...validCursorSave, heldOverflow: [[12, 1, 'x']] },    // dur 非数
];
if (badOverflow.some(validateSaveData)) fail('heldOverflow schema');
else console.log('PASS heldOverflow schema (8-slot optional field)');
if (!validateSaveData({ ...validCursorSave, ver: 3, heldOverflow: [[253, 1, 100, [1, 3]], 0] })) fail('heldOverflow valid rejected');
else console.log('PASS heldOverflow valid (enchanted anvil item + empty slot)');
{
  const legacy = { ...validCursorSave, ver: 2, edits: { '3,4': [40, 102, 41, 3, 42, 106] } };
  const migrated = migrateSaveData(legacy);
  const ok = migrated.ver === 4
    && JSON.stringify(migrated.edits['3,4']) === JSON.stringify([40, 255, 41, 3, 42, 252])
    && migrateSaveData({ ...legacy, ver: 3 }).edits['3,4'][1] === 102; // ver 3 不再重映射方块
  if (!ok) fail('block id remap migration');
  else console.log('PASS block id remap migration (102→255, 106→252, ver 3 blocks untouched)');
}

// ---- 3b-3. ver 4：物品 ID 段迁移（100-183 → 500-583，D433）----
{
  const legacy = {
    ...validCursorSave, ver: 3,
    inv: [[142, 3, 100], [12, 5], 0],                       // 钻石（旧 142）+ 石头（方块物品，不动）
    armor: [[168, 1, 55], 0, 0, 0],                          // 皮革头盔（旧 168）
    cursorStack: [183, 1],                                   // 附魔书（旧 183）
    chests: { '1,2,3': [[156, 4], 0] },                      // 线（旧 156）
    furnaces: { '1,2,3': [[118, 8], [149, 3], 0, 0.5, 2, 10] },
    brews: { '1,2,3': [[291, 1], 0, 0, 305, [306, 2], 7, 3] },
    dispensers: { '1,2,3': [2, [142, 1], 0, 0, 0, 0, 0, 0, 0, 0] },  // 发射器：钻石 142 → 542
    hoppers: { '1,2,3': [3, 0, [157, 2], 0, 0, 0] },                 // 漏斗：箭 157 → 557
    frames: { '1,2,3': 182 },                                // 青金石（旧 182）
    crossbow: [2, 157],                                      // 箭（旧 157）
  };
  const m = migrateSaveData(legacy);
  const ok = m.ver === 4
    && JSON.stringify(m.inv[0]) === JSON.stringify([542, 3, 100])   // 142 + 400
    && JSON.stringify(m.inv[1]) === JSON.stringify([12, 5])        // 方块物品不变
    && JSON.stringify(m.armor[0]) === JSON.stringify([568, 1, 55])
    && JSON.stringify(m.cursorStack) === JSON.stringify([583, 1])
    && JSON.stringify(m.chests['1,2,3'][0]) === JSON.stringify([556, 4])
    && JSON.stringify(m.furnaces['1,2,3'].slice(0, 2)) === JSON.stringify([[518, 8], [549, 3]])
    && JSON.stringify(m.brews['1,2,3'].slice(0, 2)) === JSON.stringify([[291, 1], 0])
    && m.dispensers['1,2,3'][1] !== 0 && JSON.stringify(m.dispensers['1,2,3'][1]) === JSON.stringify([542, 1])
    && JSON.stringify(m.hoppers['1,2,3'][2]) === JSON.stringify([557, 2])
    && m.frames['1,2,3'] === 582
    && JSON.stringify(m.crossbow) === JSON.stringify([2, 557])
    && migrateSaveData({ ...legacy, ver: 4 }).inv[0][0] === 142;    // ver 4 不再重映射
  if (!ok) fail('item id remap migration (ver 4)');
  else console.log('PASS item id remap migration (100-183 → 500-583, slots/chests/furnaces/brews/dispensers/hoppers/frames/crossbow)');
}

// ---- 3d. 流体流动层级字段（ver 2 可选；坐标/层级越界须拒绝）----
const fluidSave = { ...validCursorSave, fluid: [[0, 64, 0, 1], [-32768, 1, 32767, 3], [8, 70, -8, 8]] }; // 层级上限 8 = 官方水 flowdistance
const badFluid = [
  { ...validCursorSave, fluid: [[0, 64, 0]] },        // 长度不足
  { ...validCursorSave, fluid: [[0, 64, 0, 0]] },     // 层级 0（源不入表）
  { ...validCursorSave, fluid: [[0, 64, 0, 9]] },     // 层级越界（>8）
  { ...validCursorSave, fluid: [[32768, 64, 0, 1]] }, // x 越界
  { ...validCursorSave, fluid: [[0, 0, 0, 1]] },      // y 越界（<1）
  { ...validCursorSave, fluid: [[0, 64, 0, 1.5]] },   // 非整数层级
  { ...validCursorSave, fluid: 'nope' },
];
if (!validateSaveData(fluidSave) || badFluid.some(validateSaveData)) fail('fluid save schema');
else console.log('PASS fluid flow schema (bounds checked, optional field)');
if (!validateSaveData(validCursorSave)) fail('legacy save without fluid field rejected');
else console.log('PASS legacy save without fluid field accepted (old behaviour: all water = source)');

// ---- 3e. 命令家点 / 游戏规则 / 弩装填（ver 3 可选字段，D103）----
const extraSave = { ...validCursorSave, ver: 3, home: { x: 8, y: 64, z: 8 }, rules: { keepInventory: false, doDaylightCycle: true }, crossbow: [2, 1] };
const badExtra = [
  { ...validCursorSave, ver: 3, home: { x: 0, y: 0, z: 0 } },            // y 越界
  { ...validCursorSave, ver: 3, home: { x: NaN, y: 64, z: 0 } },          // 非有限坐标
  { ...validCursorSave, ver: 3, home: [8, 64, 8] },                       // 形状错误（须为对象）
  { ...validCursorSave, ver: 3, rules: { keepInventory: 1 } },            // 非布尔
  { ...validCursorSave, ver: 3, rules: 'nope' },
  { ...validCursorSave, ver: 3, crossbow: [9, 1] },                       // 槽位越界
  { ...validCursorSave, ver: 3, crossbow: [0, 21] },                      // 弹药类型非法（D148 起 1-20 合法：2-4 烟花层级、5-20 药水箭）
  { ...validCursorSave, ver: 3, crossbow: [0] },                          // 长度不足
];
if (!validateSaveData(extraSave) || badExtra.some(validateSaveData)) fail('home/rules/crossbow save schema');
else console.log('PASS home/rules/crossbow schema (optional ver 3 fields, bounds checked)');

// ---- 3e. 饱和度字段（ver 2 可选；越界须拒绝）----
const satSave = { ...validCursorSave, player: { ...validCursorSave.player, saturation: 5 } };
const badSat = [
  { ...validCursorSave, player: { ...validCursorSave.player, saturation: -1 } },
  { ...validCursorSave, player: { ...validCursorSave.player, saturation: 21 } },
  { ...validCursorSave, player: { ...validCursorSave.player, saturation: NaN } },
];
if (!validateSaveData(satSave) || badSat.some(validateSaveData)) fail('saturation save schema');
else console.log('PASS saturation schema (0..20, optional field)');
if (!validateSaveData(validCursorSave)) fail('legacy save without saturation field rejected');
else console.log('PASS legacy save without saturation field accepted (defaults to 5, capped by hunger)');

// ---- 3f. 累计经验字段（ver 2 可选；越界/负数/非数须拒绝）----
const xpSave = { ...validCursorSave, player: { ...validCursorSave.player, xp: 1507 } };
const badXp = [
  { ...validCursorSave, player: { ...validCursorSave.player, xp: -1 } },
  { ...validCursorSave, player: { ...validCursorSave.player, xp: 1e9 + 1 } },
  { ...validCursorSave, player: { ...validCursorSave.player, xp: NaN } },
];
if (!validateSaveData(xpSave) || badXp.some(validateSaveData)) fail('xp save schema');
else console.log('PASS xp schema (0..1e9, optional field)');
if (!validateSaveData(validCursorSave)) fail('legacy save without xp field rejected');
else console.log('PASS legacy save without xp field accepted (defaults to 0)');

// ---- 3c. 跨域/本地迁移备份：双世界、损坏文件与类型错配 ----
const fantasySave = { ...validCursorSave, worldStyle: 'fantasy-v4', seed: 1337 };
const naturalSave = { ...validCursorSave, worldStyle: 'natural-v1', seed: 2026 };
const backup = createSaveBackup([{ slot: 'fantasy', data: fantasySave }, { slot: 'natural', data: naturalSave }]);
const restoredBackup = parseSaveBackup(JSON.parse(JSON.stringify(backup)), 'natural');
if (!restoredBackup || restoredBackup.length !== 2 || restoredBackup[0].data.seed !== 1337 || restoredBackup[1].data.seed !== 2026) fail('world backup roundtrip');
else console.log('PASS two-world backup roundtrip');
if (parseSaveBackup({ ...backup, format: 'unknown' }, 'natural') || parseSaveBackup({ ...backup, worlds: [{ slot: 'natural', data: fantasySave }] }, 'natural')) fail('invalid world backup accepted');
else console.log('PASS invalid/mismatched world backup rejected');
const legacyBackup = parseSaveBackup(validCursorSave, 'natural');
if (!legacyBackup || legacyBackup[0].slot !== 'natural') fail('legacy single-save import');
else console.log('PASS legacy single-save import');

// ---- 4. 物品栏往复 ----
const slots1 = [{ type: 1, count: 64 }, null, { type: 134, count: 3 }, null, null, null, null, null, { type: 117, count: 1 }];
const sJson = JSON.stringify(serializeSlots(slots1));
const slots2 = deserializeSlots(JSON.parse(sJson));
if (JSON.stringify(serializeSlots(slots2)) !== sJson) fail('slots roundtrip');
else console.log('PASS slots roundtrip');

// ---- 5. 存档对象整体快照（ver 2：含 ver/seed/edits/chests/furnaces/entities）----
const save1 = {
  ver: 2, seed: 1337, savedAt: Date.now(),
  player: { x: 19.5, y: 65, z: 30.5, yaw: 0.65, pitch: -0.12, health: 17, hunger: 12.5, saturation: 4.5, air: 10, xp: 1507 },
  inv: serializeSlots(slots1), sel: 3, creative: false, dayTime: 17321, weather: 'rain', respawn: { x: 1, y: 2, z: 3 },
  edits: serializeEdits(e1),
  chests: { '5,60,-2': [[3, 12], 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, [117, 1]] },
  furnaces: serializeFurnaces(new Map([
    ['7,64,12', { i: { type: 18, count: 5 }, f: { type: 118, count: 1 }, o: { type: 136, count: 2 }, prog: 3.42, burn: 66.58, burnMax: 80 }],
    ['-3,40,7', { i: null, f: null, o: null, prog: 0, burn: 0, burnMax: 1 }],
  ])),
  entities: [
    ['pig', 20.5, 63.02, 31.5, 1.25, 8],
    ['zombie', 18.2, 62.0, 33.7, -0.5, 12],
  ],
};
const round = JSON.parse(JSON.stringify(save1));
const e5 = deserializeEdits(round.edits);
const f5 = deserializeFurnaces(round.furnaces);
const ent5 = deserializeEntities(round.entities);
if (!editsEqual(e1, e5) || round.player.health !== 17 || round.player.saturation !== 4.5 || round.player.xp !== 1507 || round.chests['5,60,-2'][0][0] !== 3) fail('full save snapshot');
else console.log('PASS full save snapshot (JSON-stable, ver 2)');

// ---- 6. 熔炉状态往返 ----
{
  const m1 = new Map([
    ['1,65,-4', { i: { type: 18, count: 3 }, f: { type: 140, count: 4 }, o: { type: 136, count: 1 }, prog: 7.5, burn: 2.5, burnMax: 5 }],
    ['9,70,9', { i: null, f: { type: 118, count: 2 }, o: null, prog: 0, burn: 0, burnMax: 1 }],
  ]);
  const j = JSON.stringify(serializeFurnaces(m1));
  const m2 = deserializeFurnaces(JSON.parse(j));
  const a = m2.get('1,65,-4'), b = m2.get('9,70,9');
  const ok6 = a && a.i.type === 18 && a.i.count === 3 && a.f.type === 140 && a.o.type === 136 && a.o.count === 1
    && Math.abs(a.prog - 7.5) < 1e-9 && Math.abs(a.burn - 2.5) < 1e-9 && Math.abs(a.burnMax - 5) < 1e-9
    && b && b.i === null && b.o === null && b.f.type === 118 && JSON.stringify(serializeFurnaces(m2)) === j;
  if (!ok6) fail('furnace state roundtrip');
  else console.log(`PASS furnace state roundtrip (${j.length} bytes JSON)`);
  // 损坏输入不抛异常
  const m3 = deserializeFurnaces({ bad: 'x', short: [1, 2], ok: [[18, 1], 0, 0, 0, 0, 80], nul: null });
  if (m3.size !== 1 || m3.get('ok').i.type !== 18) fail('furnace corrupt input');
  else console.log('PASS furnace corrupt input tolerated');
  // ver1 → ver2 迁移：furnaces/entities 字段缺省 → 空（熔炉全空、实体不恢复）
  const legacy = { ver: 1, seed: 1337, edits: {} };
  if (deserializeFurnaces(legacy.furnaces).size !== 0 || deserializeEntities(legacy.entities).length !== 0) fail('ver1 migration');
  else console.log('PASS ver1 → ver2 migration (furnaces empty, entities regenerate)');
}

// ---- 6b. 熔炉待领经验持久化（第 7 元素；0 时省略保持旧形状）----
{
  const m = new Map([
    ['1,65,-4', { i: null, f: { type: 118, count: 2 }, o: { type: 136, count: 3 }, prog: 2.13, burn: 4.2, burnMax: 80, xp: 2.1 }],
    ['9,70,9', { i: null, f: null, o: null, prog: 0, burn: 0, burnMax: 1, xp: 0 }],
  ]);
  const ser = serializeFurnaces(m);
  const back = deserializeFurnaces(JSON.parse(JSON.stringify(ser)));
  const a = back.get('1,65,-4'), b = back.get('9,70,9');
  const ok6b = ser['1,65,-4'].length === 7 && Math.abs(a.xp - 2.1) < 1e-9
    && ser['9,70,9'].length === 6 && b.xp === undefined
    && JSON.stringify(serializeFurnaces(back)) === JSON.stringify(ser);
  if (!ok6b) fail('furnace xp roundtrip');
  else console.log('PASS furnace xp roundtrip (7th element, zero omitted)');
  // 旧档 6 元素 → xp 缺省；7 元素负值/8 元素由校验拒绝
  const legacy6 = deserializeFurnaces({ '1,2,3': [0, 0, 0, 1, 2, 80] });
  const badLen = deserializeFurnaces({ '1,2,3': [0, 0, 0, 1, 2, 80, 1, 1] });
  const badXp = [
    { ...validCursorSave, furnaces: { '1,2,3': [0, 0, 0, 1, 2, 80, -0.5] } },
    { ...validCursorSave, furnaces: { '1,2,3': [0, 0, 0, 1, 2, 80, 1, 1] } },
  ];
  if (legacy6.get('1,2,3').xp !== undefined || badLen.size !== 0 || !badXp.every(s => !validateSaveData(s))) fail('furnace xp schema');
  else console.log('PASS furnace xp schema (legacy 6 accepted, negative/8-length rejected)');
}

// ---- 6c. 状态效果持久化（[[id, amp, 剩余秒], ...]）----
{
  const ser = serializeEffects([{ id: 'poison', amp: 0, t: 4.2 }, { id: 'regeneration', amp: 1, t: 3 }, { id: '', amp: 0, t: 9 }, { id: 'absorption', amp: 0, t: 0 }]);
  const back = deserializeEffects(JSON.parse(JSON.stringify(ser)));
  const ok6c = ser.length === 2 && ser[0][0] === 'poison' && ser[0][1] === 0 && Math.abs(ser[0][2] - 4.2) < 1e-9
    && back.length === 2 && back[1].id === 'regeneration' && back[1].amp === 1 && back[1].t === 3;
  if (!ok6c) fail('effects roundtrip');
  else console.log('PASS effects roundtrip (invalid entries dropped)');
  // 坏输入（长度、类型、amp 越界、t 非正）与 schema 校验
  const bad = deserializeEffects([['poison'], ['poison', 0, 5, 5], ['', 0, 5], ['poison', -1, 5], ['poison', 256, 5], ['poison', 0, 0], ['poison', 0, NaN], 'x', null]);
  const badSaves = [
    { ...validCursorSave, effects: [['poison', -1, 5]] },
    { ...validCursorSave, effects: [['poison', 0, 0]] },
    { ...validCursorSave, effects: [['poison', 0]] },
    { ...validCursorSave, effects: 'x' },
  ];
  if (bad.length !== 0 || badSaves.some(s => validateSaveData(s)) || !validateSaveData({ ...validCursorSave, effects: [['regeneration', 2, 12.5]] })) fail('effects schema');
  else console.log('PASS effects schema (amp 0..255, t in (0,1e6], cap 32)');
}


// ---- 6d. 附魔槽位（长度 4 = [type, count, dur|null, ench]；旧档 2/3 长度不变）----
{
  const plain = serializeSlots([null, { type: 103, count: 1, dur: 59 }, { type: 12, count: 5 }]);
  const enchanted = serializeSlots([{ type: 105, count: 1, dur: 40, ench: [1, 3, 3, 2] }]);
  const enchNoDur = serializeSlots([{ type: 118, count: 3, ench: [0, 1] }]);
  const back = deserializeSlots(JSON.parse(JSON.stringify([...plain, ...enchanted, ...enchNoDur])), 5);
  const ok6d = plain[0] === 0 && plain[1].length === 3 && plain[2].length === 2
    && enchanted[0].length === 4 && enchanted[0][2] === 40 && JSON.stringify(enchanted[0][3]) === '[1,3,3,2]'
    && enchNoDur[0].length === 4 && enchNoDur[0][2] === null
    && back[1].dur === 59 && back[2].dur === undefined
    && JSON.stringify(back[3].ench) === '[1,3,3,2]' && back[3].dur === 40
    && JSON.stringify(back[4].ench) === '[0,1]' && back[4].dur === undefined;
  if (!ok6d) fail('enchanted slot roundtrip');
  else console.log('PASS enchanted slot roundtrip (length 4, null dur, legacy 2/3 unchanged)');
  // 坏输入：奇数长度附魔、等级越界、空数组、非数组、5 元素
  const bad = [
    [105, 1, 40, [1]],
    [105, 1, 40, [1, 9]],
    [105, 1, 40, []],
    [105, 1, 40, 'x'],
    [105, 1, 40, [1, 3], 7],
    [105, 1, null],
  ];
  const badSlots = deserializeSlots(bad, bad.length);
  const badSaves = [
    { ...validCursorSave, inv: [[105, 1, 40, [1, 9]], 0, 0, 0, 0, 0, 0, 0, 0] },
    { ...validCursorSave, inv: [[105, 1, 40, [1]], 0, 0, 0, 0, 0, 0, 0, 0] },
    { ...validCursorSave, inv: [[105, 1, 40, [1, 3, 2]], 0, 0, 0, 0, 0, 0, 0, 0] },
  ];
  if (badSlots.some(v => v !== null) || badSaves.some(s => validateSaveData(s))
    || !validateSaveData({ ...validCursorSave, inv: [[105, 1, 40, [1, 3]], 0, 0, 0, 0, 0, 0, 0, 0] })) fail('enchanted slot schema');
  else console.log('PASS enchanted slot schema (levels 1..5, even pairs, cap 4 enchantments)');
  // 熔炉槽位复用同一编码：附魔工具进熔炉（燃料）也要往返一致
  const fm = new Map([['2,64,2', { i: { type: 105, count: 1, dur: 12, ench: [1, 2] }, f: null, o: null, prog: 0, burn: 0, burnMax: 1 }]]);
  const fback = deserializeFurnaces(JSON.parse(JSON.stringify(serializeFurnaces(fm))));
  const f = fback.get('2,64,2');
  if (!f || f.i.dur !== 12 || JSON.stringify(f.i.ench) !== '[1,2]') fail('furnace enchanted slot roundtrip');
  else console.log('PASS furnace enchanted slot roundtrip');
}

// ---- 7. 实体快照往返 + 就近截断 ----
{
  const mobs = [
    { type: 'pig', pos: { x: 1, y: 2, z: 3 }, yaw: 0.5, health: 8 },
    { type: 'zombie', pos: { x: 10.5, y: 64, z: -2.25 }, yaw: -1.25, health: 12 },
    { type: 'cow', pos: { x: 0.5, y: 2, z: 0.5 }, yaw: 3.1, health: 10, dying: 0.5 }, // 濒死不保留
    { type: 'sheep', pos: { x: 100, y: 2, z: 100 }, yaw: 0, health: 8 }, // 距离最远
  ];
  const ref = { x: 0, y: 2, z: 0 };
  const j = JSON.stringify(serializeEntities(mobs, ref, 64));
  const list = deserializeEntities(JSON.parse(j));
  const order = list.map(e => e.type).join(',');
  const okAll = list.length === 3 && order.startsWith('pig') // 濒死的 cow 被排除 → 只有 3 只，最近者在前
    && list[0].x === 1 && list[0].health === 8 && list.find(e => e.type === 'zombie').y === 64
    && JSON.stringify(deserializeEntities(JSON.parse(j))) !== '[]'
    && JSON.stringify(serializeEntities(list.map(e => ({ ...e, pos: { x: e.x, y: e.y, z: e.z }, dying: undefined })), ref, 64)) === j;
  if (!okAll) fail(`entities roundtrip (${order})`);
  else console.log(`PASS entities roundtrip (${j.length} bytes JSON, dying dropped)`);
  // 就近截断：cap=2 → 保留距 ref 最近的两只（最远的 sheep 被丢弃）
  const c2 = deserializeEntities(JSON.parse(JSON.stringify(serializeEntities(mobs, ref, 2))));
  if (c2.length !== 2 || c2.some(e => e.type === 'sheep')) fail('entities cap nearest');
  else console.log('PASS entities cap nearest (cap=2 keeps closest, sheep dropped)');
  // 损坏输入
  const bad = deserializeEntities([null, [1, 2, 3], ['pig', 1, 2, 3, 0, 8], 'x']);
  if (bad.length !== 1 || bad[0].type !== 'pig') fail('entities corrupt input');
  else console.log('PASS entities corrupt input tolerated');
}

// ---- 7b. 实体 flags：剪毛（bit0）与幼崽（bit1），长度 7/9 必须通过存档校验 ----
{
  const mobs = [
    { type: 'sheep', pos: { x: 1, y: 2, z: 3 }, yaw: 0, health: 8, sheared: true },
    { type: 'cow', pos: { x: 2, y: 2, z: 3 }, yaw: 0, health: 5, baby: true },
    { type: 'villager', pos: { x: 3, y: 2, z: 3 }, yaw: 0, health: 12, home: { x: 3, z: 3 }, baby: true },
  ];
  const arr = serializeEntities(mobs, { x: 0, y: 2, z: 0 }, 64);
  const back = deserializeEntities(JSON.parse(JSON.stringify(arr)));
  const sheep = back.find(e => e.type === 'sheep'), cow = back.find(e => e.type === 'cow'), vil = back.find(e => e.type === 'villager');
  if (!sheep?.sheared || sheep.baby || !cow?.baby || cow.sheared || !vil?.baby || !vil.home) fail('entity flags roundtrip');
  else console.log('PASS entity flags roundtrip (bit0 sheared / bit1 baby, home preserved)');
  // 关键回归：长度 7 / 9 的实体条目必须被 validateSaveData 接受。
  // 旧实现只允许 6/8，任何「剪过毛的羊」或「幼崽」都会让整份存档被判为损坏（读档等于丢档）。
  const withFlags = { ...validCursorSave, entities: arr };
  if (!validateSaveData(withFlags)) fail('flagged entity snapshot rejected by validateSaveData');
  else console.log('PASS flagged entity snapshot accepted by validateSaveData (6/7/8/9)');
  // 长度 11 自 R41/R86 起合法（项圈色尾项），16 才是超长形状
  if (validateSaveData({ ...validCursorSave, entities: [['pig', 1, 2, 3, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]] })) fail('over-long entity accepted');
  else console.log('PASS over-long entity snapshot rejected (length 16)');
}

// ---- 7c. 长度 13：驯服/坐下/拴绳 flags（bit2-4）+ 拴绳桩坐标（D68-73）----
// 形状 = [type, x, y, z, yaw, health, homeX, homeZ, flags, color, knotX, knotY, knotZ]
{
  const tamed = ['wolf', 1, 64, 2, 0, 20, 0, 0, 4, 0, 0, 0, 0]; // flags bit2 = tame
  const leashed = ['cow', 2, 64, 3, 0, 10, 0, 0, 16, 0, 5, 64, 3]; // bit4 = leashed + 桩坐标
  if (!validateSaveData({ ...validCursorSave, entities: [tamed, leashed] })) fail('length-13 entity snapshot rejected');
  else console.log('PASS length-13 entity snapshot accepted (tame / leash knot)');
  // 羊色槽仍在第 10 位：13 长度同样必须 0..15
  if (validateSaveData({ ...validCursorSave, entities: [['wolf', 1, 64, 2, 0, 20, 0, 0, 4, 16, 0, 0, 0]] })) fail('length-13 bad color accepted');
  else console.log('PASS length-13 color slot range enforced');
  // 桩坐标必须有限数
  if (validateSaveData({ ...validCursorSave, entities: [['cow', 2, 64, 3, 0, 10, 0, 0, 16, 0, 'x', 64, 3]] })) fail('length-13 bad knot accepted');
  else console.log('PASS length-13 leash knot must be finite');
}

// ---- 7d. 画 / 空拴绳桩 / 失眠计时（ver 3 可选字段，D88）----
{
  const ok = { ...validCursorSave, paintings: [[10, 20, 30, 0, 2, 2, 1], [-5, 64, 7, 3, 1, 2, 4], [0, 40, 0, 0, 4, 4, 9]], leashKnots: [[1, 64, 2]], rest: 3600.5 };
  if (!validateSaveData(ok)) fail('paintings / leashKnots / rest rejected');
  else console.log('PASS paintings + leash knots + rest accepted');
  const bad = [
    { ...validCursorSave, paintings: [[10, 20, 30, 4, 2, 2, 1]] },      // 朝向越界
    { ...validCursorSave, paintings: [[10, 20, 30, 0, 3, 2, 1]] },      // 非官方画布（3×2）
    { ...validCursorSave, paintings: [[10, 20, 30, 0, 2, 2, 10]] },     // 图案越界（motif ≥ 10）
    { ...validCursorSave, paintings: [[10, 0, 30, 0, 2, 2, 1]] },       // y 越界
    { ...validCursorSave, paintings: [[10, 20, 30, 0, 2, 2]] },         // 长度不是 7
    { ...validCursorSave, leashKnots: [[1, 64]] },                      // 桩坐标长度不是 3
    { ...validCursorSave, rest: -1 },                                   // 负数
  ];
  if (bad.some(validateSaveData)) fail('bad paintings / leashKnots / rest accepted');
  else console.log('PASS paintings / leashKnots / rest bounds enforced');
  if (!validateSaveData(validCursorSave)) fail('legacy save without paintings rejected');
  else console.log('PASS legacy save without paintings accepted (empty)');
  // R9-D 展示框旋转档（可选字段）：键 'x,y,z' → 0..7
  if (!validateSaveData({ ...validCursorSave, frameRot: { '1,64,2': 0, '-5,70,7': 7 } })) fail('frameRot field rejected');
  else console.log('PASS frameRot accepted');
  const badRot = [
    { ...validCursorSave, frameRot: { '1,64,2': 8 } },      // 超出 0..7
    { ...validCursorSave, frameRot: { '1,64,2': 1.5 } },    // 非整数
    { ...validCursorSave, frameRot: { 'x,64,2': 1 } },      // 键不是坐标
    { ...validCursorSave, frameRot: [1, 2, 3] },            // 不是对象
  ];
  if (badRot.some(validateSaveData)) fail('bad frameRot accepted');
  else console.log('PASS frameRot bounds enforced');
}

// ---- 7c. 装备槽（ver 2 可选：4 格，越界或坏槽位须拒绝）----
{
  const armorSave = { ...validCursorSave, armor: [0, [106, 1, 165], [133, 1, 240], 0] };
  const badArmor = [
    { ...validCursorSave, armor: [0, 0, 0, 0, 0] },              // 超过 4 格
    { ...validCursorSave, armor: [[106, 65]] },                  // 数量越界
    { ...validCursorSave, armor: [[106, 1, -1]] },               // 耐久为负
    { ...validCursorSave, armor: 'nope' },
  ];
  if (!validateSaveData(armorSave) || badArmor.some(validateSaveData)) fail('armor save schema');
  else console.log('PASS armor slot schema (4 slots, optional field)');
  if (!validateSaveData(validCursorSave)) fail('legacy save without armor rejected');
  else console.log('PASS legacy save without armor accepted (empty equipment)');
}

// ---- 7d. 羊 16 色（Day9：长度 10 = 9 形状 + color 0..15；白羊保持 9 形状）----
{
  const colored = { ...validCursorSave, entities: [['sheep', 1, 2, 3, 0, 8, 0, 0, 1, 14]] }; // 红 14 + sheared
  if (!validateSaveData(colored)) fail('sheep color snapshot (len 10) rejected');
  else console.log('PASS sheep color snapshot (length 10, color 0..15)');
  if (validateSaveData({ ...colored, entities: [['sheep', 1, 2, 3, 0, 8, 0, 0, 1, 16]] })) fail('color > 15 accepted');
  else console.log('PASS over-range color rejected by schema');
}

// ---- 8. 村民 home 持久化（ver 2 可选字段：长度 8 条目；长度 6 旧格式保持兼容）----
{
  const mobs = [
    { type: 'villager', pos: { x: 5.2, y: 64, z: -3.8 }, yaw: 0.4, health: 12, home: { x: 5, z: -4 } },
    { type: 'villager', pos: { x: 1, y: 64, z: 1 }, yaw: 0, health: 12 }, // 无 home（未记录/非村民）
  ];
  const ref = { x: 0, y: 64, z: 0 };
  const j = JSON.stringify(serializeEntities(mobs, ref, 64));
  const list = deserializeEntities(JSON.parse(j));
  const withHome = list.find(e => e.type === 'villager' && e.home);
  const ok8 = !!withHome && withHome.home.x === 5 && withHome.home.z === -4
    && list.some(e => e.type === 'villager' && !e.home) // 无 home 的条目不伪造字段
    && deserializeEntities([['villager', 1, 64, 2, 0, 12]]).length === 1 // 旧长度 6 条目兼容
    && deserializeEntities([['villager', 1, 64, 2, 0, 12]])[0].home === undefined
    && JSON.stringify(serializeEntities(list.map(e => ({ ...e, pos: { x: e.x, y: e.y, z: e.z }, dying: undefined })), ref, 64)) === j; // 再序列化 JSON 稳定
  if (!ok8) fail('villager home roundtrip');
  else console.log(`PASS villager home roundtrip (${j.length} bytes JSON, optional field, len-6 legacy kept)`);
  // 长度 7 = 基础 + flags（羊已剪毛），不含 home
  const flags7 = deserializeEntities([['sheep', 1, 64, 2, 0, 8, 1]]);
  if (flags7.length !== 1 || flags7[0].sheared !== true || flags7[0].home !== undefined) fail('entities length-7 flags rejected');
  else console.log('PASS entities length-7 parses as flags without home');
  // flags bit0 之外的值按未剪毛处理；长度 5 / 10 仍然拒绝
  const flagsZero = deserializeEntities([['sheep', 1, 64, 2, 0, 8, 0]]);
  const flagsOdd = deserializeEntities([['sheep', 1, 64, 2, 0, 8, 2]]);
  const badLen = deserializeEntities([['sheep', 1, 64, 2, 0], ['sheep', 1, 64, 2, 0, 8, 1, 1, 1, 1]]);
  if (flagsZero[0].sheared !== false || flagsOdd[0].sheared !== false || badLen.length !== 0) fail('entity flags bounds');
  else console.log('PASS entity flags bit0 only, other lengths rejected');
}

// ---- 9. 剪毛状态持久化（长度 7 / 9，与村民 home 组合）----
{
  const mobs = [
    { type: 'sheep', pos: { x: 3, y: 64, z: 2 }, yaw: 1.2, health: 8, sheared: true },
    { type: 'sheep', pos: { x: 4, y: 64, z: 2 }, yaw: 0, health: 8 },
    { type: 'villager', pos: { x: 6, y: 64, z: 2 }, yaw: 0, health: 12, home: { x: 6, z: 2 }, sheared: true },
  ];
  const ref = { x: 0, y: 64, z: 0 };
  const raw = serializeEntities(mobs, ref, 64);
  const lens = raw.map(e => e.length).sort((a, b) => a - b);
  const back = deserializeEntities(JSON.parse(JSON.stringify(raw)));
  const shearedSheep = back.filter(e => e.type === 'sheep' && e.sheared);
  const plainSheep = back.filter(e => e.type === 'sheep' && !e.sheared);
  const villager = back.find(e => e.type === 'villager');
  const ok9 = lens.join() === '6,7,9' && shearedSheep.length === 1 && plainSheep.length === 1
    && !!villager && villager.sheared === true && villager.home && villager.home.x === 6;
  if (!ok9) fail('sheared flag roundtrip');
  else console.log('PASS sheared flag roundtrip (len 7 / 9, sheep and villager+home)');
}

/* —— D62：酿造台状态往返 + 药水（ID 294）等 >255 物品的槽位校验 —— */
{
  const map = new Map([
    ['10,64,-3', { b: [{ type: 291, count: 1 }, { type: 307, count: 1 }, null], i: { type: 305, count: 3 }, f: { type: 306, count: 2 }, uses: 17, prog: 8.5 }],
  ]);
  const raw = serializeBrews(map);
  const back = deserializeBrews(JSON.parse(JSON.stringify(raw)));
  const st = back.get('10,64,-3');
  const okBrew = !!st && st.b[0]?.type === 291 && st.b[1]?.type === 307 && st.b[2] === null
    && st.i?.type === 305 && st.i.count === 3 && st.f?.type === 306 && st.uses === 17 && Math.abs(st.prog - 8.5) < 1e-9;
  if (!okBrew) fail('brew state roundtrip');
  else console.log('PASS brew state roundtrip (bottles/ingredient/fuel/uses/progress)');

  const brewSave = { ...validCursorSave, ver: 3, brews: raw };
  if (!validateSaveData(brewSave)) fail('brews field rejected by schema');
  const badBrews = [
    { ...brewSave, brews: { '10,64,-3': [0, 0, 0, 0, 0, 17] } },              // 长度 6
    { ...brewSave, brews: { '10,64,-3': [0, 0, 0, 0, 0, -1, 0] } },           // 负数次数
    { ...brewSave, brews: { 'not-a-key': [0, 0, 0, 0, 0, 1, 0] } },           // 坏坐标
    { ...brewSave, brews: { '10,64,-3': [0, 0, 0, 0, 0, 1, 0, 9] } },         // 长度 8
  ];
  if (badBrews.some(validateSaveData)) fail('malformed brews accepted');
  else console.log('PASS brews schema (valid accepted, malformed rejected)');

  // D444/D448/D453 发射器/漏斗/观察者：序列化往返 + schema 正反用例
  {
    const dmap = new Map([['5,6,7', { face: 2, slots: Array.from({ length: 9 }, (_, i) => (i === 0 ? { type: 557, count: 12 } : null)) }]]);
    const draw = serializeDispensers(dmap);
    const dback = deserializeDispensers(JSON.parse(JSON.stringify(draw)));
    const dOk = dback.get('5,6,7')?.face === 2 && dback.get('5,6,7')?.slots[0]?.type === 557 && dback.get('5,6,7')?.slots[0]?.count === 12;
    const dSave = { ...validCursorSave, ver: 3, dispensers: draw };
    if (!dSave.ver || !validateSaveData(dSave)) fail('dispensers field rejected by schema');
    const badDisp = [
      { ...dSave, dispensers: { '5,6,7': [2, 0, 0, 0, 0, 0, 0, 0, 0] } },                    // 长度 9
      { ...dSave, dispensers: { '5,6,7': [6, 0, 0, 0, 0, 0, 0, 0, 0, 0] } },                 // face 越界
      { ...dSave, dispensers: { 'bad': [2, 0, 0, 0, 0, 0, 0, 0, 0, 0] } },                   // 坏坐标
    ];
    if (badDisp.some(validateSaveData)) fail('malformed dispensers accepted');
    const hmap = new Map([['-3,64,12', { face: 3, slots: Array.from({ length: 5 }, (_, i) => (i === 1 ? { type: 518, count: 3 } : null)) }]]);
    const hraw = serializeHoppers(hmap);
    const hback = deserializeHoppers(JSON.parse(JSON.stringify(hraw)));
    const hOk = hback.get('-3,64,12')?.face === 3 && hback.get('-3,64,12')?.slots[1]?.type === 518;
    const hSave = { ...validCursorSave, ver: 3, hoppers: hraw };
    if (!validateSaveData(hSave)) fail('hoppers field rejected by schema');
    const badHops = [
      { ...hSave, hoppers: { '-3,64,12': [3, 0, 0, 0, 0] } },                                // 长度 5
      { ...hSave, hoppers: { '-3,64,12': [9, 0, 0, 0, 0, 0] } },                             // face 越界
    ];
    if (badHops.some(validateSaveData)) fail('malformed hoppers accepted');
    const obs = { ...validCursorSave, ver: 3, observers: [[1, 2, 3, 4], [-5, 64, 7, 0]] };
    if (!validateSaveData(obs)) fail('observers field rejected by schema');
    const badObs = [
      { ...obs, observers: [[1, 2, 3]] },          // 长度 3
      { ...obs, observers: [[1, 2, 3, 9]] },       // face 越界
    ];
    if (badObs.some(validateSaveData)) fail('malformed observers accepted');
    if (!(dOk && hOk)) fail('dispenser/hopper roundtrip');
    else console.log('PASS dispenser/hopper/observer roundtrip + schema (R15)');
  }

  // 第14波：合成器 [朝向, 9 格库存, 输出缓冲] 形状校验（合法放行、长度/朝向/槽位坏拒绝）
  {
    const goodCrafter = [0, [5, 64], 0, 0, 0, 0, 0, 0, 0, 0, [4, 2]];
    const okSave = { ...validCursorSave, ver: 4, crafters: { '1,2,3': goodCrafter } };
    const bad = [
      { ...okSave, crafters: { '1,2,3': goodCrafter.slice(0, 10) } },          // 长度 10
      { ...okSave, crafters: { '1,2,3': [4, ...goodCrafter.slice(1)] } },       // 朝向越界
      { ...okSave, crafters: { 'bad-key': goodCrafter } },                      // 键形坏
      { ...okSave, crafters: { '1,2,3': [0, [5, 64], 0, 0, 0, 0, 0, 0, 0, 0, [5, 65]] } }, // 槽位 count 越界
    ];
    if (!validateSaveData(okSave)) fail('valid crafters rejected');
    else if (bad.some(validateSaveData)) fail('malformed crafters accepted');
    else console.log('PASS crafters schema (valid accepted, malformed rejected; 第14波)');
  }

  // >255 的物品 ID 必须能通过槽位校验（P0：旧实现写死 255 → 含药水/染料的整档被判损坏）
  const highIds = [274, 282, 291, 294, 305, 306, 308];
  const enc = serializeSlots(highIds.map(t => ({ type: t, count: 1 })));
  const dec = deserializeSlots(enc, highIds.length);
  const okHigh = dec.every((s, i) => s && s.type === highIds[i]);
  const highSave = { ...validCursorSave, ver: 3, inv: enc.concat(new Array(9 - enc.length).fill(0)) };
  if (!okHigh || !validateSaveData(highSave)) fail('item ids > 255 in slots');
  else console.log('PASS slot ids above 255 (dyes/potions/brewing items survive schema)');

  // R9-G D269 交易状态：uses/demand/day 校验（合法放行、键形/数值越界拒绝）
  const goodTrade = { ...validCursorSave, ver: 3, tradeState: { day: 12, uses: [['4:1', 3], ['-9:0', 0]], demand: [['4:1', 5]] } };
  if (!validateSaveData(goodTrade)) fail('valid tradeState rejected');
  const badTrade = [
    { ...goodTrade, tradeState: { ...goodTrade.tradeState, day: -1 } },                       // 负补货日
    { ...goodTrade, tradeState: { ...goodTrade.tradeState, uses: [['bad-key', 3]] } },        // 键形坏
    { ...goodTrade, tradeState: { ...goodTrade.tradeState, demand: [['4:1', 65]] } },         // 需求 > 64
    { ...goodTrade, tradeState: { ...goodTrade.tradeState, uses: [['4:1', -1]] } },           // 负次数
  ];
  if (badTrade.some(validateSaveData)) fail('malformed tradeState accepted');
  else console.log('PASS tradeState schema (valid accepted, malformed rejected)');
}

// ---- S5 边界：槽位 ID 上限 / 坏数据容错 / 旧档缺家族字段 ----
{
  const maxIdSave = { ...validCursorSave, ver: 4, inv: [[2047, 1], 0, 0, 0, 0, 0, 0, 0, 0] };
  const overIdSave = { ...validCursorSave, ver: 4, inv: [[2048, 1], 0, 0, 0, 0, 0, 0, 0, 0] };
  if (!validateSaveData(maxIdSave)) fail('合法高位槽位 ID 2047 被拒');
  if (validateSaveData(overIdSave)) fail('越界槽位 ID 2048 被放行');
  else console.log('PASS slot id bound (2047 accepted, 2048 rejected)');

  // 旧档无 family 字段：校验层不拒绝（家族由槽位 / 存储键推断；跨家族写回拒绝在导入层）
  const legacyNoFamily = { ...validCursorSave, ver: 2, worldStyle: 'natural-v1' };
  if (!validateSaveData(legacyNoFamily)) fail('旧档缺 family 字段被拒');
  else console.log('PASS legacy save without family field accepted at validation layer');

  const { encodeChunk, decodeChunk } = await import('../../src/storage/chunkcodec.ts');
  const data = new Uint16Array(16 * 16 * 512);
  data[0] = 3; data[1000] = 13;
  const packed = encodeChunk(data);
  const back = decodeChunk(packed);
  if (!back || back[0] !== 3 || back[1000] !== 13) fail('codec roundtrip mismatch');
  // 坏 / 截断包由解码层拒绝（抛错）；cacheGet 两处调用点均捕获并清除坏行，生成回退兜底。
  let rejected = false;
  try { decodeChunk(packed.slice(0, Math.max(1, packed.length - 4))); } catch { rejected = true; }
  if (!rejected) fail('truncated codec blob should be rejected');
  else console.log('PASS codec corrupt/truncated blob rejected by decoder (caller evicts row)');
}

if (!ok) process.exit(1);
console.log('ALL PASS');
