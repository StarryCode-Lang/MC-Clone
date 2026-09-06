/* 我的世界 — 网页版
 * 渲染器 / 场景 / 天空穹顶 / 日月星辰 / 云
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three/webgpu';
import { float, max, mix, positionLocal, pow, uniform } from 'three/tsl';
import { FANTASY_WORLD, RD, SEED, applySettings, effRes, settings, _registerRenderer } from './config';
import { fbm } from './noise';
import { atlasTex } from './atlas';


/* ============================================================
   RENDERER / SCENE
============================================================ */
export const canvas = document.getElementById('game');
// gl2=1 强制 WebGL2（诊断/兼容用）
export const forceGL2 = new URLSearchParams(location.search).get('gl2') === '1';
// —— SMAA 后处理（清晰度增强，设置项默认开启；?smaa=0 关闭 / ?smaa=1 强制）：完全惰性加载 ——
export let smaaEnabled = new URLSearchParams(location.search).get('smaa') === '1' ||
  (settings.smaa !== false && new URLSearchParams(location.search).get('smaa') !== '0');
export function setSmaa(v: boolean) { smaaEnabled = v; settings.smaa = v; }
// WebGPURenderer：WebGPU 不可用时自动回退 WebGL2 后端（NodeMaterial 双后端通用）
// SMAA 启用时关掉 MSAA（后处理路径不会用到画布 MSAA，只白白多 4 倍带宽）；仅当用户关闭 SMAA 时才用 MSAA 补锯齿
export const renderer = new THREE.WebGPURenderer({
  canvas,
  antialias: effRes() < 1.5 && !smaaEnabled,
  powerPreference: 'high-performance',
  forceWebGL: forceGL2,
});
_registerRenderer(renderer);
renderer.setPixelRatio(Math.min(3, effRes()));
renderer.setSize(innerWidth, innerHeight);
if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
const _maxAniso = renderer.capabilities && renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 8;
atlasTex.anisotropy = Math.min(16, _maxAniso);
atlasTex.needsUpdate = true;
applySettings();
export const scene = new THREE.Scene();
export const DAY_TOP = new THREE.Color(FANTASY_WORLD ? 0x356bd8 : 0x3d6fe0);
export const DAY_HOR = new THREE.Color(FANTASY_WORLD ? 0xc4ddf7 : 0xaecdf5);
export const NIGHT_TOP = new THREE.Color(0x020308), NIGHT_HOR = new THREE.Color(0x070b18);
export const SUNSET_HOR = new THREE.Color(0xff8c3a), SUNSET_TOP = new THREE.Color(0x3a4470);
scene.fog = new THREE.Fog(DAY_HOR.clone(), RD * 16 * (FANTASY_WORLD ? 1.38 : 1.15), RD * 16 * 2.3);
export const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 1700);
scene.add(camera);
// 远裁剪面随视距扩展（地平线层覆盖到 2.25×RD，雾在边缘淡出，需留余量）
function syncCameraFar() {
  camera.far = Math.max(1900, RD * 16 * 2.6);
  camera.updateProjectionMatrix();
}
syncCameraFar();
window.__syncCamFar = syncCameraFar;

// —— SMAA 惰性加载（首次渲染前或设置开启时触发）——
export const postProcessing: any = { ready: false };
let _smaaLoading = false;
export function ensureSmaa() {
  if (_smaaLoading || !smaaEnabled) return;
  _smaaLoading = true;
  Promise.all([import('three/tsl'), import('three/addons/tsl/display/SMAANode.js')]).then(([tsl, smaaMod]) => {
    const pp = new (THREE as any).RenderPipeline(renderer);
    const scenePass = tsl.pass(scene, camera);
    pp.outputNode = smaaMod.smaa(scenePass.getTextureNode());
    postProcessing.pp = pp;
    postProcessing.ready = true;
  });
}
ensureSmaa();

// 天空穹顶（TSL 渐变：每帧仅更新 uSkyTop / uSkyHor 两个 uniform，不再 CPU 逐顶点刷色）
// 用 vec3 uniform 直传线性数值，与旧版顶点色路径的数值语义完全一致（不做颜色空间转换）
export const uSkyTop = uniform(new THREE.Vector3(NIGHT_TOP.r, NIGHT_TOP.g, NIGHT_TOP.b));
export const uSkyHor = uniform(new THREE.Vector3(NIGHT_HOR.r, NIGHT_HOR.g, NIGHT_HOR.b));
export let skyGeo, skyWeights, skyColors;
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
  skyMat.colorNode = mix(uSkyHor, uSkyTop, wY);
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);
  window.__sky = sky;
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
  window.__sky.add(pts);
  return pts;
})();
// 方形太阳与月亮（绕世界旋转，与官方一致：6000=正午 18000=午夜）
export const sun = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshBasicMaterial({ color: 0xfff6c9, fog: false }));
sun.renderOrder = -9; scene.add(sun);
export const moon = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({ color: 0xdde6ff, fog: false, transparent: true, opacity: 0.95 }));
moon.renderOrder = -9; scene.add(moon);
export const sunDir = new THREE.Vector3(0, 1, 0); // 每帧按 dayTime 计算
export const _topC = new THREE.Color(), _horC = new THREE.Color(), _grayC = new THREE.Color(0x8a939c);
export const smooth01 = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
// clouds
export let cloudTex;
export const CLOUD_SPAN = 9000;
export const CLOUD_PERIOD = CLOUD_SPAN / 8;
{
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const g = cv.getContext('2d');
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const n = (fbm(x * 0.06, y * 0.06, 3, SEED ^ 777) + 1) / 2;
    const k = (y * 128 + x) * 4;
    const on = n > 0.58;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
    img.data[k + 3] = on ? 190 : 0;
  }
  g.putImageData(img, 0, 0);
  cloudTex = new THREE.CanvasTexture(cv);
  cloudTex.magFilter = cloudTex.minFilter = THREE.NearestFilter;
  cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping;
  cloudTex.repeat.set(8, 8);
}
export const cloudMat = new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, opacity: 0.85, depthWrite: false, fog: false, side: THREE.DoubleSide });
export const clouds = new THREE.Mesh(new THREE.PlaneGeometry(CLOUD_SPAN, CLOUD_SPAN), cloudMat);
clouds.rotation.x = -Math.PI / 2;
clouds.renderOrder = 2;
scene.add(clouds);
