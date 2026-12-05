/* 我的世界 — 网页版
 * 全局配置、用户设置与中英文文本
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */


/* global THREE */
/* 普通脚本模式（无 import）：直接双击 index.html 也能运行 */

declare global {
  interface Window {
    __syncCamFar?: () => void;
  }
}

/* ============================================================
   CONFIG
============================================================ */
// location 在 worker / node 契约里可能不存在（beacon_ui 等模块按需引入本文件）
export const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
export let FANTASY_WORLD = params.get('world') === 'fantasy' || params.has('struct');
export function _setFantasyWorld(value: boolean) { FANTASY_WORLD = value; }
// R48-D1273 维度基建：下界为第三世界类型（world=nether）——独立 seed 存储与存档槽
export let NETHER_WORLD = params.get('world') === 'nether';
// R52-D1432 维度基建：末地为第四世界类型（world=end）——独立 seed 存储与存档槽
export let END_WORLD = params.get('world') === 'end';
export const SEED_STORAGE_KEY = END_WORLD ? 'mc_seed_end' : NETHER_WORLD ? 'mc_seed_nether' : FANTASY_WORLD ? 'mc_seed' : 'mc_seed_natural';
/* 世界家族规范化取值（本轮新增，会话内恒定）。
 * 为什么需要它：世界身份此前只用三个互斥布尔表达，凡是「按世界区分」的调用点都得自己
 * 重写一遍三元表达式，漏写一处就会把不同世界的数据混到同一个命名空间——区块缓存键
 * （src/cache.ts）就是这样把自然/下界/末地压成同一个 natural 的。此处给出唯一权威取值，
 * 缓存、存档槽、备份轮转、导出封装一律用它，不再各自推导。
 * 取值与 SEED_STORAGE_KEY 的四分支一一对应，顺序也必须一致（下界 > 末地 > 奇观 > 自然）。 */
export type WorldFamily = 'natural' | 'fantasy' | 'nether' | 'end';
export function worldFamily(): WorldFamily {
  return NETHER_WORLD ? 'nether' : END_WORLD ? 'end' : FANTASY_WORLD ? 'fantasy' : 'natural';
}
export const WORLD_FAMILY: WorldFamily = worldFamily();
const requestedSeed = Number.parseInt(params.get('seed') || '', 10);
const storedSeed = (() => { try { return Number.parseInt(localStorage.getItem(SEED_STORAGE_KEY) || '', 10); } catch { return NaN; } })();
export const SEED = (Number.isFinite(requestedSeed) ? requestedSeed : Number.isFinite(storedSeed) ? storedSeed : 1337) >>> 0;
export const AUTOTEST = params.get('autotest') === '1';
export const CHUNK = 16, H = 512, SEA = 34;        // chunk size, world height (512 格以容纳直插云端的巨构), sea level
// World generation changes that alter terrain/structure output must advance this
// value so persisted chunks can never be mistaken for a newer generator.
// v5：新增青金石矿脉生成（官方批次/大小，见 worldgen.ts stampLapisVeins）——地形输出改变，
// 旧版本生成的区块不含青金石，必须递增以避免新旧生成器混淆。
// v6（2026-10-26）：方块 ID 重编号（青金石矿 105→251、附魔台 102→255 等，让位给物品 ID
// 空间）——v5 缓存里以 105 存储的青金石在 v6 语义下无效，必须整体失效重建。
export const WORLDGEN_VERSION = 41; // 第20波 奇观世界八文明巨构几何修复与形制升级（wonder_civ.ts stamp 输出改变）：aurelian 环上连续步道+城邦实体平台与径向入口连廊；voidchoir 壳内地板/钟室四柱双拱环/垂链锚块；mycelia 菌盖底板/菌柄内芯/中央→卫星菌丝桥；prism 晶柱径向外倾/档案立方三层楼板；titan 填实环形主甲板/双层维护甲板/齿轮传动轴；jovian 中上层环步道/环间斜梯连廊/3 宽十字天梯；seraph 三对羽状翼；cloudreef 发光航线与航标浮球。parity 基线在 fantasy 世界取指纹（tools/structure_parity_check.mjs 的 banner 为 world=fantasy），巨构几何改变使 crystal/citadel/ziggurat/continent 四区 hash 变化、spawn 区不变，基线已整体重生成（旧基线留档 test/artifacts/parity/）；fantasy 缓存命名空间按版本隔离重建 // 第19波 自然生态补全：树种升级/白桦·丛林巨树·深色橡木·红树/蘑菇岛/灰化土·砂土/滴水石洞穴/海带·可可·发光浆果藤/竹林边缘（extworldgen 确定性后处理——genChunkData 指纹不变，可观察输出改变 → 缓存命名空间整体失效重建） // 第16波 探索结构与群系：自然世界新增废弃营地/海底废墟/古迹废墟/试炼密室 + 村庄群系变体材料 + 子群系植被/细雪装饰（genChunkData 自然分支输出改变；奇观世界分支与 parity 指纹不变，基线版本字段单独更新；natural 缓存命名空间改按版本隔离） // 第15波 交互方块与生长系：紫水晶晶洞改「空心腔 + 母岩 + 芽/簇」（extworldgen 确定性后处理，genChunkData 指纹不变；缓存命名空间整体失效重建） // 第12波 末地深化：外岛 cell 群岛（heightAt END 分支扩展）+ 末地城多层/末地船 stamp（genChunkData END 分支输出改变 → 缓存命名空间整体失效重建；自然/奇观/下界分支与 parity 指纹不变，基线版本字段单独更新） // R83 下界深化：矿石/要塞/堡垒/化石/废弃传送门/巨型菌/玄武岩柱/群系过渡（extworldgen 确定性后处理；genChunkData 下界分支外的 parity 指纹不变，缓存命名空间整体失效重建——预期语义） // 第10波：地牢/废弃矿井/要塞自然刷怪笼（extworldgen 确定性后处理直写 u16 数据区——genChunkData 指纹不变，可观察输出改变 → 缓存命名空间整体失效重建） // R82（第4波）：珊瑚礁（extworldgen 确定性后处理，setExt 旁表通道——genChunkData 数据区不变、parity 指纹零漂移，缓存命名空间整体失效重建——预期语义） // R81：深板岩层/凝灰岩带 + 晶洞真玄武岩·方解石换装（extworldgen 确定性后处理，缓存命名空间整体失效重建——预期语义） // 第0波架构重构：区块存储 u8→u16（数据宽度变化 + 群系地表落格主通道，u8 时代缓存/存档回放整体失效重建） // R78：下界群系（netherBiomeAt 分流 + 群系地表） // R43：奇观美学装饰层 // R32-I：末地祭坛接入 + R31 府邸
/** 游戏规则（/gamerule；会话内状态，不随存档持久化——边界）。
 *  keepInventory 默认 true = 本项目既有行为（死亡不掉物品）；false = 官方默认语义（死亡掉落）。 */
