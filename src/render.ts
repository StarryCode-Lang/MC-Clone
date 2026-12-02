/* 我的世界 — 网页版
 * 渲染器 / 场景 / 天空穹顶 / 日月星辰 / 云
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three/webgpu';
import { dot, float, max, mix, normalize, positionLocal, pow, uniform, vec3 } from 'three/tsl';
import { FANTASY_WORLD, RD, SEED, applySettings, effRes, effectivePixelRatio, fovBase, params, settings, _registerRenderer } from './config';
import { fbm } from './noise';
import { atlasTex } from './atlas';
import { loadOptionalWithRetry } from './async_recovery';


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
  smaaEnabled = v;
  settings.smaa = v;
  if (!v && postProcessing.pp) {
    postProcessing.pp.dispose?.();
    postProcessing.pp = undefined;
    postProcessing.ready = false;
  } else if (v) {
    ensureSmaa();
  }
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
if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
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
scene.fog = new THREE.Fog(DAY_HOR.clone(), RD * 16 * 1.65, RD * 16 * 2.85);
export const camera = new THREE.PerspectiveCamera(fovBase, innerWidth / innerHeight, 0.1, 1700);
camera.rotation.order = 'YXZ'; // 欧拉序初始化一次即可（每帧重置会白付 setter 的 change 回调）
scene.add(camera);
// 远裁剪面随视距扩展（地平线层覆盖到 2.85×RD，雾在边缘淡出，需留余量）
function syncCameraFar() {
  camera.far = Math.max(1900, RD * 16 * 2.6);
  camera.updateProjectionMatrix();
}
syncCameraFar();
window.__syncCamFar = syncCameraFar;

// —— SMAA 惰性加载（首次渲染前或设置开启时触发）——
interface RenderPipelineLike { outputNode: unknown; render(): void; dispose?(): void; }
interface PostProcessingState { ready: boolean; loading?: boolean; pp?: RenderPipelineLike; error?: string; }
export const postProcessing: PostProcessingState = { ready: false };
export function ensureSmaa() {
  void loadOptionalWithRetry(postProcessing, smaaEnabled, async () => {
    const [tsl, smaaMod] = await Promise.all([import('three/tsl'), import('three/addons/tsl/display/SMAANode.js')]);
    const RenderPipeline = (THREE as unknown as { RenderPipeline: new (renderer: unknown) => RenderPipelineLike }).RenderPipeline;
    const pp = new RenderPipeline(renderer);
    const scenePass = tsl.pass(scene, camera);
    pp.outputNode = smaaMod.smaa(scenePass.getTextureNode());
    // 异步加载期间 SMAA 可能已被关闭（自适应判定 / 设置项）：失活则就地回收，不挂到状态上。
    if (smaaEnabled) postProcessing.pp = pp; else pp.dispose?.();
  }).then((result) => {
    if (result === 'failed') {
      // A post-process module is optional; keep the base renderer usable and
      // allow a later settings change to retry the import.
      smaaEnabled = false;
      console.warn('[renderer] SMAA disabled after load failure:', postProcessing.error);
      return;
    }
    // 在途加载完成但期间已被关闭：回收残留管线并复位 ready 标志，避免对象泄漏与状态不一致。
    if (!smaaEnabled) {
      postProcessing.pp?.dispose?.();
      postProcessing.pp = undefined;
      postProcessing.ready = false;
    }
  });
}
ensureSmaa();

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
  skyMat.colorNode = mix(uSkyHor, uSkyTop, wY).add(glowColor.mul(glow));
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
        const flow = fbm(u * 7.3 + warp, lat * 11.5 + warp * 0.7, 4, SEED ^ 0x6a72);
        const band = 0.5 + 0.5 * Math.sin(lat * 26.0 + flow * 2.4 + warp);
        const pick = bands[(Math.floor(band * bands.length) + bands.length) % bands.length];
        const shade = 0.86 + 0.14 * Math.sin(u * 21.0 + flow * 5.0);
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
  new THREE.MeshBasicMaterial({ color: 0xffdf9e, fog: false, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }),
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
