/* 我的世界 — 网页版
 * 天气系统（晴 / 雾 / 阴 / 雨 / 雪）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { EYE, FANTASY_WORLD, RD, SEA, T, reducedMotion } from './config';
import { biomeAt } from './worldgen';
import { getBlock, setBlock } from './world';
import { AIR, ICE, SNOW_LAYER, SOLID, WATER } from './blocks';
import { player } from './player';
import { camera, scene } from './render';
import { showToast } from './creative';
import { setRainAmbient } from './audio';


/* ============================================================
   天气：晴 / 多云 / 雾 / 大雾 / 阴 / 雨 / 雪
============================================================ */
export type WeatherName = 'sunny' | 'cloudy' | 'fog' | 'heavyfog' | 'overcast' | 'rain' | 'thunder' | 'snow';
type WeatherState = { fogN: number; fogF: number; cloudO: number; dim: number; rain: number; snow: number; gray: number };
export let weather: WeatherName = 'sunny', weatherT = 40;
/* 晴天能见度按人眼大气透视重新定标：近雾起点 1.15×RD → 1.65×RD、全雾 2.3×RD → 2.85×RD。
 * 旧值在 2K 下从 294 格就开始把中景混成天空色，观感就是「远处一片灰、看得近」；
 * 新值让 294 格处几乎无衰减、690 格左右才淡出到天空色（地平线层同步覆盖到 2.85×RD）。
 * 坏天气（雨/雷/雾/雪）仍保留近距离压制，不影响氛围与生存可读性。 */
const clearFogNear = () => RD * 16 * (FANTASY_WORLD ? 1.8 : 1.65);
const clearFogFar = () => RD * 16 * (FANTASY_WORLD ? 3.0 : 2.85);
export const wCur: WeatherState = { fogN: clearFogNear(), fogF: clearFogFar(), cloudO: FANTASY_WORLD ? 0.72 : 0.85, dim: 1, rain: 0, snow: 0, gray: 0 };
/* 天气目标状态只由 (天气名, 视距) 决定，两种输入都极少变化。
   这里做记忆化：每帧的插值循环复用同一目标对象，不再分配。 */
const WEATHER_KEYS = ['fogN', 'fogF', 'cloudO', 'dim', 'rain', 'snow', 'gray'] as const;
const targetCache = new Map<string, WeatherState>();
export function weatherTarget(w: string): WeatherState {
  const ck = w + ':' + RD;
  const hit = targetCache.get(ck);
  if (hit) return hit;
  const tg = computeWeatherTarget(w);
  targetCache.set(ck, tg);
  return tg;
}
function computeWeatherTarget(w: string): WeatherState {
  switch (w) {
    case 'cloudy': return { fogN: RD * 16 * (FANTASY_WORLD ? 1.6 : 1.55), fogF: RD * 16 * 2.6, cloudO: 0.95, dim: 0.9, rain: 0, snow: 0, gray: 0.3 };
    case 'fog': return { fogN: 10, fogF: 60, cloudO: 0.9, dim: 0.85, rain: 0, snow: 0, gray: 0.55 };
    case 'heavyfog': return { fogN: 2, fogF: 26, cloudO: 0.95, dim: 0.8, rain: 0, snow: 0, gray: 0.75 };
    case 'overcast': return { fogN: RD * 16 * 1.4, fogF: RD * 16 * 2.2, cloudO: 1, dim: 0.72, rain: 0, snow: 0, gray: 0.55 };
    case 'rain': return { fogN: RD * 16 * 1.25, fogF: RD * 16 * 1.9, cloudO: 1, dim: 0.66, rain: 1, snow: 0, gray: 0.55 };
    // 第16波：雷暴是独立天气态（降雨 + 更暗天光 + 高频落雷；官方 Thunderstorm）。
    case 'thunder': return { fogN: RD * 16 * 1.1, fogF: RD * 16 * 1.7, cloudO: 1, dim: 0.52, rain: 1, snow: 0, gray: 0.74 };
    case 'snow': return { fogN: RD * 16 * 1.3, fogF: RD * 16 * 2.0, cloudO: 1, dim: 0.82, rain: 0, snow: 1, gray: 0.5 };
    default: return { fogN: clearFogNear(), fogF: clearFogFar(), cloudO: FANTASY_WORLD ? 0.68 : 0.8, dim: 1, rain: 0, snow: 0, gray: 0 }; // 晴天：淡出只发生在地平线层边缘
  }
}
export function updateWeather(dt: number) {
  weatherT -= dt;
  if (weatherT <= 0) {
    const r = Math.random();
    weather = r < 0.42 ? 'sunny' : r < 0.56 ? 'cloudy' : r < 0.78 ? 'overcast' : r < 0.88 ? 'rain' : r < 0.94 ? 'thunder' : 'snow'; // 第16波：雷暴独立态；起雾不再单独出现，只保留 ?weather=fog 调试入口
    weatherT = 50 + Math.random() * 110;
    showToast(T('w' + weather[0].toUpperCase() + weather.slice(1)));
  }
  // D242 官方：雪原群系雨→雪（无沙漠群系，仅做雪原门禁）
  let wEff = weather;
  if (weather === 'rain' || weather === 'thunder') {
    const bio = biomeAt(Math.floor(player.pos.x), Math.floor(player.pos.z));
    if (bio === 'snow') wEff = 'snow'; // 官方：雪原降水以雪呈现（雷暴亦然）
  }
  const tg = weatherTarget(wEff);
  const k = Math.min(1, dt * 0.5);
  for (const key of WEATHER_KEYS) wCur[key] += (tg[key] - wCur[key]) * k;
  updateSnowIce(dt, wEff === 'snow');
}

