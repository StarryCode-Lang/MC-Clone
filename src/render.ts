/* 我的世界 — 网页版
 * 渲染器 / 场景 / 天空穹顶 / 日月星辰 / 云
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import { cameraPosition, dot, float, fog, hash, max, mix, normalize, positionLocal, positionWorld, pow, renderGroup, screenUV, smoothstep, uniform, vec3 } from 'three/tsl';
import { CONTINUOUS_VOXELS, FANTASY_WORLD, SEED, applySettings, effRes, effectivePixelRatio, fovBase, horizonDistanceChunks, params, settings, _registerRenderer } from './config';
import { fbm } from './noise';
import { atlasTex } from './atlas';
import { loadOptionalWithRetry } from './async_recovery';
import { applyVisualQuality, visualFeatures, visualQuality, type VisualQuality } from './lighting_quality';
import { drsResetForQuality } from './drs';



/* ============================================================
   RENDERER / SCENE
============================================================ */
export const canvas = document.getElementById('game') as HTMLCanvasElement;
if (!canvas) throw new Error('Missing game canvas');
// gl2=1 强制 WebGL2（诊断/兼容用）
export const forceGL2 = params.get('gl2') === '1';
/* P1 GPU 侧时间戳基建：WebGPURenderer 的 trackTimestamp → resolveTimestampsAsync('render')。
 * 需要后端支持 timestamp-query；不支持时 resolve 返回 null（调用方必须判空）。
 * 默认关闭（零开销），`?gputimer=1` 打开，供探针区分「主循环 CPU 瓶颈」与「GPU/合成侧瓶颈」。 */
export const GPU_TIMER = params.get('gputimer') === '1';
/* P2 云层档位：2=双层（默认观感），1=仅主层，0=全关。只用于 A/B 实测与弱机兜底。 */
export const CLOUD_LAYERS = (() => {
  const v = Number.parseInt(params.get('clouds') || '', 10);
  return Number.isFinite(v) ? Math.max(0, Math.min(2, v)) : 2;
})();
// —— SMAA 后处理（清晰度增强，设置项默认开启；?smaa=0 关闭 / ?smaa=1 强制）：完全惰性加载 ——
export let smaaEnabled = new URLSearchParams(location.search).get('smaa') === '1' ||
  (settings.smaa !== false && new URLSearchParams(location.search).get('smaa') !== '0');
