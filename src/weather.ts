/* 我的世界 — 网页版
 * 天气系统（晴 / 雾 / 阴 / 雨 / 雪）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { FANTASY_WORLD, RD, T, muted, reducedMotion } from './config';
import { camera, scene } from './render';
import { showToast } from './creative';


/* ============================================================
   天气：晴 / 多云 / 雾 / 大雾 / 阴 / 雨 / 雪
============================================================ */
export type WeatherName = 'sunny' | 'cloudy' | 'fog' | 'heavyfog' | 'overcast' | 'rain' | 'snow';
type WeatherState = { fogN: number; fogF: number; cloudO: number; dim: number; rain: number; snow: number; gray: number };
export let weather: WeatherName = 'sunny', weatherT = 40;
const clearFogNear = () => RD * 16 * (FANTASY_WORLD ? 1.38 : 1.15);
const clearFogFar = () => RD * 16 * 2.3;
export const wCur: WeatherState = { fogN: clearFogNear(), fogF: clearFogFar(), cloudO: FANTASY_WORLD ? 0.72 : 0.85, dim: 1, rain: 0, snow: 0, gray: 0 };
export function weatherTarget(w: string): WeatherState {
  switch (w) {
    case 'cloudy': return { fogN: RD * 16 * (FANTASY_WORLD ? 1.18 : 1.05), fogF: RD * 16 * 2.05, cloudO: 0.95, dim: 0.9, rain: 0, snow: 0, gray: 0.3 };
    case 'fog': return { fogN: 10, fogF: 60, cloudO: 0.9, dim: 0.85, rain: 0, snow: 0, gray: 0.55 };
    case 'heavyfog': return { fogN: 2, fogF: 26, cloudO: 0.95, dim: 0.8, rain: 0, snow: 0, gray: 0.75 };
    case 'overcast': return { fogN: RD * 16 * 0.9, fogF: RD * 16 * 1.75, cloudO: 1, dim: 0.72, rain: 0, snow: 0, gray: 0.55 };
    case 'rain': return { fogN: RD * 16 * 0.8, fogF: RD * 16 * 1.5, cloudO: 1, dim: 0.66, rain: 1, snow: 0, gray: 0.55 };
    case 'snow': return { fogN: RD * 16 * 0.85, fogF: RD * 16 * 1.55, cloudO: 1, dim: 0.82, rain: 0, snow: 1, gray: 0.5 };
    default: return { fogN: clearFogNear(), fogF: clearFogFar(), cloudO: FANTASY_WORLD ? 0.68 : 0.8, dim: 1, rain: 0, snow: 0, gray: 0 }; // 晴天：淡出只发生在地平线层边缘
  }
}
export function updateWeather(dt: number) {
  weatherT -= dt;
  if (weatherT <= 0) {
    const r = Math.random();
    weather = r < 0.42 ? 'sunny' : r < 0.56 ? 'cloudy' : r < 0.78 ? 'overcast' : r < 0.91 ? 'rain' : 'snow'; // 起雾不再单独出现，只保留 ?weather=fog 调试入口
    weatherT = 50 + Math.random() * 110;
    showToast(T('w' + weather[0].toUpperCase() + weather.slice(1)));
  }
  const tg = weatherTarget(weather);
  const k = Math.min(1, dt * 0.5);
  for (const key of ['fogN', 'fogF', 'cloudO', 'dim', 'rain', 'snow', 'gray'] as Array<keyof WeatherState>) wCur[key] += (tg[key] - wCur[key]) * k;
}
// 降水粒子：雨 = 竖线段，雪 = 点状雪花（绕相机循环下落）
const snowGeo = new THREE.BufferGeometry();
{
  const p = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) {
    p[i * 3] = (Math.random() - 0.5) * 44;
    p[i * 3 + 1] = Math.random() * 26;
    p[i * 3 + 2] = (Math.random() - 0.5) * 44;
  }
  snowGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
}
const snowPts = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.13, transparent: true, opacity: 0.9 }));
snowPts.visible = false;
scene.add(snowPts);
const RN = 700;        // 雨线全量（减弱动效时按 drawRange 只更新/绘制前 RN_RM 条）
const RN_RM = 240;     // 减弱动效（无障碍）雨线数
const SNOW_N = 300;    // 雪花全量
const SNOW_RM = 100;   // 减弱动效（无障碍）雪花数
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
let rainGain: GainNode | null = null;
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
  if (rainGain) rainGain.gain.value = muted ? 0 : wCur.rain * 0.13;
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
    }
    rainGeo.attributes.position.needsUpdate = true;
    rainLines.position.copy(camera.position);
    rainLines.material.opacity = active * 0.62;
  }
  if (snowPts.visible) {
    const arr = snowGeo.attributes.position.array;
    for (let i = 0; i < snowN; i++) {
      arr[i * 3 + 1] -= 1.6 * dt * (0.8 + (i % 5) * 0.1);
      arr[i * 3] += Math.sin(now * 2 + i) * 0.4 * dt;
      if (arr[i * 3 + 1] < -5) {
        arr[i * 3 + 1] = 20 + Math.random() * 6;
        arr[i * 3] = (Math.random() - 0.5) * 44;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 44;
      }
    }
    snowGeo.attributes.position.needsUpdate = true;
    snowPts.position.copy(camera.position);
    snowPts.material.opacity = active * 0.9;
  }
}

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setWeather(v: string) { weather = v as WeatherName; }
export function _setWeatherT(v: number) { weatherT = v; }
