// 范围二：材料族覆盖矩阵。
//
// 两层证据：
//   A. ID 级清点：打包 src/blocks.ts，遍历 BLOCKS + ITEMS，按名称关键字归入 13 个材料族，
//      记录每族条目数、代表条目（中文/英文名）、是否有独立 tiles 视觉表现（方块）。
//   B. 使用面聚合：读取范围一两份实例 JSON（instance-fantasy/natural-1337.json），
//      统计每个材料族被哪些真实采样结构使用（familyTally / idBreakdown）。
//
// 输出：material-matrix.json + material-matrix.md（test/artifacts/structures-audit/）。
// 不修改源码。用法：node tools/material_family_matrix.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const art = path.join(root, 'test', 'artifacts', 'structures-audit');

const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const entry = path.join(tmpDir, `.mat_matrix_entry.${process.pid}.ts`);
fs.writeFileSync(entry, `
import { BLOCKS, ITEMS, nameOf, BLOCK_EN } from '../../src/blocks';
export { BLOCKS, ITEMS, nameOf, BLOCK_EN };
`);
const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { mat_matrix: entry },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const banner = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) {}
`;
const out = await built.generate({ format: 'esm', banner });
const bundlePath = path.join(tmpDir, `.mat_matrix.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);

// 13 个目标材料族 + terrain/plant 补充族（顺序即报告列序）
const FAMILIES = [
  'rock', 'brick', 'wood', 'metal', 'glass', 'crystal', 'fabric',
  'light', 'furniture', 'machine', 'redstone', 'armor', 'held',
  'plant', 'terrain',
];

// 中文关键字规则（先匹配中文名；英文仅作兜底，避免 Bedrock/Bookshelf 这类子串误匹配）。
const RULES_ZH = [
  ['armor',   /头盔|胸甲|护腿|靴子|盔甲|护甲|盾/],
  ['held',    /剑|镐|斧|锹|锄|弓|箭|钓竿|铲|食物|苹果|面包|锭|珍珠|药水|卷轴|雪球|蛋|胡萝卜|土豆|甜菜|种子|骨头|肉|牛排|猪排|羊排|鸡肉|鱼|兔肉|浆果|糖|蛋糕|曲奇|染料|桶|剪刀|燧石|胡萝卜/],
  ['machine', /发射器|漏斗|观测器|观察者|投掷器|活塞|分配器|机器|TNT|炸弹/],
  ['redstone',/红石|拉杆|按钮|中继|比较器|侦测|引线|绊线|探测器|目标方块/],
  ['furniture',/书架|箱子|工作台|讲台|椅子|桌子|床|熔炉|高炉|烟熏|锻造|切石|石匠|制图|织布|堆肥|鞍|花盆|酿造台|砂轮|铁砧|附魔台|祭坛|展示框|唱片机|音符盒|信标|传送门框架/],
  ['light',   /荧石|萤石|蜡烛|火把|菌光体|灯笼|火焰|营火|篝火|南瓜灯|蛙明灯|发光|灯/],
  ['fabric',  /羊毛|地毯|织物|蜘蛛网/],
  ['glass',   /玻璃/],
  ['crystal', /紫水晶|水晶|石英|晶簇|钻石块/],
  ['metal',   /铁|金|铜|青金|绿宝石|金属|栏杆|锁链|铁门/],
  ['brick',   /砖块|石砖|砂岩|沙岩|深板岩砖|深板岩瓦|凝灰岩砖/],
  ['wood',    /原木|木材|木板|木|栅栏|木门|船|桶|砧板|标志|牌/],
  ['plant',   /叶|树苗|花|草|藤|菌|茎|秆|芦苇|庄稼|小麦|胡萝卜|土豆|马铃薯|南瓜|西瓜|灌木|珊瑚|甜菜|种子|浆果|蒲公英|虞美人|菊|海带/],
  ['terrain', /草|泥土|土|沙|砾|雪|冰|水|岩浆|黏土|陶瓦|耕地|基岩|地狱岩|下界岩|灵魂沙|菌岩/],
  ['rock',    /石|圆石|苔石|黑曜石|安山岩|闪长岩|花岗岩|石灰岩|灰岩|深板岩/],
];
const RULES_EN = [
  ['armor',   /Helmet|Chestplate|Leggings|Boots|Shield/],
  ['held',    /Sword|Pickaxe|Axe|Shovel|Hoe|Bow|Arrow|Fishing|Apple|Bread|Dye|Bucket|Shears|Flint|Cookie|Carrot|Potato|Melon|Seeds|Bone|Meat|Steak|Pork|Mutton|Chicken|Fish|Rabbit|Berry|Sugar|Cake|Pie/],
  ['machine', /Dispenser|Hopper|Observer|Dropper|Piston|TNT/],
  ['redstone',/Redstone|Lever|Button|Repeater|Comparator|Tripwire/],
  ['furniture',/Bookshelf|Chest|Crafting|Lectern|Chair|Table|Bed|Furnace|Blast|Smoker|Smithing|Stonecutter|Cartography|Loom|Composter|Saddle|Flower|Brewing|Grindstone|Anvil|Enchant/],
  ['light',   /Glowstone|Candle|Torch|Shroomlight|Lantern|Fire|Campfire|Froglight|Jack|Bulb|Conduit|Vine|Light/],
  ['fabric',  /Wool|Carpet|Fabric/],
  ['glass',   /Glass/],
  ['crystal', /Amethyst|Crystal|Quartz|Diamond Block/],
  ['metal',   /Iron|Gold|Copper|Lapis|Emerald|Metal|Bars|Chain/],
  ['brick',   /Bricks|Sandstone|Tile/],
  ['wood',    /Log|Planks|Wood|Fence|Door|Boat|Barrel|Sign|Trapdoor/],
  ['plant',   /Leaves|Sapling|Flower|Grass|Vine|Mushroom|Stem|Cane|Wheat|Carrot|Potato|Pumpkin|Melon|Bush|Coral|Beet|Seed|Berry/],
  ['terrain', /Grass|Dirt|Sand|Gravel|Snow|Ice|Water|Lava|Clay|Terracotta|Farmland|Bedrock|Nether|Soul|Nylium/],
  ['rock',    /Stone|Cobblestone|Obsidian|Andesite|Diorite|Granite|Limestone|Rock/],
];

