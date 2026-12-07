/* 附魔条目上限 —— 单一来源（零依赖叶子模块）。
 *
 * 附魔采用扁平编码 [id, level, id, level, ...]，所以「数组长度」= 附魔条数 x 2。
 * 原上限 8 个数（4 条附魔）来自最早的 4 种附魔时代；注册表演进到 42 条之后，
 * 单件物品可同时携带 8 条以上附魔（官方 Anvil 语义），
 * 于是「写得出、读不回」：validateSaveData 的 validEnch 判长度超限 -> 整份存档被判损坏。
 *
 * 现在上限提到 24 个数（12 条附魔）：
 *   - 写入侧 serializeSlot 按同一上限截断 -> 写出的存档一定能被自己读回；
 *   - 校验侧 validEnch 用同一上限 -> 读旧档（<=8 个数）照常通过；
 *   - 变更侧 setEnchant 到上限后拒绝新增 -> 运行期状态不再产生超限物品。
 *
 * 放在独立叶子模块的原因：savedata.ts 在 node 契约里会被整文件替换成桩，
 * enchants.ts 是零 DOM 纯函数契约直接加载的模块；两者都要引用同一个常量，
 * 又都不能互相 import（savedata 必须零依赖 / enchants 不能拉 savedata 的浏览器依赖）。
 */
/** 扁平附魔数组的长度上限（个）。 */
export const MAX_ENCH_ENTRIES = 24;
/** 单件物品可携带的附魔条数上限。 */
export const MAX_ENCHANTS_PER_ITEM = MAX_ENCH_ENTRIES / 2;