export function setSmaa(v: boolean) {
  if (smaaEnabled === v) return;
  smaaEnabled = v;
  settings.smaa = v;
  ensurePostProcessing();
}
// WebGPURenderer：WebGPU 不可用时自动回退 WebGL2 后端（NodeMaterial 双后端通用）
// SMAA 启用时关掉 MSAA（后处理路径不会用到画布 MSAA，只白白多 4 倍带宽）；仅当用户关闭 SMAA 时才用 MSAA 补锯齿
export const renderer = new THREE.WebGPURenderer({
  canvas,
  antialias: effRes() < 1.5 && !smaaEnabled,
  powerPreference: 'high-performance',
  forceWebGL: forceGL2,
  trackTimestamp: GPU_TIMER,
});
_registerRenderer(renderer);
renderer.setPixelRatio(effectivePixelRatio());
renderer.setSize(innerWidth, innerHeight);
// Three r185 的 WebGPU CanvasTarget 在 DRS resize 后可能保留旧默认深度附件。
// resize 回调里主动销毁并按当前 drawing buffer 重建，避免颜色/深度尺寸不一致。
interface CanvasTargetDepthLike { image?: { width?: number; height?: number }; }
interface CanvasTargetLike {
  depthTexture: CanvasTargetDepthLike;
  addEventListener(type: 'resize', listener: () => void): void;
}
interface WebGPUTextureUtilsLike {
  destroyTexture(texture: unknown): void;
  getDepthBuffer(depth?: boolean, stencil?: boolean): unknown;
}
interface WebGPURendererInternalsLike {
  backend?: { textureUtils?: WebGPUTextureUtilsLike };
  getCanvasTarget(): CanvasTargetLike;
}
const rendererInternals = renderer as unknown as WebGPURendererInternalsLike;
const canvasTarget = rendererInternals.getCanvasTarget();
canvasTarget.addEventListener('resize', () => {
  const utils = rendererInternals.backend?.textureUtils as Partial<WebGPUTextureUtilsLike> | undefined;
  // WebGL2 回退后端的 textureUtils 是 WebGLTextureUtils：没有 destroyTexture / getDepthBuffer，
  // 深度附件由原生上下文管理，不需要也不允许在这里重建（旧代码因此抛
  // "utils.getDepthBuffer is not a function"）。逐项探测能力，缺哪个跳哪个。
  if (typeof utils?.destroyTexture === 'function') utils.destroyTexture(canvasTarget.depthTexture);
  if (canvasTarget.depthTexture?.image) {
    canvasTarget.depthTexture.image.width = 0;
    canvasTarget.depthTexture.image.height = 0;
  }
  if (typeof utils?.getDepthBuffer === 'function') utils.getDepthBuffer(renderer.depth, renderer.stencil);
});
if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = visualQuality >= 1 ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
renderer.toneMappingExposure = visualQuality === 2 ? 1.08 : 1.0;
// 阴影由 TSL ShadowNode 显式更新；关闭渲染器内置阴影通道，避免同一 ShadowDepthTexture
// 在同一同步作用域内既被写入又被采样。
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.BasicShadowMap;
const rendererCaps = (renderer as unknown as { capabilities?: { getMaxAnisotropy?: () => number } }).capabilities;
const _maxAniso = rendererCaps?.getMaxAnisotropy?.();
/* P3 各向异性单价可控：`?aniso=1..16` 覆盖，默认按硬件上限取 16。
 * 16× 在斜视角最清晰（用户要「更清晰」），但需要实测单价是否值得；A/B 用本参数切换。 */
const _anisoOverride = Number.parseInt(params.get('aniso') || '', 10);
atlasTex.anisotropy = Math.max(1, Math.min(16, Number.isFinite(_anisoOverride) ? _anisoOverride : (_maxAniso || 8)));
atlasTex.needsUpdate = true;
applySettings();
export const scene = new THREE.Scene();
export const DAY_TOP = new THREE.Color(FANTASY_WORLD ? 0x356bd8 : 0x3d6fe0);
export const DAY_HOR = new THREE.Color(FANTASY_WORLD ? 0xc4ddf7 : 0xaecdf5);
export const NIGHT_TOP = new THREE.Color(0x020308), NIGHT_HOR = new THREE.Color(0x070b18);
export const SUNSET_HOR = new THREE.Color(0xff8c3a), SUNSET_TOP = new THREE.Color(0x3a4470);
// 初始雾按人眼大气透视距离取（晴天的最终值由 weather.ts 统一驱动）：
// near 抬到 1.65×RD、far 到 2.85×RD —— 中景不再从 1.15×RD 就开始蒙灰，远处才淡出。
const initialFogFar = CONTINUOUS_VOXELS ? 0.1 : horizonDistanceChunks() * 16;
const linearFog = new THREE.Fog(DAY_HOR.clone(), initialFogFar * 0.62, initialFogFar);
scene.fog = linearFog;
const radialNear = uniform(linearFog.near).setGroup(renderGroup);
const radialFar = uniform(linearFog.far).setGroup(renderGroup);
if (CONTINUOUS_VOXELS) {
  // 水平距离与区块就绪范围一致，斜看或俯瞰时仍能遮住尚未提交的区块边缘。
  const color = uniform(linearFog.color).setGroup(renderGroup);
  const distance = positionWorld.sub(cameraPosition).xz.length();
  (scene as THREE.Scene & { fogNode: Node }).fogNode = fog(color, smoothstep(radialNear, radialFar, distance));
}
export function syncVoxelFog() {
  radialNear.value = linearFog.near;
  radialFar.value = linearFog.far;
}
/** 远景雾色相对地平线天空压暗/轻微去饱和（大气透视），避免远山剪影被雾糊成天空色而丢失层次。 */
export function applyFogAtmosphereTint(c: THREE.Color): THREE.Color {
  return c.multiplyScalar(0.92).lerp(atmosphereTint, 0.07);
}
const atmosphereTint = new THREE.Color(0x8a939c);
export const camera = new THREE.PerspectiveCamera(fovBase, innerWidth / innerHeight, 0.1, 1700);
camera.rotation.order = 'YXZ'; // 欧拉序初始化一次即可（每帧重置会白付 setter 的 change 回调）
scene.add(camera);
// 远裁剪面随视距扩展（地平线层覆盖到 2.85×RD，雾在边缘淡出，需留余量）
function syncCameraFar() {
  camera.far = Math.max(1900, horizonDistanceChunks() * 16 + 256);
  camera.updateProjectionMatrix();
}
syncCameraFar();
window.__syncCamFar = syncCameraFar;

