/* three r185 RenderObject 生命周期补丁（本项目专用）。
 *
 * ── 为什么要打这个补丁 ────────────────────────────────────────────────
 * 离线审计（基线 d8824ba）的 20 分钟传送长测是唯一失败项：GC 后 JS 堆从第 10 分钟
 * 1.75GB 涨到第 20 分钟 2.36GB，无平台期。独立堆快照差分（A≈2 分钟 / B≈10 分钟）显示
 * JSArrayBufferData +767.3MB（+6258 个）、WebGLBuffer +59439、WebGLVertexArrayObject +9462、
 * RenderObject +1263、BufferGeometry +741、BufferAttribute +2534，而 Mesh 只 +150。
 * 保留路径分析确认：767.3MB 里有 753.9MB（98.3%）经由 RenderObject 的
 * attributes / vertexBuffers / geometry 保留。
 *
 * three@0.185.1 的两处不对称是根因：
 *
 * 1) RenderObject.setGeometry()（src/renderers/common/RenderObject.js:499-505）只替换
 *    this.geometry，不把 'dispose' 监听器从旧几何迁到新几何——监听器仅在构造函数里
 *    注册一次（L347）。于是任何 Mesh 第一次换几何之后，其 RenderObject 永久失去释放钩子，
 *    新几何的 BufferAttribute 会一直钉在 renderObject.attributes 上。
 *    本项目在 mesh_pool / mesher / chunk_group / far_lod 四处都做「换几何 + 旧几何 dispose」，
 *    全部踩中这个缺陷。
 *
 * 2) RenderObject.onGeometryDispose（L337-344）只清 attributes / attributesId，
 *    **不调用 this.dispose()**，因此 geometry.dispose() 永远不会把 RenderObject 从
 *    RenderObjects.chainMaps 摘除，pipelines / bindings / nodes 侧的条目一并滞留
 *    （审计里 NodeUniformsGroup / BindGroup / NodeSampledTexture 各 +1263）。
 *    对照：onMaterialDispose（L325-329）是会调用 this.dispose() 的。两者的不对称是缺陷。
 *
 * ── 补丁内容 ──────────────────────────────────────────────────────────
 *   级别 1：setGeometry 迁移 dispose 监听器（修 1，释放被钉住的 CPU 缓冲）。
 *   级别 2：在 1 的基础上，onGeometryDispose 追加 this.dispose()（修 2，释放 RenderObject
 *           及其 pipelines / bindings / nodes 条目）。
 *
 * ── 独立验证 / 独立回退 ───────────────────────────────────────────────
 *   ?ropatch=0  完全不安装（= 基线行为）
 *   ?ropatch=1  只迁移监听器
 *   ?ropatch=2  监听器迁移 + 几何释放时摘除 RenderObject（默认）
 * 验证口径：tools/perf/long_exploration_probe.mjs 的 20 分钟 GC 后堆曲线 + 堆快照差分
 * （RenderObject / JSArrayBufferData / NodeUniformsGroup 计数）。
 *
 * ── 为什么用运行时补丁而不是改 node_modules ─────────────────────────────
 *   three 的 WebGLBuffer / VAO 泄漏位于 webgl-fallback/WebGLBackend.js 的 vaoCache
 *   （只写不删），RenderObject 不从 three/webgpu 的导出表里导出，node_modules 也不入库。
 *   这里通过 renderer._objects（RenderObjects 实例）的原型拿到 createRenderObject，
 *   在每个 RenderObject 创建后立即打补丁，不依赖深导入路径。
 */

type AnyObj = Record<string, any>;

let patchedProto: AnyObj | null = null;

/** 级别 1：让 setGeometry 把 dispose 监听器从旧几何迁到新几何。 */
function patchPrototype(proto: AnyObj): void {
  if (patchedProto === proto) return;
  patchedProto = proto;
  const orig = proto.setGeometry;
  if (typeof orig !== 'function') return;
  proto.setGeometry = function (this: AnyObj, geometry: AnyObj) {
    const prev = this.geometry;
    orig.call(this, geometry);
    const fn = this.onGeometryDispose;
    if (!fn) return;
    if (prev && prev !== geometry && typeof prev.removeEventListener === 'function') {
      prev.removeEventListener('dispose', fn);
    }
    if (geometry && typeof geometry.addEventListener === 'function') {
      geometry.addEventListener('dispose', fn);
    }
  };
}

/** 级别 2：几何 dispose 时一并摘除 RenderObject。 */
function patchInstance(ro: AnyObj): void {
  patchPrototype(Object.getPrototypeOf(ro));
  const orig = ro.onGeometryDispose;
  if (typeof orig !== 'function' || ro.__mccRoPatched) return;
  ro.__mccRoPatched = true;
  const wrapped = () => {
    orig();
    // 与 onMaterialDispose 对齐：几何没了，RenderObject 也不该继续留在 ChainMap 上。
    ro.dispose();
  };
  ro.onGeometryDispose = wrapped;
  const g = ro.geometry;
  if (g && typeof g.removeEventListener === 'function') {
    g.removeEventListener('dispose', orig);
    g.addEventListener('dispose', wrapped);
  }
}

/**
 * 在 renderer.init() 之后、首次渲染之前调用。
 * @returns 是否成功安装（失败时渲染照常进行，只是补丁不生效）。
 */
export function installRenderObjectPatch(renderer: unknown, level: number): boolean {
  if (level <= 0) return false;
  const r = renderer as AnyObj;
  const objects = r?._objects;
  if (!objects) return false;
  const proto = Object.getPrototypeOf(objects) as AnyObj | null;
  if (!proto || typeof proto.createRenderObject !== 'function') return false;
  if (proto.__mccRoPatchInstalled === true) return true;
  proto.__mccRoPatchInstalled = true;
  const origCreate = proto.createRenderObject;
  proto.createRenderObject = function (this: AnyObj, ...args: unknown[]) {
    const ro = origCreate.apply(this, args) as AnyObj;
    try {
      if (level >= 2) patchInstance(ro);
      else patchPrototype(Object.getPrototypeOf(ro));
    } catch {
      /* 补丁失败不阻塞渲染：退化为基线行为 */
    }
    return ro;
  };
  return true;
}

/** 解析 ?ropatch= 级别：缺省 2；0 关闭；1 只迁移监听器；其它值回退 2。 */
export function renderObjectPatchLevel(raw: string | null): number {
  if (raw === null) return 2;
  const n = Number.parseInt(raw, 10);
  return n === 0 || n === 1 || n === 2 ? n : 2;
}