export const gameRules = { keepInventory: true, doDaylightCycle: true, doMobSpawning: true, doMobLoot: true }; // D140 生物生成开关 + R9-E D265 掉落开关（官方 doMobLoot，只门禁物品掉落、经验保留——边界） // v8：D42 沙漠神殿结构接入（自然世界）——地形输出改变，v7 缓存/存档整体失效重建
const requestedRd = Number.parseInt(params.get('rd') || '', 10);
/**
 * 默认视距按「输出像素量」定标（实测：Iris Xe 集显在 2560×1440 下 rd=48 时
 * 极速飞行只有 81.5fps、rd=18 才稳定 90fps；1080p 则 rd=48 无压力）。
 * 2K 及以上输出默认 18 区块，1080p 级默认 32，更小窗口保持 48。
 * 玩家在设置里手动改过视距（或 URL `?rd=`）时以玩家为准——升到 48 在 2K 下会掉到 ~80fps，
 * 属于用户主动选择画质优先。
 */
function rdByPixels(): number {
  if (typeof window === 'undefined') return 48;
  const px = (window.innerWidth || 1280) * (window.innerHeight || 800);
  const dprCap = Math.min(2, window.devicePixelRatio || 1);
  const outPx = px * dprCap * dprCap;
  if (outPx >= 3_200_000) return 16;   // 2K 及以上：实测唯一有效杠杆是视距，2K@90 稳定点在 rd=16
  if (outPx >= 1_400_000) return 32;   // 1080p ~ 1440p：GPU 仍有富余，给足视距
  return 48;                           // 更小的窗口按原始视距跑
}
export let RD = Math.min(128, Math.max(6, Number.isFinite(requestedRd) ? requestedRd : rdByPixels()));
export let UNLOAD = RD + 4;
/** 待加载区块队列：扁平 Int32Array，每 4 槽一条 [cx, cz, distanceSq, priority]
 *  （此前为 9400+ 个元组数组，跨区块重建时整队分配 = 周期性 GC 尖峰）。
 *  PendingChunk 类型名保留给 _setPending 签名使用。 */
type PendingChunk = Int32Array;
export let pending: Int32Array | null = null, lastPC: string | null = null, pendingIdx = 0; // 区块流送状态（提前声明避免 TDZ）；pendingIdx = 已处理游标（条目序号，非扁平下标）
export const REACH = 5;                            // mining reach
export const GRAVITY = 32, JUMP_V = 9.2;
export const WALK = 4.3, SPRINT = 5.6;
// 创造飞行速度（player.ts 飞行分支使用）：普通飞行 / Shift 加速飞行（加速飞行为极速飞行的基准）
export const FLY_SPEED = 10.9, FLY_BOOST_SPEED = 21;
/** 极速飞行倍率：开启后水平/垂直目标速度严格为加速飞行的 5 倍（21 → 105 m/s）。 */
export const FAST_FLIGHT_MULT = 5;
export const PW = 0.3, PH = 1.8, EYE = 1.62;       // player half-width, height, eye height
export const STEP = 1 / 60;                        // physics fixed timestep（60Hz：与帧率一致，物理开销减半；最快 21m/s 每步 0.35 格，无穿墙风险）
// 昼夜交替：与《我的世界》官方一致 —— 1 游戏日 = 24000 tick = 20 现实分钟，20 tick/秒
// 0=日出 6000=正午 12000=日落 18000=午夜
const requestedTime = Number(params.get('time'));
export let dayTime = ((Number.isFinite(requestedTime) ? requestedTime : 800) % 24000 + 24000) % 24000;
/** 世界日计数（dayTime 每次回绕 +1；村民每日补货与未来日结系统使用，不落档）。 */
export let dayCount = 0;
/** 距上次睡眠的秒数（官方 timeSinceRest：连续 3 游戏日 = 3600s 未睡 → 幻翼开始生成）。
 *  只在睡觉时清零，随存档 `rest` 字段持久化。 */
export let restT = 0;
export let creative = false, flying = false;       // 创造模式 / 飞行
/** 极速飞行开关（会话态，不落档）：仅创造且已飞行时可由 X / 触屏按钮开启；
 *  退出创造 / 退出飞行 / 暂停 / 死亡 / 读档一律复位（见 player.ts 自愈守卫与各入口）。 */
export let fastFlight = false;
export let lastSpaceTap = 0, stepAcc = 0, swimAcc = 0, lastCreativeBreak = 0, digStage = 0, hinted = false;
export let bobAmp = 0; // 行走镜头摆动
export let fpFallback = false;       // 第三人称相机入石时本帧回退第一人称
export let curBright = 1;           // 当前世界亮度（粒子等使用）
// 用户设置（localStorage 持久化，设置界面可实时调整）
// res: 0 = 原生分辨率（跟随 devicePixelRatio，推荐）；>0 = 固定超采样倍率
// rm: 减弱动效（无障碍）；tsens: 触屏视角灵敏度倍率
export interface UserSettings {
  res: number; sens: number; tsens: number; fov: number; bob: number; vol: number;
  lang: 'zh' | 'en'; rd: number; smaa: boolean; rm: boolean;
  /** 0=经典，1=均衡写实，2=电影写实（SSR 近似反射 + GTAO 接触阴影）。 */
  visuals: 0 | 1 | 2;
}
/* FOV 默认 80°（垂直）：2560×1440（16:9）下水平视场约 113.5°，落在人眼双眼重叠视野
 * （约 114–120°）的下沿——比旧的 75°（水平 107.4°）明显更宽，又不像 84°（116.6°）那样把
 * 视锥外扩到几何量 +20%、105 m/s 长途飞行掉到 61 fps。80° 是本机（Iris Xe / 2K）实测
 * 既能「看得更远更宽」又保住帧率的折中点：line 压测 82.64 fps（旧 75°/2.25×RD 为 77.35）。
 * URL `?fov=` 与设置滑杆仍可覆盖；用户主动调过的值优先。 */
const settingsDefaults: UserSettings = { res: 0, sens: 1, tsens: 1, fov: 80, bob: 1, vol: 0.55, lang: 'zh', rd: 48, smaa: true, rm: false, visuals: 1 };
export const settings: UserSettings = Object.assign(
  settingsDefaults,
  (() => {
    let stored: Partial<UserSettings> = {};
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem('mc_settings') || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) stored = parsed as Partial<UserSettings>;
    } catch (e) { stored = {}; }
    // 减弱动效：首次运行（从未保存过该偏好）时跟随系统 prefers-reduced-motion 自动开启
    if (stored.rm === undefined && typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) stored.rm = true;
    // 旧存档没有 visuals 字段时使用均衡写实；非法历史值回退到均衡档。
    if (stored.visuals !== 0 && stored.visuals !== 1 && stored.visuals !== 2) stored.visuals = 1;
    return stored;
  })()
);
export function effRes() {
  // URL 参数 pr：临时像素比覆盖（DRS 判决实验用；guarded，node/契约环境无 location）
  if (typeof location !== 'undefined') { const q = Number(new URLSearchParams(location.search).get('pr')); if (q > 0) return q; }
  return settings.res > 0 ? settings.res : (typeof devicePixelRatio !== 'undefined' ? devicePixelRatio || 1 : 1);
}
// 减弱动效（无障碍）：开启时禁用行走镜头摆动、降低降水粒子密度/更新率等屏幕动效
export function reducedMotion() { return settings.rm === true; }
/** 减弱动效同时作用到界面：<html> 加 .reduced-motion，全站 transition / animation 关闭
 *  （此前只作用于镜头摆动与粒子，UI 过渡完全不受控）。 */