// —— 惰性后处理：SMAA / GTAO / Bloom / SSR / ACES ——
interface RenderPipelineLike { outputNode: unknown; render(): void; dispose?(): void; }
interface PostProcessingState {
  ready: boolean; loading?: boolean; pp?: RenderPipelineLike; error?: string;
  quality?: VisualQuality; features?: ReturnType<typeof visualFeatures>;
}
export const postProcessing: PostProcessingState = { ready: false, quality: visualQuality };
let pipelineGeneration = 0;
let pipelineRequestKey = '';
let pipelineRetryScheduled = false;
let activePipelineDisposers: Array<() => void> = [];

function disposePipeline(pp: RenderPipelineLike | undefined, disposers: Array<() => void>): void {
  pp?.dispose?.();
  for (const dispose of disposers) dispose();
}

function disposePostProcessing(): void {
  disposePipeline(postProcessing.pp, activePipelineDisposers);
  activePipelineDisposers = [];
  postProcessing.pp = undefined;
  postProcessing.ready = false;
}

function schedulePostProcessingRetry(): void {
  if (pipelineRetryScheduled) return;
  pipelineRetryScheduled = true;
  setTimeout(() => { pipelineRetryScheduled = false; ensurePostProcessing(); }, 30);
}

/** 切换画质或 SMAA 时重建可选管线；失败时保留直接渲染回退。 */
export function ensurePostProcessing(): void {
  const requestKey = `${visualQuality}:${smaaEnabled ? 1 : 0}`;
  if (requestKey !== pipelineRequestKey) {
    pipelineRequestKey = requestKey;
    pipelineGeneration++;
  }
  const generation = pipelineGeneration;
  const quality = visualQuality;
  const antialias = smaaEnabled;
  if (postProcessing.loading) { schedulePostProcessingRetry(); return; }
  if (!antialias && quality === 0) {
    disposePostProcessing();
    postProcessing.quality = quality;
    postProcessing.features = visualFeatures(quality);
    return;
  }
  const fastEdges = antialias && quality === 1 && params.get('smaa') !== '1';
  void loadOptionalWithRetry(postProcessing, true, async () => {
    const [tsl, smaaMod, fxaaMod, gtaoMod, bloomMod, ssrMod] = await Promise.all([
      import('three/tsl'),
      antialias && !fastEdges ? import('three/addons/tsl/display/SMAANode.js') : Promise.resolve(null),
      fastEdges ? import('three/addons/tsl/display/FXAANode.js') : Promise.resolve(null),
      quality >= 1 ? import('three/addons/tsl/display/GTAONode.js') : Promise.resolve(null),
      quality === 2 ? import('three/addons/tsl/display/BloomNode.js') : Promise.resolve(null),
      // SSRNode 使用本地复刻补丁版（src/tsl/SSRNode.patched.js）：仅修正步长计数的 int/float 混型，
      // 其余逻辑与 three 0.185.1 addon 保持一致；辅助依赖仍由 addon 提供。
      quality === 2 ? import('./tsl/SSRNode.patched.js') : Promise.resolve(null),
    ]);
    const RenderPipeline = (THREE as unknown as { RenderPipeline: new (renderer: unknown) => RenderPipelineLike }).RenderPipeline;
    const pp = new RenderPipeline(renderer);
    const disposers: Array<() => void> = [];
    try {
    // 后处理链自己负责最终输出；离屏场景Pass禁用MSAA，保证深度是可采样的单采样纹理。
    const scenePass = tsl.pass(scene, camera, { samples: 0 });
    const sceneColor = scenePass.getTextureNode();
    let color: Node<'vec4'> = fxaaMod ? fxaaMod.fxaa(sceneColor) as unknown as Node<'vec4'> : sceneColor;
    const depth = scenePass.getTextureNode('depth');
    // 单独渲染视空间法线靶，避免 MRT 与 ShadowMaterial 的 WebGPU pipeline 输出布局冲突。
    const normalPass = quality === 2 ? tsl.pass(scene, camera, { samples: 0 }) : null;
    let normalMaterial: THREE.MeshNormalMaterial | null = null;
    if (normalPass) {
      normalMaterial = new THREE.MeshNormalMaterial();
      normalPass.overrideMaterial = normalMaterial;
    }
    const normal = normalPass?.getTextureNode() || null;
    // 各后处理节点引用：管线重建/卸载时需要逐个释放自有 RT 与材质。
    let ssrNode: { dispose?: () => void } | null = null;
    let aoNode: { dispose?: () => void } | null = null;
    let bloomNode: { dispose?: () => void } | null = null;
    // 电影档：屏幕空间反射是当前 WebGPU/WebGL2 管线可落地的近似光追，不冒充硬件光追。
    if (quality === 2 && ssrMod) {
      const ssr = ssrMod.ssr(color, depth, normal as unknown as Parameters<typeof ssrMod.ssr>[2], {
        camera, reflectNonMetals: true, binaryRefine: true,
        roughnessNode: tsl.float(0.55), metalnessNode: tsl.float(0.15),
      });
      ssr.resolutionScale = 0.5;
      ssr.maxDistance.value = 48;
      ssr.thickness.value = 0.5;
      ssr.quality.value = 0.35;
      ssr.intensity.value = 0.3;
      // 屏幕边缘采样回退到黑场，不把天空/背景环境反射带进主体（非随机路径 miss 本身写 0）。
      ssr.screenEdgeFadeBlack = true;
      const reflection = ssr.getTextureNode();
      color = color.add(tsl.vec4(reflection.rgb.mul(0.16), 0));
      ssrNode = ssr;
    }
    // GTAO 从深度重建法线，无需额外 MRT；均衡档半分辨率 8 采样，电影档 16 采样。
    if (quality >= 1 && gtaoMod) {
      // GTAONode 运行时明确支持 null 以从深度重建法线；@types/three 的函数签名漏了可空类型。
      const ao = gtaoMod.ao(depth, null as unknown as Parameters<typeof gtaoMod.ao>[1], camera);
      ao.resolutionScale = quality === 2 ? 0.65 : 0.375;
      ao.radius.value = 1.4;
      ao.thickness.value = 1.8;
      ao.samples.value = quality === 2 ? 16 : 6;
      ao.distanceExponent.value = 1.2;
      const occlusion = tsl.mix(tsl.float(1), ao, quality === 2 ? 0.62 : 0.42);
      color = color.mul(tsl.vec4(tsl.vec3(occlusion), 1));
      aoNode = ao;
    }
    if (quality === 1) {
      // 低分辨率亮部扩散，同时采样中心和四个角，合成与抗锯齿共用最后一遍绘制。
      let glow: Node<'vec3'> = tsl.vec3(0);
      for (const [x, y] of [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const texel = sceneColor.sample(tsl.screenUV.add(tsl.vec2(x, y).mul(1.45).div(tsl.screenSize))).rgb;
        const luminance = texel.dot(tsl.vec3(0.2126, 0.7152, 0.0722));
        glow = glow.add(texel.mul(tsl.smoothstep(0.98, 1.48, luminance)));
      }
      const bloom = tsl.rtt(tsl.vec4(glow.mul(0.028), 0)).setResolutionScale(0.25);
      disposers.push(() => bloom.renderTarget?.dispose());
      color = color.add(bloom);
    } else if (bloomMod) {
      const bloom = bloomMod.bloom(color, 0.16, 0.35, 0.95);
      color = color.add(bloom);
      bloomNode = bloom;
    }
    // 均衡档用一遍边缘滤波；电影档保留 SMAA 的亚像素边缘质量。
    // 控制中间纹理的生命周期，切档时随管线一并释放。
    const aaInput = smaaMod ? tsl.convertToTexture(color) : null;
    if (aaInput?.isRTTNode) disposers.push(() => aaInput.renderTarget?.dispose());
    const smaaNode = aaInput ? smaaMod?.smaa(aaInput) : null;
    pp.outputNode = smaaNode ?? color;

    // —— 资源释放注册 ——
    // three r185 的 RenderPipeline.dispose() 只释放自身 quad 材质（src/renderers/common/
    // RenderPipeline.js:168），节点图里的 PassNode、SSR/GTAO/Bloom/SMAA 自有 RenderTarget 与
    // NodeMaterial 不会随 JS GC 回收；旧管线重建后这些 GPU 纹理滞留（基线实测 10 次切档纹理 +210）。
    // 这里逐个登记显式释放，管线重建/卸载时由 disposePipeline 统一执行。
    disposers.push(() => scenePass.dispose?.());
    if (normalPass) disposers.push(() => normalPass.dispose?.());
    if (normalMaterial) disposers.push(() => normalMaterial.dispose());
    if (ssrNode) disposers.push(() => ssrNode.dispose?.());
    if (aoNode) disposers.push(() => {
      aoNode.dispose?.();
      // GTAONode.dispose()（three 0.185.1 addon）只释放 AO RenderTarget 与材质，未释放
      // `_noiseNode` 包裹的 5×5 噪声 DataTexture；旧代管线重建后该 GPU 纹理滞留
      // （c-cycle-fantasy.json 实测每次 GTAO 重建 +1 DataTexture，5×5 未命名）。在此补释放。
      const noiseTex = (aoNode as Record<string, { value?: { dispose?: () => void } } | null>)._noiseNode?.value;
      noiseTex?.dispose?.();
    });
    if (bloomNode) disposers.push(() => bloomNode.dispose?.());
    if (smaaNode) {
      const sm = smaaNode as unknown as Record<string, { dispose?: () => void } | undefined>;
      disposers.push(() => {
        for (const k of ['_renderTargetEdges', '_renderTargetWeights', '_renderTargetBlend']) sm[k]?.dispose?.();
        for (const k of ['_materialEdges', '_materialWeights', '_materialBlend']) sm[k]?.dispose?.();
        for (const k of ['_areaTexture', '_searchTexture']) sm[k]?.dispose?.();
      });
    }
    // 异步导入期间用户可能已切档：旧代管线立即回收，绝不覆盖新代。
    if (generation !== pipelineGeneration) { disposePipeline(pp, disposers); return; }
    const previous = postProcessing.pp;
    const previousDisposers = activePipelineDisposers;
    postProcessing.pp = pp;
    activePipelineDisposers = disposers;
    postProcessing.quality = quality;
    postProcessing.features = visualFeatures(quality);
    disposePipeline(previous, previousDisposers);
    drsResetForQuality();
    } catch (error) {
      disposePipeline(pp, disposers);
      throw error;
    }
  }).then((result) => {
    if (generation !== pipelineGeneration) {
      postProcessing.ready = !!postProcessing.pp;
      schedulePostProcessingRetry();
      return;
    }
    if (result === 'failed') {
      console.warn('[renderer] post-processing disabled after load failure:', postProcessing.error);
      return;
    }
    if (!smaaEnabled && visualQuality === 0) disposePostProcessing();
  });
}

/** 设置页入口：同步 uniform / 色调映射 / 阴影开关，再重建可选后处理。 */
export function setVisualQuality(quality: VisualQuality): void {
  applyVisualQuality(quality);
  renderer.toneMapping = quality >= 1 ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = quality === 2 ? 1.08 : 1.0;
  renderer.shadowMap.enabled = false;
  drsResetForQuality();
  window.dispatchEvent(new CustomEvent('mc-visual-quality', { detail: quality }));
  ensurePostProcessing();
}

/** 兼容旧调用名；现在启用的是完整画质管线而非仅 SMAA。 */
export function ensureSmaa() { ensurePostProcessing(); }
ensurePostProcessing();

// 天空穹顶（TSL 渐变：每帧仅更新 uSkyTop / uSkyHor 两个 uniform，不再 CPU 逐顶点刷色）
// 用 vec3 uniform 直传线性数值，与旧版顶点色路径的数值语义完全一致（不做颜色空间转换）
export const uSkyTop = uniform(new THREE.Vector3(NIGHT_TOP.r, NIGHT_TOP.g, NIGHT_TOP.b));
export const uSkyHor = uniform(new THREE.Vector3(NIGHT_HOR.r, NIGHT_HOR.g, NIGHT_HOR.b));
// R42 画质：太阳方向散射辉光（uSunDir 每帧同步）——天空在太阳周围局部增亮（白天淡金、日落橙红），
// 纯 shader 项零新增 draw call。辉光强度 uGlowAmt 由主循环按 duskF 驱动。
export const uSunDir = uniform(new THREE.Vector3(0, 1, 0));
export const uGlowAmt = uniform(0);
{
  // 占位：辉光项在 skyMat.colorNode 构建处并入（下方 sky 材质段）。
}
export let skyGeo: THREE.SphereGeometry;
export let skyWeights: Float32Array;
{
  skyGeo = new THREE.SphereGeometry(500, 24, 12);
  const p = skyGeo.attributes.position;
  skyWeights = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    skyWeights[i] = Math.pow(Math.max(0, Math.min(1, p.getY(i) / 500)), 0.75);
  }
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
  // 渐变权重：w = pow(saturate(y/500), 0.75)，与原 CPU 顶点色公式一致
  const wY = pow(max(float(positionLocal.y).div(500), 0), 0.75);
  // R42 散射辉光：d = max(dot(方向, 太阳方向), 0)，glow = pow(d, 24) × 0.55 × uGlowAmt
  // （高幂次窄瓣贴着太阳；BackSide 球面上 positionLocal 即外向方向，无需取反）
  const d = max(dot(normalize(positionLocal), uSunDir), 0);
  const glow = pow(d, 24).mul(0.55).mul(uGlowAmt);
  const glowColor = vec3(1.0, 0.86, 0.62); // 暖金（日落时主循环已把天空调暖，辉光取中间色）
  // LDR 8-bit 输出下平滑竖直渐变容易出色带（banding）；按片元屏幕 UV 取 hash 做 ±1/255 抖动去色带。
  const dither = hash(screenUV.x.mul(12.9898).add(screenUV.y.mul(78.233))).sub(0.5).mul(float(2.0 / 255));
  skyMat.colorNode = mix(uSkyHor, uSkyTop, wY).add(glowColor.mul(glow)).add(dither);
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);
  window.__sky = sky;
}
/* —— 奇观世界：木星式气态巨行星悬在天空，给“建在木星大气层”一个无法误读的视觉锚点。
   一张 1024×512 的程序化条带纹理贴在低垂的巨大球体上，外加稀薄环带；只 +2 draw call。 —— */