/* —— R10-H D301 雪/冰物理（官方 random tick 冻结/积雪的采样近似）——
 * 雪天（雪原群系）：每 0.5s 采样玩家 24 格内 3 列 —— 水面结冰（上邻空气）、
 * 实心顶面积雪层；非雪天：冰融化 / 雪层消融（官方 melted by light 的粗化）。 —— */
let snowIceAcc = 0;
function updateSnowIce(dt: number, snowing: boolean) {
  snowIceAcc += dt;
  if (snowIceAcc < 0.5) return;
  snowIceAcc = 0;
  const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z);
  for (let i = 0; i < 3; i++) {
    const x = px + ((Math.random() * 49) | 0) - 24, z = pz + ((Math.random() * 49) | 0) - 24;
    // 表面高度：自 SEA+8 向下找第一个非空气（地表近似；地下不处理）
    let y = SEA + 8;
    while (y > 1 && getBlock(x, y, z) === AIR) y--;
    const t = getBlock(x, y, z);
    if (snowing) {
      if (t === WATER && getBlock(x, y + 1, z) === AIR) setBlock(x, y, z, ICE);           // 水面结冰
      else if (SOLID[t] && t !== ICE && getBlock(x, y + 1, z) === AIR && Math.random() < 0.4) setBlock(x, y + 1, z, SNOW_LAYER); // 积雪
    } else if (t === ICE && Math.random() < 0.25) setBlock(x, y, z, WATER);                 // 冰融化
    else if (t === AIR && getBlock(x, y - 1, z) !== AIR && biomeAt(x, z) !== 'snow' && Math.random() < 0.2) setBlock(x, y, z, AIR); // 雪层消融（占位清点）
  }
}
// 降水粒子：雨 = 竖线段，雪 = 点状雪花（绕相机循环下落）
const RN = 700;        // 雨线全量（减弱动效时按 drawRange 只更新/绘制前 RN_RM 条）
const RN_RM = 240;     // 减弱动效（无障碍）雨线数
const SNOW_N = 300;    // 雪花全量
const SNOW_RM = 100;   // 减弱动效（无障碍）雪花数
const PRECIP_PARK_Y = -1e5; // 被遮挡粒子的停放高度（远在所有远裁剪面之外，不产生片元）
const snowGeo = new THREE.BufferGeometry();
const snowY = new Float32Array(SNOW_N); // 雪花逻辑高度（渲染位置可能被停放到 PRECIP_PARK_Y）
{
  const p = new Float32Array(SNOW_N * 3);
  for (let i = 0; i < SNOW_N; i++) {
    p[i * 3] = (Math.random() - 0.5) * 44;
    p[i * 3 + 1] = Math.random() * 26;
    p[i * 3 + 2] = (Math.random() - 0.5) * 44;
    snowY[i] = p[i * 3 + 1];
  }
  snowGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
}
const snowPts = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.13, transparent: true, opacity: 0.9 }));
snowPts.visible = false;
scene.add(snowPts);
const rainGeo = new THREE.BufferGeometry();
{
  const p = new Float32Array(RN * 6);
  for (let i = 0; i < RN; i++) {
    const x = (Math.random() - 0.5) * 44, y = Math.random() * 26, z = (Math.random() - 0.5) * 44;
    p[i * 6] = x; p[i * 6 + 1] = y; p[i * 6 + 2] = z;
    p[i * 6 + 3] = x; p[i * 6 + 4] = y + 0.6; p[i * 6 + 5] = z;
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
}
const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x5a7caa, transparent: true, opacity: 0.62 }));
rainLines.visible = false;
scene.add(rainLines);
/* —— 降水遮挡（官方 Rain：完整方块／玻璃／树叶／门／栅栏阻挡，植物／作物／火把／地毯不阻挡）——
 * 本项目按「列最高非空气方块」（chunk.tops）近似：屋顶、树叶、玻璃都能挡住雨雪；
 * 顶部是植物时仍按阻挡处理，误差仅限植物所在那 1 格（已写入未宣称清单）。
 * 每帧只取相机周围 5×5 区块的 tops 表，700 条雨线 + 300 片雪花共享这 25 次查表。 */