function classify(id) {
  const zh = M.nameOf(id) || '';
  for (const [fam, re] of RULES_ZH) if (re.test(zh)) return fam;
  const en = (M.BLOCK_EN && M.BLOCK_EN[id]) || '';
  for (const [fam, re] of RULES_EN) if (re.test(en)) return fam;
  return 'other';
}

// ID 级清点
const entries = new Map(); // fam -> [{id, zh, en, visual}]
const allIds = new Set([...Object.keys(M.BLOCKS).map(Number), ...Object.keys(M.ITEMS).map(Number)]);
for (const id of allIds) {
  if (!id) continue;
  const fam = classify(id);
  const def = M.BLOCKS[id] || M.ITEMS[id];
  const zh = M.nameOf(id) || '?';
  const en = (M.BLOCK_EN && M.BLOCK_EN[id]) || '';
  const visual = !!(def && Array.isArray(def.tiles) && def.tiles.length);
  if (!entries.has(fam)) entries.set(fam, []);
  entries.get(fam).push({ id, zh, en, visual });
}

// 使用面聚合（实例 JSON）
const loadJson = (p) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null);
const inst = [loadJson(path.join(art, 'instance-fantasy-1337.json')), loadJson(path.join(art, 'instance-natural-1337.json'))]
  .filter(Boolean);

const famUsage = Object.fromEntries(FAMILIES.map((f) => [f, { structures: new Set(), ids: new Map() }]));
for (const doc of inst) {
  for (const row of doc.rows || []) {
    for (const b of row.idBreakdown || []) {
      const fam = classify(b.id); // 按本工具规则重分类，避免探针旧口径偏差
      if (!famUsage[fam]) continue;
      famUsage[fam].structures.add(row.name);
      famUsage[fam].ids.set(b.name, (famUsage[fam].ids.get(b.name) || 0) + b.count);
    }
  }
}

