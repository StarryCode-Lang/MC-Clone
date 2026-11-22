/* 我的世界 — 网页版
 * 进度树（Advancement，第18波；官方 /w/Advancement 的简化树状展示层）：
 *  - 权威解锁集仍是 achievements.ts 的 ACHIEVEMENTS/unlocked（事件驱动、幂等）；
 *  - 本模块只提供「树状展示」：6 个标签页（剧情 / 下界 / 末地 / 冒险 / 农牧 / 采矿）、
 *    每页一条父→子链（官方 JSON 的 parent 链在本项目的静态等价物）；
 *  - 可见性沿用官方「已解锁条目向前看两步」：根、已解锁、父/祖父已解锁的节点可见；
 *    未解锁且前置未完成的节点显示为 ???（成就本身仍可被任意事件提前解锁——官方
 *    "advancements are independent of each other" 的语义，见 /w/Advancement）。
 * 无 DOM/Three 依赖，node 契约可直跑。
 */
import { ACHIEVEMENTS, unlocked, type AchvDef } from './achievements';

export type AdvancementTab = 'story' | 'nether' | 'end' | 'adventure' | 'husbandry' | 'mining';
export type AdvancementFrame = 'task' | 'goal' | 'challenge';

export const ADVANCEMENT_TABS: ReadonlyArray<{ id: AdvancementTab; zh: string; en: string }> = [
  { id: 'story', zh: 'Minecraft', en: 'Minecraft' },
  { id: 'nether', zh: '下界', en: 'Nether' },
  { id: 'end', zh: '末地', en: 'The End' },
  { id: 'adventure', zh: '冒险', en: 'Adventure' },
  { id: 'husbandry', zh: '农牧', en: 'Husbandry' },
  { id: 'mining', zh: '采矿', en: 'Mining' },
];

/* 每个标签页的父→子链（顺序即树深度；第一项为根）。 */
const TAB_CHAINS: Readonly<Record<AdvancementTab, readonly string[]>> = {
  story: [
    'takingInventory', 'gettingWood', 'benchmarking', 'timeToMine', 'stoneAge', 'gettingAnUpgrade',
    'hotTopic', 'acquireHardware', 'ironBelly', 'diamonds', 'suitUp', 'coverMeWithDiamonds',
    'enchanter', 'librarian', 'bakeBread', 'theLie', 'moarTools', 'delicious', 'balancedDiet',
    'milkDrinker', 'disenchanted',
  ],
  mining: ['weNeedToGoDeeper', 'iceBucketChallenge', 'glowAndBehold'],
  nether: ['netherVisitor', 'alloyAge', 'beaconator', 'beaconMaster'],
  end: ['endWalker', 'freeTheEnd', 'overpowered', 'theBeginning'],
  adventure: [
    'monsterHunter', 'tntIgnited', 'phantomBane', 'sniperDuel', 'overkill', 'tippedBolt', 'takeAim',
    'shieldBlock', 'raidWinner', 'channelingBolt', 'returnToSender', 'pathfinder', 'dungeonFound',
    'ironDoorOpened', 'pigRider', 'boatRider', 'onARail', 'sweetDreams', 'sneak100',
    'fisherman', 'fishyBusiness', 'brewer', 'potionDrinker',
    'wonderAncient', 'wonderClassical', 'wonderMedieval', 'wonderIndustrial', 'wonderFuture',
  ],
  husbandry: [
    'cowTipper', 'breeder', 'tameWolf', 'cutestPredator', 'ironGolem', 'beeFriend',
    'aSeedyPlace', 'shearBrilliance', 'stickySituation',
  ],
};

/** 目标 / 挑战档（官方 goal / challenge；其余为 task）。 */
const FRAME_OVERRIDE: Readonly<Record<string, AdvancementFrame>> = {
  diamonds: 'goal',
  freeTheEnd: 'goal',
  theBeginning: 'challenge',
  overpowered: 'challenge',
  beaconator: 'goal',
  beaconMaster: 'goal',
  raidWinner: 'goal',
  wonderAncient: 'goal', wonderClassical: 'goal', wonderMedieval: 'goal',
  wonderIndustrial: 'goal', wonderFuture: 'goal',
};