export function applyMotionPreference(): void {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  if (!el) return;
  el.classList.toggle('reduced-motion', reducedMotion());
}
if (typeof document !== 'undefined') applyMotionPreference();
// 触屏视角灵敏度倍率（异常/缺省回退 1，保持原有手感）
export function touchSens() { return typeof settings.tsens === 'number' && settings.tsens > 0 ? settings.tsens : 1; }
// v4：撤销旧版强制 96 区块的浏览器默认值；48 区块配合地平线 LOD 能更快形成连续画面。
try {
  if (localStorage.getItem('mc_setver') !== '6') {
    if ((settings.rd | 0) >= 96) settings.rd = 48;
    if (settings.res === 1.5 || settings.res === 2) settings.res = 0;
    // 人眼视野升级：历史默认 75°、以及本轮曾试用的 84°（都是「没被人改过」的默认值）
    // → 统一落到实测折中的 80°；用户自定义过的其它值保留，不覆盖个人偏好。
    if (settings.fov === 75 || settings.fov === 84) settings.fov = 80;
    localStorage.setItem('mc_setver', '6');
    try { localStorage.setItem('mc_settings', JSON.stringify(settings)); } catch (e) { }
  }
} catch (e) { }
interface PixelRatioRenderer { setPixelRatio(value: number): void; setSize?(w: number, h: number): void; }
let _renderer: PixelRatioRenderer | null = null;
export function _registerRenderer(r: PixelRatioRenderer) { _renderer = r; }
/** 动态分辨率（DRS）内部倍率：1 = 窗口原始分辨率（见 src/drs.ts） */
export let renderScale = 1;
/** 最终像素比 = effRes() × DRS 倍率（上限与设置项 300% 一致） */
export function effectivePixelRatio() { return Math.min(3, effRes() * renderScale); }
/** DRS 应用点：同时刷新像素比与后台缓冲尺寸（窗口 CSS 尺寸不变，输出仍是原生分辨率） */
export function _setRenderScale(v: number) {
  const s = Math.min(1, Math.max(0.4, v));
  if (Math.abs(s - renderScale) < 0.005) return;
  renderScale = s;
  if (!_renderer) return;
  // setPixelRatio() 本身会按当前逻辑尺寸重算画布；再调用 setSize() 会重复触发 WebGPU resize。
  _renderer.setPixelRatio(effectivePixelRatio());
}
export let lang: 'zh' | 'en' = settings.lang === 'en' ? 'en' : 'zh';
/* —— 中英文本 —— */
const I18N = {
  zh: {
    play: '开始游戏', continueGame: '继续游戏', settings: '设 置', help: '帮 助', back: '返 回',
    menuSub: '— 程序化生成的平原世界，随你自由改造 —',
    menuHint: 'V 切换生存 / 创造 · Shift 向前加速 · 双击空格飞行 · X 极速飞行（飞行中）· F5 视角 · M 音效',
    settingsTitle: '设 置', helpTitle: '帮 助',
    setRes: '渲染分辨率', setSens: '视角灵敏度', setFov: '视野 (FOV)', setBob: '镜头摆动', setVol: '音效音量', setLang: '语言 Language', setRdL: '视距（渲染距离）', setSmaa: '清晰度增强 (SMAA)',
    setRm: '减弱动效', setTsens: '触屏视角灵敏度', setVisuals: '画面风格',
    visuals0: '经典（原帧率）', visuals1: '均衡写实（推荐）', visuals2: '电影写实（SSR 反射 + 接触阴影）',
    res0: '原生分辨率（推荐）', res1: '标准（100%，最快）', res15: '高清（150% 超采样）', res2: '超清（200% 超采样）', res3: '极致（300% 超采样，需强显卡）',
    rd8: '近（8 区块）', rd12: '中等（12 区块）', rd16: '远（16 区块）', rd24: '超远（24 区块）', rd32: '极远（32 区块）', rd48: '无尽（48 区块）', rd64: '天际（64 区块 = 1024 格）', rd96: '苍穹（96 区块 = 1536 格，推荐）', rd128: '无穷（128 区块 = 2048 格，需强机）',
    on: '开', off: '关',
    death: '你死了！', respawn: '重 生',
    invTitle: '创造模式物品库',
    invHint: '点击物品 → 放入当前选中的快捷栏格子（数字键 / 滚轮切换格子） · 按 E 关闭',
    catAll: '全部', catBuilding: '建筑', catNature: '自然', catDeco: '装饰',
    catTools: '工具', catCombat: '战斗', catFood: '食物', catMaterials: '材料', catEggs: '刷怪蛋',
    invSearch: '搜索物品…', invEmpty: '没有匹配的物品',
    causeFall: '摔落', causeDrown: '溺水', causeStarve: '饥饿', causeZombie: '被僵尸袭击', causeArrow: '被骷髅射中', causeLava: '熔岩灼烧', causeFireball: '被恶魂火球击中',
    causeVoid: '坠入虚空', causeFreeze: '冻僵', causeFire: '火焰灼烧',
    causeCactus: '被仙人掌刺伤', causeBerry: '被甜浆果丛刺伤', causeMagma: '被岩浆块烫伤', causeSuffocate: '窒息',
    causeFmt: '死因：{0}', chestLoot: '从宝箱中找到了战利品！', archaeologyFound: '刷出了 {0} ×{1}',
    btnNewWorld: '新世界', sleepBlocked: '附近有怪物，无法入睡', deathDropped: '物品已掉落在死亡地点', mobSaddled: '鞍已装上！右键猪即可骑乘', sleepDay: '现在还睡不着——只能在夜晚入睡', sleepOk: '一觉睡到天亮', respawnSet: '重生点已设置',
    chestTitle: '箱 子', largeChestTitle: '大 箱 子', enderChestTitle: '末 影 箱', chestHint: '点击取放物品 · Shift+点击 快速移动 · E / Esc 关闭',
    furnaceTitle: '熔 炉', furnaceHint: '上方投入矿物/食物 · 下方放入燃料 · E / Esc 关闭',
    barrelTitle: '木 桶',
    blastFurnaceTitle: '高 炉', blastFurnaceHint: '只熔矿石/生金属 · 速度 ×2 · 下方放入燃料 · E / Esc 关闭',
    stonecutterTitle: '切 石 机', stonecutterHint: '点击产物消耗 1 个母块',
    stonecutterNeedMaterial: '手持可切石材（石砖/砂岩/砖/石英/海晶石/深板岩等）右键打开',
    beaconTitle: '信 标',
    fletchingNoUi: '制箭台没有界面（原版同）',
    signHint: '编辑告示牌（Enter 保存 / Shift+Enter 换行 / Esc 取消）',
    enchantTitle: '附 魔 台', enchantHint: '点击物品格放入 / 取回 · 点击选项消耗经验等级 · E / Esc 关闭',
    enchantNeedLevels: '经验等级不足', enchantNotEnchantable: '该物品不能附魔',
    enchantNeedLapis: '青金石不足（需要 {0} 个）', enchantLapisCost: '青金石 ×{0}',
    enchShelf: '书架：{0} / 15', enchLevel: '等级：{0}', enchLapis: '青金石：{0}',
    enchEmptySlot: '把物品放进左侧格子', enchNotEnchantable: '不可附魔', enchCreativeLv: '创造',
    anvilTitle: '铁 砧', anvilHint: '放入两件同类物品合并 / 修复 · 消耗经验等级 · E / Esc 关闭',
    anvilNeedLevels: '经验等级不足（需要 {0} 级）', anvilTooExpensive: '过于昂贵！（超过 39 级）',
    anvilCombined: '已合并附魔', anvilRepaired: '已修复', anvilNeedSame: '需要两件同类物品',
    anvilRenamed: '已改名',
    grindstoneTitle: '砂 轮', grindstoneHint: '放入已附魔物品祛魔返还经验 · 两件同类可修理 · E / Esc 关闭',
    grindstoneDone: '祛魔完成，返还 {0} 点经验', grindstoneNoEnchant: '该物品没有可祛除的附魔',
    smithingTitle: '锻 造 台', smithingHint: '放入钻石装备 + 下界合金锭 → 升级 · E / Esc 关闭',
    smithSlotTemplate: '升级模板（本项目可留空）', smithSlotArmor: '装备（钻石工具/护甲）',
    smithSlotMaterial: '材料（下界合金锭）', smithSlotResult: '结果',
    crafterTitle: '合 成 器', crafterHint: '左键格子：取回 / 放入整堆 · 右键格子：取 1 个 · 点击下方快捷栏切换选中格 · 关闭后内容留在合成器 · E / Esc 关闭',
    uiClose: '关 闭',
    craftTableTitle: '工 作 台', craftTableHint: '按官方 3×3 形状摆放材料 · 点击结果格取出 · E / Esc 关闭',
    recipeBookL: '配方书', recipeBookHint: '点击配方自动摆料（可合成时）', craftClear: '清空',
    craftShapeNo: '摆放形状不匹配',
    diffL: '难度', diffPeaceful: '和平', diffEasy: '简单', diffNormal: '普通', diffHard: '困难',
    diffChanged: '难度已设为 {0}', diffPeacefulHint: '和平：不生成敌对生物，饥饿不再消耗',
    tradeTitle: '交 易', tradeHint: '点击交易完成买卖 · 需要材料或绿宝石 · E / Esc 关闭',
    tradeBuy: '购入', tradeSell: '收购', tradeNoItems: '材料不足', tradeNoEmeralds: '绿宝石不足',
    tradeDone: '交易完成', tradeVillager: '村民', tradeStock: '库存 {0}',
    tradeEnchLevel: '附魔 {0} 级', tradeNeedLevel: '需{0}级', tradeEmeraldCount: '绿宝石 {0}',
    tradeNextLevelXp: '升级还需 {0} XP', tradeVillagerNeedLevel: '需要村民达到{0}级',
    brewTitle: '酿 造 台', brewHint: '上格放材料 · 左格放烈焰粉燃料 · 下排 3 个瓶位 · E / Esc 关闭',
    brewFuel: '燃料剩余', brewIdle: '无有效配方',
    brewHintEn: 'Brewing: ingredient on top, blaze powder as fuel, 3 bottles below', cmdHint: '输入 / 命令（/help 查看）', cmdUnknown: '未知命令：{0}', cmdDone: '{0}',
    cmdHelp: '/time set <0-24000> · /give <物品> <数量> · /tp <x> <y> <z> · /gamemode <survival|creative> · /weather <clear|rain> · /xp <点数> · /kill · /heal · /seed · /summon <生物> [x z] · /effect <效果|clear> [秒] [等级] · /sethome · /home · /locate <village|igloo|outpost|wreck> [radius] · /difficulty <peaceful|easy|normal|hard> · /setblock <x> <y> <z> <方块> [replace|keep|destroy] · /fill <x1> <y1> <z1> <x2> <y2> <z2> <方块> [模式] · /clone <x1> <y1> <z1> <x2> <y2> <z2> <dx> <dy> <dz> [replace|masked]',
    cmdSummon: '可召唤：{0}', cmdEffect: '效果：{0}', cmdHome: '未设置家点（/sethome）', cmdLocate: '结构：village / igloo / outpost / wreck / dungeon / mineshaft / monument / stronghold / ruinedPortal / camp / oceanRuin / trailRuins / trialChamber / mansion [区域半径 1-64]', cmdLocateNone: '半径内未找到 {0}',
    craftTitle: '合 成', craftHint: '消耗背包材料点击合成 · 点击护甲槽脱下装备 · E / Esc 关闭', craftMake: '合成了 {0}', craftNo: '材料不足',
    craftMissing: '缺 {0}', craftMax: '可合成 ×{0}',
    armorTitle: '装 备', armorEquip: '已装备 {0}', armorUnequip: '已脱下 {0}', totemSaved: '不死图腾救了你一命',
    armorHelmet: '头', armorChestplate: '胸', armorLeggings: '腿', armorBoots: '脚',
    mobLove: '进入求爱状态', mobLoveWait: '正在求爱中…', mobNoBreed: '这个动物不吃这个',
    nameTagAsk: '给生物起名（Enter 确认 / Esc 取消）', mobNamed: '已命名：{0}', nameTagNeedTarget: '命名牌要对生物使用',
    mapTitle: '地 图', mapHint: 'Tab 关闭 · 白箭头 = 你 · 红点 = 出生点 · 彩色图标 = 遍布世界的村庄与奇观',
    goSpawn: '回到出生点', toastSpawn: '已回到出生点', toastBorder: '已抵达世界边界',
    bPlains: '平原', bSnow: '雪原', bSwamp: '沼泽', bJungle: '丛林', facingL: '朝向', biomeL: '群系', weatherL: '天气', weatherClear: '晴朗',
    bMeadow: '草甸', bTaiga: '针叶林', bSavanna: '热带草原', bBadlands: '恶地', bCherryGrove: '樱花树林', bBambooJungle: '竹林', bDesert: '沙漠', bNether: '下界', bEnd: '末地',
    hMove: 'W A S D', hMoveD: '移动', hLook: '鼠标', hLookD: '转动视角',
    hJump: '空格', hJumpD: '跳跃 / 上浮 / 飞行上升', hShore: '游泳贴岸', hShoreD: '自动跃出水面（可跳上岸）',
    hShift: 'Shift', hShiftD: '按住并向前移动时加速；创造飞行时 Shift+空格快速上升', hCtrl: 'Ctrl', hCtrlD: '创造飞行下降',
    hDblW: '双击 W', hDblWD: '疾跑（官方方式）', hQ: 'Q', hQD: '丢弃手中物品', hBow: '长按右键（持弓）', hBowD: '拉弓蓄力，松开放箭（蓄力越久越快越强）',
    hDbl: '双击空格', hDblD: '飞行开关（创造模式）',
    hMine: '按住鼠标左键', hMineD: '挖掘方块（创造模式即点即破）', hAtk: '左键（对准动物）', hAtkD: '攻击（动物会逃跑）',
    hPlace: '鼠标右键', hPlaceD: '放置方块 / 手持苹果时食用', hEat: '', hEatD: '',
    hE: 'E', hED: '物品库（创造模式）', hV: 'V', hVD: '切换 生存 / 创造 模式',
    hX: 'X', hXD: '创造飞行中切换极速飞行（5× 加速飞行速度）',
    hNum: '数字键 1–9 / 滚轮', hNumD: '切换快捷栏', hM: 'M', hMD: '音效开关',
    hF5: 'F5', hF5D: '循环三种视角', hMap: 'Tab / G', hMapD: '打开 / 关闭地图', hSurv: '生存模式', hSurvD: '血量 / 饥饿 / 氧气：摔落与溺水会受伤',
    helpTip: '光线系统：阳光洒向地表，深洞与矿道会变暗；放置荧石或蜡烛可以照亮黑暗。蜡烛火光会随风摇曳。',
    modeSurvival: '生存', modeCreative: '创造',
    toastCreative: '创造模式：按 E 打开物品库 · 双击空格飞行 · 即点即破', toastSurvival: '生存模式：限时挖掘，物品需采集',
    toastFlyOn: '飞行：开（Shift 向前加速 / 空格上升 / Shift+空格快速上升 / Ctrl 下降）', toastFlyOff: '飞行：关', toastFlyLand: '飞行：关（落地）',
    toastFastFlyOn: '极速飞行：开（5× 加速飞行速度）', toastFastFlyOff: '极速飞行：关',
    toastShiftSprint: '疾跑模式：按住 Shift 加速', toastShiftSlow: '减速模式：按住 Shift 潜行（防坠落）',
    toastInv: '生存模式没有物品库 —— 按 V 切换创造模式', toastSoundOn: '音效：开', toastSoundOff: '音效：关',
    toastHint: '提示：按 V 切换创造模式（物品库 / 飞行）',
    view0: '第一人称视角', view1: '第三人称视角（背后）', view2: '第三人称视角（正面）',
    wSunny: '天气转晴', wCloudy: '多云', wFog: '起雾了', wHeavyFog: '大雾弥漫', wOvercast: '天色阴沉', wRain: '下雨了', wThunder: '雷暴来袭', wSnow: '下雪了',
    dbgMode: '模式', dbgTime: '时间', dbgLook: '指向', dbgChunks: '区块', dbgMeshed: '已渲染', dbgCached: '已缓存',
    mSurv: '生存', mCreat: '创造', flyTag: '飞行', tOpen: '开',
    tMine: '攻击', tUse: '使用', tJump: '跳跃', tSneak: '潜行', tSprint: '疾跑', tFast: '⚡极速', tFastD: '极速飞行（5× 加速飞行速度）',
    tInventory: '背包', tPause: '暂停', tClose: '返回游戏',
    touchMenuHint: '左侧摇杆移动 · 右侧滑动视角 · 满推摇杆疾跑 · 双击跳跃飞行 · ⚡ 极速按钮超高速飞行',
    thMove: '左侧摇杆', thMoveD: '按方向移动；向前推到底自动疾跑',
    thLook: '滑动右侧画面', thLookD: '转动视角并用中央准星瞄准',
    thAction: '攻击 / 使用', thActionD: '按住攻击挖掘；使用可放置、开箱或拉弓',
    thJump: '跳跃 / 潜行', thJumpD: '飞行时分别上升 / 下降；双击跳跃切换飞行',
    thBar: '快捷栏 / 背包', thBarD: '点按格子切换物品，背包按钮打开物品界面',
    tRotateTitle: '请横屏使用', tRotateHint: '旋转手机或平板后即可开始游戏',
    beaconSub: '等级 {0} · 射程 {1} 格 · {2}', beaconPowers1: '可设 1 项增益', beaconPowers2: '可设 2 项增益',
    beaconPrimary: '主效果', beaconSecondary: '副效果', beaconEscHint: 'E / Esc 关闭', beaconPowerFail: '设置失败：槽位或效果无效',
    modeToggleAria: '切换生存 / 创造模式（当前{0}）', tModeAria: '切换生存 / 创造模式',
    backupNone: '没有可用的备份。', backupEmpty: '当前浏览器中还没有可备份的世界。', backupTooLarge: '备份文件过大，无法导入。',
    backupImported: '已导入 {0} 个世界。', backupInvalid: '该文件不是有效的 MCC 世界备份。',
  },
  en: {
    play: 'Play', continueGame: 'Resume', settings: 'Settings', help: 'Help', back: 'Back',
    menuSub: '— A procedurally generated plains world, yours to reshape —',
    menuHint: 'V survival/creative · Shift sprint · double-Space fly · X fast flight (while flying) · F5 view · M sound',
    settingsTitle: 'Settings', helpTitle: 'Help',
    setRes: 'Resolution', setSens: 'Sensitivity', setFov: 'FOV', setBob: 'View Bobbing', setVol: 'Volume', setLang: '语言 Language', setRdL: '视距 Render Distance', setSmaa: 'Clarity boost (SMAA)',
    setRm: 'Reduced Motion', setTsens: 'Touch Look Sensitivity', setVisuals: 'Visual Style',
    visuals0: 'Classic (original FPS)', visuals1: 'Balanced realism (recommended)', visuals2: 'Cinematic (SSR + contact shadows)',
    res0: 'Native resolution (recommended)', res1: 'Standard (100%, fastest)', res15: 'High (150% supersample)', res2: 'Ultra (200% supersample)', res3: 'Extreme (300%)',
    rd8: 'Near (8 chunks)', rd12: 'Medium (12 chunks)', rd16: 'Far (16 chunks)', rd24: 'Ultra (24 chunks)', rd32: 'Extreme (32 chunks)', rd48: 'Endless (48 chunks)', rd64: 'Horizon (64 chunks = 1024 blocks)', rd96: 'Skyline (96 chunks = 1536 blocks, recommended)', rd128: 'Boundless (128 chunks = 2048 blocks)',
    on: 'On', off: 'Off',
    death: 'You Died!', respawn: 'Respawn',
    invTitle: 'Creative Inventory',
    invHint: 'Click an item → goes to the selected hotbar slot (1-9 / scroll to switch) · E to close',
    catAll: 'All', catBuilding: 'Building', catNature: 'Nature', catDeco: 'Decoration',
    catTools: 'Tools', catCombat: 'Combat', catFood: 'Food', catMaterials: 'Materials', catEggs: 'Spawn Eggs',
    invSearch: 'Search items…', invEmpty: 'No matching items',
    causeFall: 'fall damage', causeDrown: 'drowning', causeStarve: 'starvation', causeZombie: 'slain by a zombie', causeArrow: 'shot by a skeleton', causeLava: 'burned by lava', causeFireball: 'hit by a ghast fireball',
    causeVoid: 'fell into the void', causeFreeze: 'froze to death', causeFire: 'burned by fire',
    causeCactus: 'pricked to death by a cactus', causeBerry: 'pricked by a sweet berry bush', causeMagma: 'burned by a magma block', causeSuffocate: 'suffocated',
    causeFmt: 'Cause: {0}', chestLoot: 'Found loot in the chest!', archaeologyFound: 'Brushed out {0} ×{1}',
    btnNewWorld: 'New World', sleepBlocked: 'You may not rest now; there are monsters nearby', deathDropped: 'Items dropped at death location', mobSaddled: 'Saddle equipped! Right-click the pig to ride', sleepDay: "Can't sleep now — only at night", sleepOk: 'Slept until morning', respawnSet: 'Respawn point set',
    chestTitle: 'Chest', largeChestTitle: 'Large Chest', enderChestTitle: 'Ender Chest', chestHint: 'Click to take/place · Shift+click quick move · E / Esc to close',
    furnaceTitle: 'Furnace', furnaceHint: 'Ores/food on top · fuel below · E / Esc to close',
    barrelTitle: 'Barrel',
    blastFurnaceTitle: 'Blast Furnace', blastFurnaceHint: 'Ores/raw metals only · ×2 speed · fuel below · E / Esc to close',
    stonecutterTitle: 'Stonecutter', stonecutterHint: 'Click an output to spend 1 input block',
    stonecutterNeedMaterial: 'Hold a cuttable stone block (stone bricks/sandstone/bricks/quartz/prismarine/deepslate…)',
    beaconTitle: 'Beacon',
    fletchingNoUi: 'The fletching table has no GUI (same as vanilla)',
    signHint: 'Edit sign (Enter save / Shift+Enter newline / Esc cancel)',
    enchantTitle: 'Enchanting Table', enchantHint: 'Click the slot to place/take · click an option to spend levels · E / Esc to close',
    enchantNeedLevels: 'Not enough experience levels', enchantNotEnchantable: 'This item cannot be enchanted',
    enchantNeedLapis: 'Not enough lapis lazuli (need {0})', enchantLapisCost: 'Lapis ×{0}',
    enchShelf: 'Shelves: {0} / 15', enchLevel: 'Level: {0}', enchLapis: 'Lapis: {0}',
    enchEmptySlot: 'Put an item in the left slot', enchNotEnchantable: 'Not enchantable', enchCreativeLv: 'Creative',
    anvilTitle: 'Anvil', anvilHint: 'Place two similar items to merge or repair · costs levels · E / Esc to close',
    anvilNeedLevels: 'Not enough levels (need {0})', anvilTooExpensive: 'Too Expensive! (over 39 levels)',
    anvilCombined: 'Enchants merged', anvilRepaired: 'Repaired', anvilNeedSame: 'Two similar items required',
    anvilRenamed: 'Renamed',
    grindstoneTitle: 'Grindstone', grindstoneHint: 'Disenchant to reclaim XP · two similar items to repair · E / Esc to close',
    grindstoneDone: 'Disenchanted, refunded {0} XP', grindstoneNoEnchant: 'Nothing to disenchant',
    smithingTitle: 'Smithing Table', smithingHint: 'Put diamond gear + netherite ingot to upgrade · E / Esc to close',
    smithSlotTemplate: 'Upgrade template (optional here)', smithSlotArmor: 'Gear (diamond tools/armor)',
    smithSlotMaterial: 'Material (netherite ingot)', smithSlotResult: 'Result',
    crafterTitle: 'Crafter', crafterHint: 'Left click a cell to take or place a stack · right click to take one · tap the hotbar below to switch slot · contents stay in the crafter · E / Esc to close',
    uiClose: 'Close',
    craftTableTitle: 'Crafting Table', craftTableHint: 'Arrange materials in the official 3×3 shape · click the result · E / Esc to close',
    recipeBookL: 'Recipe Book', recipeBookHint: 'Click a recipe to auto-fill (when craftable)', craftClear: 'Clear',
    craftShapeNo: 'Pattern does not match',
    diffL: 'Difficulty', diffPeaceful: 'Peaceful', diffEasy: 'Easy', diffNormal: 'Normal', diffHard: 'Hard',
    diffChanged: 'Difficulty set to {0}', diffPeacefulHint: 'Peaceful: no hostile mobs, hunger never drains',
    tradeTitle: 'Trading', tradeHint: 'Click a trade to complete it · needs items or emeralds · E / Esc to close',
    tradeBuy: 'Buy', tradeSell: 'Sell', tradeNoItems: 'Not enough items', tradeNoEmeralds: 'Not enough emeralds',
    tradeDone: 'Trade complete', tradeVillager: 'Villager', tradeStock: 'Stock {0}',
    tradeEnchLevel: 'Enchantment {0}', tradeNeedLevel: 'Requires {0}', tradeEmeraldCount: 'Emeralds {0}',
    tradeNextLevelXp: '{0} XP to next level', tradeVillagerNeedLevel: 'Villager must reach {0}',
    brewTitle: 'Brewing Stand', brewHint: 'Ingredient above · blaze powder fuel · 3 bottle slots · E / Esc to close',
    brewFuel: 'Fuel left', brewIdle: 'No valid recipe',
    brewHintEn: 'Brewing: ingredient on top, blaze powder as fuel, 3 bottles below', cmdHint: 'Type / for commands (/help)', cmdUnknown: 'Unknown command: {0}', cmdDone: '{0}',
    cmdHelp: '/time set <0-24000> · /give <item> <n> · /tp <x> <y> <z> · /gamemode <survival|creative> · /weather <clear|rain> · /xp <points> · /kill · /heal · /seed · /summon <mob> [x z] · /effect <effect|clear> [sec] [amp] · /sethome · /home · /locate <village|igloo|outpost|wreck> [radius] · /difficulty <peaceful|easy|normal|hard> · /setblock <x> <y> <z> <block> [replace|keep|destroy] · /fill <x1> <y1> <z1> <x2> <y2> <z2> <block> [mode] · /clone <x1> <y1> <z1> <x2> <y2> <z2> <dx> <dy> <dz> [replace|masked]',
    cmdSummon: 'Summonable: {0}', cmdEffect: 'Effects: {0}', cmdHome: 'No home set (/sethome)', cmdLocate: 'Structures: village / igloo / outpost / wreck / dungeon / mineshaft / monument / stronghold / ruinedPortal / camp / oceanRuin / trailRuins / trialChamber / mansion [region radius 1-64]', cmdLocateNone: 'No {0} within radius',
    craftTitle: 'Crafting', craftHint: 'Click a recipe to craft from your items · click an armor slot to take it off · E / Esc to close', craftMake: 'Crafted {0}', craftNo: 'Missing materials',
    craftMissing: 'Need {0}', craftMax: 'Can craft ×{0}',
    armorTitle: 'Armor', armorEquip: 'Equipped {0}', armorUnequip: 'Removed {0}', totemSaved: 'The Totem of Undying saved you',
    armorHelmet: 'Head', armorChestplate: 'Body', armorLeggings: 'Legs', armorBoots: 'Feet',
    mobLove: 'In love', mobLoveWait: 'Already in love…', mobNoBreed: "This animal won't eat that",
    nameTagAsk: 'Name this mob (Enter to confirm / Esc to cancel)', mobNamed: 'Named: {0}', nameTagNeedTarget: 'Use the name tag on a mob',
    mapTitle: 'Map', mapHint: 'Tab close · white arrow = you · red dot = spawn · colored marks = villages & wonders everywhere',
    goSpawn: 'Return to Spawn', toastSpawn: 'Teleported to spawn point', toastBorder: 'World border reached',
    bPlains: 'Plains', bSnow: 'Snowfield', bSwamp: 'Swamp', bJungle: 'Jungle', facingL: 'Facing', biomeL: 'Biome', weatherL: 'Weather', weatherClear: 'Clear',
    bMeadow: 'Meadow', bTaiga: 'Taiga', bSavanna: 'Savanna', bBadlands: 'Badlands', bCherryGrove: 'Cherry Grove', bBambooJungle: 'Bamboo Jungle', bDesert: 'Desert', bNether: 'Nether', bEnd: 'The End',
    hMove: 'W A S D', hMoveD: 'Move', hLook: 'Mouse', hLookD: 'Look around',
    hJump: 'Space', hJumpD: 'Jump / swim up / fly up', hShore: 'Swim to shore', hShoreD: 'Auto vault onto land',
    hShift: 'Shift', hShiftD: 'Hold while moving forward to sprint; Shift+Space boosts creative ascent', hCtrl: 'Ctrl', hCtrlD: 'Descend in creative flight',
    hDblW: 'Double-tap W', hDblWD: 'Sprint (official way)', hQ: 'Q', hQD: 'Drop held item',
    hDbl: 'Double-Space', hDblD: 'Toggle fly (creative)',
    hMine: 'Hold Left Click', hMineD: 'Mine block (instant in creative)', hAtk: 'Left click (on animal)', hAtkD: 'Attack (animals flee)',
    hPlace: 'Right Click', hPlaceD: 'Place block / eat apple when held', hEat: '', hEatD: '',
    hE: 'E', hED: 'Item library (creative)', hV: 'V', hVD: 'Toggle survival / creative',
    hX: 'X', hXD: 'Toggle fast flight in creative flight (5× boosted flight speed)',
    hNum: '1–9 / Scroll', hNumD: 'Hotbar slot', hM: 'M', hMD: 'Toggle sound',
    hF5: 'F5', hF5D: 'Cycle three view modes', hMap: 'Tab / G', hMapD: 'Toggle the map', hSurv: 'Survival', hSurvD: 'Health / hunger / air: falls & drowning hurt',
    helpTip: 'Lighting: sunlight floods the surface; caves and tunnels get dark. Glowstone and candles light up the dark. Candle flames flicker in the wind.',
    modeSurvival: 'Survival', modeCreative: 'Creative',
    toastCreative: 'Creative: E for inventory · double-Space to fly · instant mining', toastSurvival: 'Survival: timed mining, collect your blocks',
    toastFlyOn: 'Flying: ON (Shift sprint / Space up / Shift+Space boost / Ctrl down)', toastFlyOff: 'Flying: OFF', toastFlyLand: 'Flying: OFF (landed)',
    toastFastFlyOn: 'Fast flight: ON (5× boosted flight speed)', toastFastFlyOff: 'Fast flight: OFF',
    toastShiftSprint: 'Sprint mode: hold Shift to speed up', toastShiftSlow: 'Slow mode: hold Shift to sneak (edge-safe)',
    toastInv: 'No inventory in survival — press V for creative', toastSoundOn: 'Sound: ON', toastSoundOff: 'Sound: OFF',
    toastHint: 'Tip: press V to toggle creative mode (inventory / flying)',
    view0: 'First person', view1: 'Third person (behind)', view2: 'Third person (front)',
    wSunny: 'Clearing up', wCloudy: 'Cloudy', wFog: 'Fog rolling in', wHeavyFog: 'Dense fog', wOvercast: 'Overcast', wRain: 'Raining', wThunder: 'Thunderstorm', wSnow: 'Snowing',
    dbgMode: 'Mode', dbgTime: 'Time', dbgLook: 'Looking at', dbgChunks: 'Chunks', dbgMeshed: 'meshed', dbgCached: 'cached',
    mSurv: 'Survival', mCreat: 'Creative', flyTag: 'flying', tOpen: 'Open',
    tMine: 'Attack', tUse: 'Use', tJump: 'Jump', tSneak: 'Sneak', tSprint: 'Sprint', tFast: '⚡Fast', tFastD: 'Fast flight (5× boosted flight speed)',
    tInventory: 'Inventory', tPause: 'Pause', tClose: 'Back to game',
    touchMenuHint: 'Left joystick to move · swipe right side to look · full push to sprint · double-jump to fly · ⚡ Fast button for super-speed flight',
    thMove: 'Left joystick', thMoveD: 'Move in any direction; push fully forward to sprint',
    thLook: 'Swipe the right side', thLookD: 'Look around and aim with the center crosshair',
    thAction: 'Attack / Use', thActionD: 'Hold Attack to mine; Use places, opens, or draws a bow',
    thJump: 'Jump / Sneak', thJumpD: 'Move up/down while flying; double-tap Jump to toggle flight',
    thBar: 'Hotbar / Inventory', thBarD: 'Tap a slot to select it; use Inventory for items',
    tRotateTitle: 'Landscape required', tRotateHint: 'Rotate your phone or tablet to start playing',
    beaconSub: 'Level {0} · range {1} blocks · {2}', beaconPowers1: '1 effect slot', beaconPowers2: '2 effect slots',
    beaconPrimary: 'Primary effect', beaconSecondary: 'Secondary effect', beaconEscHint: 'E / Esc to close', beaconPowerFail: 'Failed to set power: invalid slot or effect',
    modeToggleAria: 'Toggle survival / creative mode (current: {0})', tModeAria: 'Toggle survival / creative mode',
    backupNone: 'No usable backup was found.', backupEmpty: 'No saved world was found in this browser.', backupTooLarge: 'The backup file is too large.',
    backupImported: 'Imported {0} world(s).', backupInvalid: 'This is not a valid MCC world backup.',
  }
};
type I18nKey = keyof typeof I18N.zh | keyof typeof I18N.en;
export function T(k: string): string {
  const key = k as I18nKey;
  const current = I18N[lang] as Partial<Record<I18nKey, string>>;
  const fallback = I18N.zh as Partial<Record<I18nKey, string>>;
  return current[key] || fallback[key] || k;
}
/** 视野基准角（垂直，度）：URL `?fov=N` 可覆盖（诊断 / A/B 对照用），否则用设置值。 */
const requestedFov = Number.parseFloat(params.get('fov') || '');
export let fovBase = Number.isFinite(requestedFov) && requestedFov >= 60 && requestedFov <= 110
  ? requestedFov : settings.fov;