const familyMeta = {
  rock:      { cn: '岩石（素石/圆石/黑曜岩）', note: '承重与墙体主材' },
  brick:     { cn: '砖瓦（砖/石砖/砂岩/板岩砖）', note: '饰面与砌筑' },
  wood:      { cn: '木材', note: '框架/家具/门窗/栈道' },
  metal:     { cn: '金属', note: '结构包覆/装饰/构件' },
  glass:     { cn: '玻璃', note: '采光窗/穹顶/舱壁' },
  crystal:   { cn: '晶体（紫晶/石英/钻石块）', note: '晶簇/圣物/高光饰面' },
  fabric:    { cn: '织物（羊毛/地毯）', note: '铺垫/旗帜/软装饰' },
  light:     { cn: '发光件', note: '照明与氛围光' },
  furniture: { cn: '家具', note: '功能与陈设方块' },
  machine:   { cn: '机器件', note: '发射器/漏斗/活塞/TNT 等' },
  redstone:  { cn: '红石器件', note: '线路/开关/触发' },
  armor:     { cn: '装备（护甲）', note: '穿戴层，挂骨骼跟随' },
  held:      { cn: '手持物', note: '工具/武器/食物/材料' },
  plant:     { cn: '植物/作物', note: '植被/农田/装饰' },
  terrain:   { cn: '地形/土体', note: '天然地貌与承载层' },
};

const matrix = FAMILIES.map((fam) => {
  const list = entries.get(fam) || [];
  const usage = famUsage[fam] || { structures: [], ids: new Map() };
  const structures = [...usage.structures].sort();
  const topIds = [...usage.ids.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const missingVisual = list.filter((e) => !e.visual).map((e) => e.zh);
  return {
    family: fam,
    cn: familyMeta[fam].cn,
    note: familyMeta[fam].note,
    idCount: list.length,
    sample: list.slice(0, 10).map((e) => e.zh),
    hasTilesVisual: list.some((e) => e.visual),
    missingVisual,
    usedInStructures: structures,
    usedInCount: structures.length,
    topUsedIds: topIds,
  };
});

const otherList = entries.get('other') || [];
const report = {
  meta: {
    generatedAt: new Date().toISOString(),
    node: process.version,
    commitSha: (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })(),
    blockIds: M.BLOCKS ? Object.keys(M.BLOCKS).length : 0,
    itemIds: M.ITEMS ? Object.keys(M.ITEMS).length : 0,
  },
  matrix,
  unclassified: otherList.slice(0, 60).map((e) => ({ id: e.id, zh: e.zh, en: e.en })),
};

fs.mkdirSync(art, { recursive: true });
fs.writeFileSync(path.join(art, 'material-matrix.json'), JSON.stringify(report, null, 2));

// Markdown
const md = [];
md.push('# 范围二：材料族覆盖矩阵');
md.push('');
md.push(`- 生成时间：${report.meta.generatedAt}；源码 commit：${report.meta.commitSha}；Node ${report.meta.node}。`);
md.push(`- ID 级清点：BLOCKS ${report.meta.blockIds} 个、ITEMS ${report.meta.itemIds} 个；使用面取自范围一固定种子 1337 的两份真实实例取样。`);
md.push('- 判定口径：**独立视觉** = 方块有 tiles 贴图槽位 / 物品有手持或穿戴模型；**使用结构** = 在采样实例的 familyTally 中出现。');
md.push('');
md.push('| 材料族 | 中文名 | ID 数 | 独立视觉 | 代表条目 | 被使用结构数 | 使用结构（采样） | 缺口 / 备注 |');
md.push('|---|---|--:|---|---|--:|---|---|');
for (const m of matrix) {
  const visual = m.hasTilesVisual ? '是' : '否';
  const used = m.usedInCount ? `${m.usedInCount}` : '0（世界生成未使用）';
  const structs = m.usedInCount ? m.usedInStructures.slice(0, 12).join('、') : '—';
  const gap = m.missingVisual.length ? `缺贴图：${m.missingVisual.slice(0, 5).join('、')}` : m.note;
  md.push(`| ${m.family} | ${m.cn} | ${m.idCount} | ${visual} | ${m.sample.slice(0, 5).join('、')} | ${used} | ${structs} | ${gap} |`);
}
md.push('');
md.push('## 未归类条目（other，供后续规则补全）');
md.push('');
md.push(report.unclassified.map((e) => `- #${e.id} ${e.zh}${e.en ? '（' + e.en + '）' : ''}`).join('\n') || '（无）');
md.push('');
fs.writeFileSync(path.join(art, 'material-matrix.md'), md.join('\n'));

console.log(JSON.stringify({
  totalFamilies: matrix.length,
  byFamily: Object.fromEntries(matrix.map((m) => [m.family, { ids: m.idCount, structures: m.usedInCount }])),
  unclassified: report.unclassified.length,
}, null, 2));
console.log('wrote', path.relative(root, path.join(art, 'material-matrix.md')));