export let jovianPlanet: THREE.Mesh | null = null;
if (FANTASY_WORLD) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const g = cv.getContext('2d');
  if (g) {
    const img = g.createImageData(1024, 512);
    const bands = [
      [236, 219, 190], [212, 175, 132], [176, 121, 82], [126, 79, 58], [232, 213, 181],
      [198, 149, 104], [154, 96, 66], [224, 202, 168],
    ];
    for (let y = 0; y < 512; y++) {
      const lat = y / 512;
      const warp = fbm(31.7, lat * 9.2, 3, SEED ^ 0x6a71) * 2.6;
      for (let x = 0; x < 1024; x++) {
        const u = x / 1024;
        // 经度周期连续：噪声域用 sin/cos 环面映射（θ=2πu），u=0 与 u=1 取到同一组环面坐标；
        // 明暗波纹取 3 个整数周期，避免非 2π 倍频率在闭环处留下纵向接缝。
        const th = Math.PI * 2 * u;
        const cx = Math.cos(th) * 1.5, sx = Math.sin(th) * 1.5;
        const flow = fbm(cx + warp, sx + (lat * 11.5 + warp * 0.7), 4, SEED ^ 0x6a72);
        const band = 0.5 + 0.5 * Math.sin(lat * 26.0 + flow * 2.4 + warp);
        // 相邻色带按分数位置混合，消除硬阈值边界在纹理上的成组跳变
        const bf = band * bands.length;
        const bi = Math.floor(bf), fz = bf - bi;
        const bandA = bands[((bi % bands.length) + bands.length) % bands.length];
        const bandB = bands[(((bi + 1) % bands.length) + bands.length) % bands.length];
        const pick = [0, 1, 2].map((c) => bandA[c] * (1 - fz) + bandB[c] * fz);
        const shade = 0.86 + 0.14 * Math.sin(th * 3 + flow * 5.0);
        const k = (y * 1024 + x) * 4;
        img.data[k] = Math.min(255, pick[0] * shade);
        img.data[k + 1] = Math.min(255, pick[1] * shade);
        img.data[k + 2] = Math.min(255, pick[2] * shade);
        img.data[k + 3] = 255;
      }
    }
    // 大红斑：椭圆涡旋 + 内侧亮边，位于可见半球中下部
    for (let y = 250; y < 390; y++) for (let x = 250; x < 480; x++) {
      const dx = (x - 365) / 105, dy = (y - 320) / 52;
      const r2 = dx * dx + dy * dy;
      if (r2 > 1) continue;
      const swirl = 0.5 + 0.5 * Math.sin(Math.atan2(dy, dx) * 3 + r2 * 9);
      const k = (y * 1024 + x) * 4;
      const mixv = (1 - r2) * 0.85;
      img.data[k] = img.data[k] * (1 - mixv) + (176 + 34 * swirl) * mixv;
      img.data[k + 1] = img.data[k + 1] * (1 - mixv) + (86 + 22 * swirl) * mixv;
      img.data[k + 2] = img.data[k + 2] * (1 - mixv) + (62 + 18 * swirl) * mixv;
    }
    g.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(168, 64, 48),
    new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false }),
  );
  planet.position.set(-24, 24, -300);
  planet.rotation.set(0.08, 1.42, 0.16);
  planet.renderOrder = -9;
  const skyRoot = window.__sky as THREE.Object3D | undefined;
  (skyRoot ?? scene).add(planet);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(208, 232, 96),
    new THREE.MeshBasicMaterial({ color: 0xd9b58a, side: THREE.DoubleSide, transparent: true, opacity: 0.26, depthWrite: false, fog: false }),
  );
  ring.rotation.x = 1.16;
  ring.rotation.z = 0.1;
  ring.renderOrder = -8;
  planet.add(ring);
  jovianPlanet = planet;
}
// 夜空星辰
export const stars = (() => {
  const n = 380;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 2 - 1);
    pos[i * 3] = Math.sin(ph) * Math.cos(th) * 470;
    pos[i * 3 + 1] = Math.cos(ph) * 470;
    pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 470;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, transparent: true, opacity: 0, fog: false, depthWrite: false, sizeAttenuation: false }));
  pts.renderOrder = -9; pts.frustumCulled = false;
  const skyRoot = window.__sky;
  if (!skyRoot) throw new Error('Sky root was not initialized');
  skyRoot.add(pts);
  return pts;
})();
// 方形太阳与月亮（绕世界旋转，与官方一致：6000=正午 18000=午夜）
export const sun = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshBasicMaterial({ color: 0xfff6c9, fog: false }));
sun.renderOrder = -9; scene.add(sun);
// R42 画质：太阳光晕（additive 大面片，日落时主循环加强）——+1 draw call，无后处理成本
export const sunGlow = new THREE.Mesh(
  new THREE.PlaneGeometry(150, 150),
  new THREE.MeshBasicMaterial({ color: 0xffdf9e, fog: false, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }),
);
sunGlow.renderOrder = -9; scene.add(sunGlow);
export const moon = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({ color: 0xdde6ff, fog: false, transparent: true, opacity: 0.95 }));
moon.renderOrder = -9; scene.add(moon);
export const sunDir = new THREE.Vector3(0, 1, 0); // 每帧按 dayTime 计算
export const _topC = new THREE.Color(), _horC = new THREE.Color(), _grayC = new THREE.Color(0x8a939c);
/** 奇观世界天空调色：把蓝天空压成木星云带的暖褐/奶油色，同时保留昼夜与天气明暗。 */
export const JUPITER_TOP = new THREE.Color(0x6b4a31);
export const JUPITER_HOR = new THREE.Color(0xdca36b);
export const smooth01 = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
// clouds
export let cloudTex: THREE.CanvasTexture;
export const CLOUD_SPAN = 9000;
export const CLOUD_PERIOD = CLOUD_SPAN / 8;
{
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for cloud texture');
  const img = g.createImageData(256, 256);
  // 2K 下 128px 的硬边二值云会摊成巨大的方形色块：改为 256px + fbm 软边 + 云体内部明暗，
  // 边缘 alpha 走 0→1 过渡，配 LinearFilter 后是连续的云絮轮廓（只是纹理采样，与帧预算无关）。
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const n = (fbm(x * 0.03, y * 0.03, 4, SEED ^ 777) + 1) / 2;
    const a = Math.min(1, Math.max(0, (n - 0.54) / 0.05));
    const body = Math.min(1, Math.max(0, (n - 0.58) / 0.30));
    const k = (y * 256 + x) * 4;
    const lum = Math.round(255 * (0.84 + 0.16 * body));
    img.data[k] = img.data[k + 1] = img.data[k + 2] = lum;
    img.data[k + 3] = Math.round(a * 205);
  }
  g.putImageData(img, 0, 0);
  cloudTex = new THREE.CanvasTexture(cv);
  cloudTex.magFilter = cloudTex.minFilter = THREE.LinearFilter;
  cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping;
  cloudTex.repeat.set(8, 8);
}
export const cloudMat = new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, opacity: 0.85, depthWrite: false, fog: false, side: THREE.DoubleSide });
if (FANTASY_WORLD) cloudMat.color.set(0xf1cda6);
export const clouds = new THREE.Mesh(new THREE.PlaneGeometry(CLOUD_SPAN, CLOUD_SPAN), cloudMat);
clouds.rotation.x = -Math.PI / 2;
clouds.renderOrder = 2;
if (CLOUD_LAYERS >= 1) scene.add(clouds);
// R42 画质：第二层高薄云（更低透明度、更高高度、反向缓漂）——+1 draw call，视差层次感
export const cloudTex2 = cloudTex.clone(); // R42：独立 offset（与云 1 漂移解耦）
cloudTex2.repeat.set(6, 6); // 尺度差异制造第二层云的形态区别
cloudTex2.needsUpdate = true;
export const cloudMat2 = new THREE.MeshBasicMaterial({ map: cloudTex2, transparent: true, opacity: 0.22, depthWrite: false, fog: false, side: THREE.DoubleSide });
if (FANTASY_WORLD) cloudMat2.color.set(0xffd7ad);
export const clouds2 = new THREE.Mesh(new THREE.PlaneGeometry(CLOUD_SPAN * 1.6, CLOUD_SPAN * 1.6), cloudMat2);
clouds2.rotation.x = -Math.PI / 2;
clouds2.renderOrder = 2;
if (CLOUD_LAYERS >= 2) scene.add(clouds2);