const TOPS_SPAN = 2;
const TOPS_W = TOPS_SPAN * 2 + 1;
const topsCache: Array<Int16Array | null> = new Array(TOPS_W * TOPS_W).fill(null);
let topsBaseCx = 0, topsBaseCz = 0;
type TopsSource = (cx: number, cz: number) => Int16Array | null;
let topsSource: TopsSource | null = null;
/** 由 main 注入 world.columnTops（避免 weather → world → crops → weather 的模块环） */
export function setColumnTopSource(fn: TopsSource) { topsSource = fn; }
/* 降水锚点（玩家眼位）：相机在无头环境可能不跟随玩家（渲染未就绪时主循环提前返回），
 * 遮挡判定必须用真实眼位，否则「屋内不下雨」会以错误位置判定。
 * 由 main 注入 () => player.pos（避免 weather → player → crops → weather 的模块环）。 */
const vp = { x: 0, y: 0, z: 0 };
let vpSource: (() => { x: number; y: number; z: number }) | null = null;
export function setPrecipViewpointSource(fn: () => { x: number; y: number; z: number }) { vpSource = fn; }
function precipOrigin() {
  if (!vpSource) return camera.position;
  const p = vpSource();
  vp.x = p.x; vp.y = p.y + EYE; vp.z = p.z;
  return vp;
}
export const precipStats = { visible: 0, hidden: 0, sheltered: false };
/** 该列最高方块是否挡住了世界坐标 worldY 处的降水；columnTop < 0 表示该列未加载 = 露天 */
export function precipBlocked(columnTop: number, worldY: number): boolean {
  return columnTop >= 0 && worldY < columnTop + 1;
}
function refreshTops(cx: number, cz: number) {
  topsBaseCx = cx; topsBaseCz = cz;
  if (!topsSource) return;
  for (let dz = -TOPS_SPAN; dz <= TOPS_SPAN; dz++) {
    for (let dx = -TOPS_SPAN; dx <= TOPS_SPAN; dx++) {
      topsCache[(dz + TOPS_SPAN) * TOPS_W + (dx + TOPS_SPAN)] = topsSource(cx + dx, cz + dz);
    }
  }
}
/** 该列最高非空气方块（未加载/超出相机 5×5 范围返回 -1）；供遮挡判定与测试 */
export function columnTopAt(x: number, z: number): number {
  if (!topsSource) return -1;
  const ix = (x >> 4) - topsBaseCx + TOPS_SPAN, iz = (z >> 4) - topsBaseCz + TOPS_SPAN;
  if (ix < 0 || ix >= TOPS_W || iz < 0 || iz >= TOPS_W) return -1;
  const t = topsCache[iz * TOPS_W + ix];
  return t ? t[(x & 15) + (z & 15) * 16] : -1;
}
export function updatePrecip(dt: number, now: number) {
  const active = Math.max(wCur.rain, wCur.snow);
  const isRain = wCur.rain >= wCur.snow;
  // 减弱动效（无障碍）：按 drawRange 缩减粒子数量（缓冲区仍按全量分配，切换设置即时生效）
  const rm = reducedMotion();
  const rainN = rm ? RN_RM : RN, snowN = rm ? SNOW_RM : SNOW_N;
  rainGeo.setDrawRange(0, rainN * 2); // LineSegments：每条雨线 2 顶点
  snowGeo.setDrawRange(0, snowN);
  rainLines.visible = active > 0.03 && isRain;
  snowPts.visible = active > 0.03 && !isRain;
  const cam = precipOrigin();
  // 晴天不做列查询（无降水时遮挡判定没有意义）；开始降水的那一帧会立即刷新
  if (active > 0.03) refreshTops(Math.floor(cam.x) >> 4, Math.floor(cam.z) >> 4);
  // 眼位以上是否有方块遮挡（室内判定）：雨声改用更闷、更轻的「头顶雨声」
  const eyeTop = columnTopAt(Math.floor(cam.x), Math.floor(cam.z));
  const sheltered = eyeTop >= 0 && eyeTop + 1 > cam.y - 0.2;
  precipStats.sheltered = sheltered;
  precipStats.visible = 0; precipStats.hidden = 0;
  setRainAmbient(wCur.rain, sheltered); // R60：室内增益衰减（×0.4）收进 setRainAmbient（audio.ts）
  if (rainLines.visible) {
    const arr = rainGeo.attributes.position.array;
    for (let i = 0; i < rainN; i++) {
      const k = i * 6;
      const fall = 24 * dt * (0.8 + (i % 5) * 0.1);
      arr[k + 1] -= fall; arr[k + 4] -= fall;
      if (arr[k + 1] < -5) {
        const x = (Math.random() - 0.5) * 44, y = 20 + Math.random() * 6, z = (Math.random() - 0.5) * 44;
        arr[k] = x; arr[k + 1] = y; arr[k + 2] = z;
        arr[k + 3] = x; arr[k + 4] = y + 0.6; arr[k + 5] = z;
      }
      // 被屋顶/树叶挡住：把线段两端收成同一点（零长度线段不产生片元），逻辑高度保留在两端
      if (precipBlocked(columnTopAt(Math.floor(cam.x + arr[k]), Math.floor(cam.z + arr[k + 2])), cam.y + arr[k + 1])) {
        arr[k + 3] = arr[k]; arr[k + 4] = arr[k + 1]; arr[k + 5] = arr[k + 2];
        precipStats.hidden++;
      } else {
        arr[k + 4] = arr[k + 1] + 0.6;
        precipStats.visible++;
      }
    }
    rainGeo.attributes.position.needsUpdate = true;
    rainLines.position.copy(cam);
    rainLines.material.opacity = active * 0.62;
  }
  if (snowPts.visible) {
    const arr = snowGeo.attributes.position.array;
    for (let i = 0; i < snowN; i++) {
      snowY[i] -= 1.6 * dt * (0.8 + (i % 5) * 0.1);
      arr[i * 3] += Math.sin(now * 2 + i) * 0.4 * dt;
      if (snowY[i] < -5) {
        snowY[i] = 20 + Math.random() * 6;
        arr[i * 3] = (Math.random() - 0.5) * 44;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 44;
      }
      // 雪花是点图元：遮挡时停放到远裁剪面之外，逻辑高度留在 snowY
      if (precipBlocked(columnTopAt(Math.floor(cam.x + arr[i * 3]), Math.floor(cam.z + arr[i * 3 + 2])), cam.y + snowY[i])) {
        arr[i * 3 + 1] = PRECIP_PARK_Y;
        precipStats.hidden++;
      } else {
        arr[i * 3 + 1] = snowY[i];
        precipStats.visible++;
      }
    }
    snowGeo.attributes.position.needsUpdate = true;
    snowPts.position.copy(cam);
    snowPts.material.opacity = active * 0.9;
  }
}

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setWeather(v: string) { weather = v as WeatherName; }
export function _setWeatherT(v: number) { weatherT = v; }