export let camMode = 0;                    // 0 第一人称 / 1 第三人称
export let dead = false, hurtT = 0;        // 死亡 / 受伤闪红
export let fallDist = 0, regenT = 0, starveT = 0, drownT = 0, attackT = 0, attackCd = 0, walkPhase = 0;
/** 盾牌格挡中（D63：官方 Shield——按住右键举起盾牌；interaction 每帧刷新，survival/player 读取）。 */
export let shieldBlocking = false;
/** 举盾已持续秒数（官方 0.25s 起手延迟：这段时间内仍会受伤）。interaction 每帧刷新。 */
export let shieldBlockT = 0;
/** 第5波官方 Shield 禁用剩余秒数（/w/Shield：被持斧攻击者近战命中 → 盾禁用 5s，100% 触发；
 *  禁用期举盾无效——interaction 读它跳过 wantBlock，survival 格挡分支自然不生效）。 */
export let shieldDisabledT = 0;
/** 玩家本帧疾跑中（第5波官方暴击条件之一：疾跑攻击优先击退不暴击——player 每帧写入，
 *  interaction 暴击判定读取）。 */
export let playerSprinting = false;
export let AC: AudioContext | null = null;
export let sndMaster: GainNode | null = null;
export let sndLPF: BiquadFilterNode | null = null;
export let muted = false;
export let _noiseBuf: AudioBuffer | null = null; // 音频状态（提前声明避免 TDZ）
export function saveSettings() { try { localStorage.setItem('mc_settings', JSON.stringify(settings)); } catch (e) { } }
export function applySettings() {
  applyMotionPreference();
  if (!_renderer) return;
  _renderer.setPixelRatio(effectivePixelRatio()); // 与设置中的 300% 上限一致；DRS 倍率在同一链路内生效
  if (sndMaster && !muted) sndMaster.gain.value = settings.vol;
  const testRd = Number.parseInt(params.get('trd') || '', 10);
  // URL ?rd= 最优先；否则用「保存设置」与像素定标推荐值的较小者——2K 上把视距压到稳定点，
  // 1080p 及更小窗口仍按 48 跑满视距。想手动看更远可用 ?rd=NN 覆盖。
  const wantRd = AUTOTEST ? (Number.isFinite(testRd) ? testRd : 6) : (Number.isFinite(requestedRd) ? requestedRd : Math.min(settings.rd, rdByPixels()));
  if (wantRd !== RD) { RD = Math.min(128, Math.max(6, wantRd | 0)); UNLOAD = RD + 4; lastPC = null; pending = null; }
  if (window.__syncCamFar) window.__syncCamFar(); // 远裁剪面随视距扩展（render.js 定义）
}

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setAC(v: AudioContext | null) { AC = v; }
export function _set_noiseBuf(v: AudioBuffer | null) { _noiseBuf = v; }
export function _setAttackCd(v: number) { attackCd = v; }
export function _setShieldBlocking(v: boolean) { shieldBlocking = v; }
export function _setShieldBlockT(v: number) { shieldBlockT = v; }
export function _setShieldDisabledT(v: number) { shieldDisabledT = v; }
export function _setPlayerSprinting(v: boolean) { playerSprinting = v; }
export function _setAttackT(v: number) { attackT = v; }
export function _setBobAmp(v: number) { bobAmp = v; }
export function _setCamMode(v: number) { camMode = v; }
export function _setCreative(v: boolean) {
  creative = v;
  // R92：任何路径（V 键 / 按钮 / /gamemode / 读档 / demo）改模式都同步 HUD 与触屏按钮。
  const sync = (globalThis as Record<string, unknown>).__syncModeButton as (() => void) | undefined;
  if (sync) sync();
}
export function _setCurBright(v: number) { curBright = v; }
export function _setDayTime(v: number) { dayTime = v; }
export function _setDayCount(v: number) { dayCount = v; }
export function _setRestT(v: number) { restT = Math.max(0, v); }
export function _setDead(v: boolean) { dead = v; }
export function _setDrownT(v: number) { drownT = v; }
export function _setFallDist(v: number) { fallDist = v; }
export function _setFlying(v: boolean) { flying = v; if (!v) _setFastFlight(false); }
export function _setFastFlight(v: boolean) { fastFlight = v; }
export function _setFovBase(v: number) { fovBase = v; }
export function _setFpFallback(v: boolean) { fpFallback = v; }
export function _setHinted(v: boolean) { hinted = v; }
export function _setHurtT(v: number) { hurtT = v; }
export function _setLang(v: string) { lang = v === 'en' ? 'en' : 'zh'; }
export function _setLastCreativeBreak(v: number) { lastCreativeBreak = v; }
export function _setLastPC(v: string | null) { lastPC = v; }
export function _setLastSpaceTap(v: number) { lastSpaceTap = v; }
export function _setMuted(v: boolean) { muted = v; }
export function _setPending(v: PendingChunk | null) { pending = v; }
export function _setPendingIdx(v: number) { pendingIdx = v; }
export function _setRegenT(v: number) { regenT = v; }
export function _setSndLPF(v: BiquadFilterNode | null) { sndLPF = v; }
export function _setSndMaster(v: GainNode | null) { sndMaster = v; }
export function _setStarveT(v: number) { starveT = v; }
export function _setStepAcc(v: number) { stepAcc = v; }
export function _setSwimAcc(v: number) { swimAcc = v; }
export function _setWalkPhase(v: number) { walkPhase = v; }