export interface AdvancementNode {
  id: string;
  tab: AdvancementTab;
  parent: string | null;
  /** 树深度（根 = 0）。 */
  depth: number;
  /** 同页顺序（0 起）。 */
  order: number;
  frame: AdvancementFrame;
  zh: string;
  en: string;
}

const DEF_BY_ID: ReadonlyMap<string, AchvDef> = new Map(ACHIEVEMENTS.map(a => [a.id, a] as const));

/** 构建进度树。未在上述链中登记的成就自动落到 story 页末尾（不会从界面消失）。 */
export function advancementTree(): AdvancementNode[] {
  const nodes: AdvancementNode[] = [];
  const placed = new Set<string>();
  for (const tab of ADVANCEMENT_TABS) {
    const chain = TAB_CHAINS[tab.id];
    for (let i = 0; i < chain.length; i++) {
      const id = chain[i];
      const def = DEF_BY_ID.get(id);
      if (!def) continue; // 链中引用了不存在的成就（防御；契约会拦截 manifest 漂移）
      placed.add(id);
      nodes.push({
        id, tab: tab.id, parent: i > 0 ? chain[i - 1] : null, depth: i, order: i,
        frame: FRAME_OVERRIDE[id] ?? 'task', zh: def.zh, en: def.en,
      });
    }
  }
  // 兜底：未登记成就按主题追加到对应页末尾（biome* → 冒险页；其余 → Minecraft 页），
  // 父节点 = 该页当前最后一个节点，depth 严格 +1（契约校验）。新成就不会从树中消失。
  const lastOfTab = new Map<AdvancementTab, AdvancementNode>();
  for (const n of nodes) lastOfTab.set(n.tab, n);
  for (const a of ACHIEVEMENTS) {
    if (placed.has(a.id)) continue;
    const tab: AdvancementTab = a.id.startsWith('biome') ? 'adventure' : 'story';
    const parent = lastOfTab.get(tab) ?? null;
    const node: AdvancementNode = {
      id: a.id, tab, parent: parent?.id ?? null, depth: (parent?.depth ?? -1) + 1,
      order: (parent?.order ?? -1) + 1, frame: FRAME_OVERRIDE[a.id] ?? 'task', zh: a.zh, en: a.en,
    };
    nodes.push(node);
    lastOfTab.set(tab, node);
  }
  return nodes;
}

const TREE = advancementTree();
const NODE_BY_ID: ReadonlyMap<string, AdvancementNode> = new Map(TREE.map(n => [n.id, n] as const));
export function advancementNode(id: string): AdvancementNode | undefined { return NODE_BY_ID.get(id); }
/** 全部节点（构造一次，稳定引用）。 */
export function allAdvancements(): readonly AdvancementNode[] { return TREE; }

/** 官方「向前看两步」可见性：根 / 已解锁 / 父已解锁 / 祖父已解锁。 */
export function advancementVisible(id: string, done: ReadonlySet<string> = unlocked): boolean {
  const node = NODE_BY_ID.get(id);
  if (!node) return false;
  if (node.parent === null || done.has(id) || done.has(node.parent)) return true;
  const parent = NODE_BY_ID.get(node.parent);
  return !!parent?.parent && done.has(parent.parent);
}
/** 某页进度（已解锁 / 总数）。 */
export function tabProgress(tab: AdvancementTab, done: ReadonlySet<string> = unlocked): { done: number; total: number } {
  let total = 0, got = 0;
  for (const n of TREE) {
    if (n.tab !== tab) continue;
    total++;
    if (done.has(n.id)) got++;
  }
  return { done: got, total };
}
/** 总进度（成就总量 / 已解锁）。 */
export function advancementProgress(done: ReadonlySet<string> = unlocked): { done: number; total: number } {
  let got = 0;
  for (const n of TREE) if (done.has(n.id)) got++;
  return { done: got, total: TREE.length };
}