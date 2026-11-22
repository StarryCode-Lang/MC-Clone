/* 我的世界 — 网页版
 * 工作格 / 结果格的 48×48 物品堆绘制（铁砧 / 砂轮 / 锻造台 / 合成台共用）。
 *
 * 此前四份逐字重复（docs/remaining-issues.md 2.3）：清屏 → 关闭平滑 → 图标（按 tint 染色）
 * → 耐久条（仅受损时）→ 右上角数量（仅 count > 1，带黑描边白字）。像素输出必须与
 * 重构前完全一致：字体 `bold 13px Consolas,monospace`、右下对齐 (44,14)、描边宽 3px
 * `rgba(0,0,0,0.85)`、耐久条沿用 inventory.drawDurability（4,42,40×4 底 + 内条）。
 *
 * 依赖注入原因：iconFor 在 creative.ts、drawDurability 在 inventory.ts，两者都会把
 * three/atlas 等浏览器重依赖带进 node 契约打包（桩只按引用方路径替换，见
 * test/contracts/smithing.ts 的 uiStubs）。故本模块只 import 纯数据的 blocks（durabilityFor），
 * 画笔由各界面在模块加载时 bindStackPainters 注入——四个调用方注入的都是同一对实现，
 * 渲染结果因此与重构前逐像素相同。
 *
 * 注意：chest.drawStack 签名不同（独立 count 元素、无耐久条、无格内计数文本，
 * 且被 furnace.ts 复用），不属于本重复集合，保持原样。
 */
import { durabilityFor } from './blocks';
import type { ItemStack } from './types';

export interface StackPainters {
  /** 物品图标（creative.iconFor；tint = R86 染色皮革）。 */
  icon(type: number, tint?: number): CanvasImageSource | null;
  /** 耐久条（inventory.drawDurability）。 */
  durability(g: CanvasRenderingContext2D, ratio: number): void;
}

let painters: StackPainters | null = null;

/** 注册绘制依赖（各界面模块加载时调用一次；后注册覆盖先注册，实现相同故无影响）。 */
export function bindStackPainters(p: StackPainters): void { painters = p; }

/** 画一格物品堆：null = 只清屏。 */
export function drawItemStack(cv: HTMLCanvasElement, s: ItemStack | null): void {
  const g = cv.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 48, 48);
  if (!s) return;
  g.imageSmoothingEnabled = false;
  const icon = painters ? painters.icon(s.type, s.tint) : null;
  if (icon) g.drawImage(icon, 0, 0);
  const maxDur = durabilityFor(s.type);
  if (painters && s.dur !== undefined && maxDur > 0 && s.dur < maxDur) painters.durability(g, s.dur / maxDur);
  if (s.count > 1) { // 材料堆在格内显示件数（工作格没有独立计数元素）
    g.font = 'bold 13px Consolas,monospace';
    g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.strokeText(String(s.count), 44, 14);
    g.fillStyle = '#fff';
    g.fillText(String(s.count), 44, 14);
  }
}
