/* 方块被「非玩家路径」摧毁时的侧表清理钩子注册表 —— 零依赖叶子模块。
 *
 * 背景（缺陷 2.3）：玩家主动破坏方块走 interaction.breakBlock，那条路径会逐一
 * 清理箱子 / 熔炉 / 酿造台 / 发射器 / 漏斗 / 合成器 / 观察者 / 展示框 / 讲台的
 * 侧表。但爆炸（苦力怕 / TNT）直接 setBlock(AIR)，绕过了那条路径 →
 *   - 侧表条目只增不减，随存档序列化（存档单调膨胀）；
 *   - 容器内容物随方块一起消失（既没掉落也没清记录）。
 *
 * 做法：每个容器模块在自身文件里注册一个「方块被摧毁」钩子（只处理自己的方块类型），
 * 由 explosion.ts 在 setBlock(AIR) 之前统一触发。
 *
 * 为什么用注册表而不是让 explosion.ts 直接 import 各容器模块：
 * explosion.ts ← entities.ts ← 全局，是导入图的深处；直接 import 箱子/熔炉等模块
 * 会把 DOM/渲染依赖拉进这条链，并新增多处循环导入风险。
 * 本模块零依赖，谁都能安全引用 —— 与项目里 __mcSignRemoved / __mcStairFacingDrop
 * 等既有全局钩子同一思路。
 */

/** 方块被摧毁钩子：坐标 + 被摧毁方块的 ID。 */
export type BlockDestroyHook = (x: number, y: number, z: number, blockId: number) => void;

const hooks: BlockDestroyHook[] = [];

/** 注册一个方块销毁钩子（模块加载时调用一次）。 */
export function registerBlockDestroyHook(hook: BlockDestroyHook): void {
  if (!hooks.includes(hook)) hooks.push(hook);
}

/** 触发全部钩子（爆炸摧毁方块时调用；单个钩子内部只处理自己关心的方块类型）。 */
export function runBlockDestroyHooks(x: number, y: number, z: number, blockId: number): void {
  for (const hook of hooks) {
    try { hook(x, y, z, blockId); } catch { /* 单个容器清理失败不影响其余 */ }
  }
}
