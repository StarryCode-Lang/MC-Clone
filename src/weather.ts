/* 我的世界 — 网页版
 * 天气系统（晴 / 雾 / 阴 / 雨 / 雪）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { RD, T, muted } from './config';
import { camera, scene } from './render';
import { showToast } from './creative';


/* ============================================================
   天气：晴 / 多云 / 雾 / 大雾 / 阴 / 雨 / 雪
============================================================ */
export let weather = 'sunny', weatherT = 40;
export const wCur = { fogN: RD * 16 * 1.1, fogF: RD * 16 * 2.05, cloudO: 0.85, dim: 1, rain: 0, snow: 0, gray: 0 };
export function weatherTarget(w) {
  switch (w) {
    case 'cloudy': return { fogN: RD * 16 * 1.0, fogF: RD * 16 * 1.85, cloudO: 0.95, dim: 0.9, rain: 0, snow: 0, gray: 0.3 };
    case 'fog': return { fogN: 10, fogF: 60, cloudO: 0.9, dim: 0.85, rain: 0, snow: 0, gray: 0.55 };
    case 'heavyfog': return { fogN: 2, fogF: 26, cloudO: 0.95, dim: 0.8, rain: 0, snow: 0, gray: 0.75 };
    case 'overcast': return { fogN: RD * 16 * 0.85, fogF: RD * 16 * 1.65, cloudO: 1, dim: 0.72, rain: 0, snow: 0, gray: 0.55 };
    case 'rain': return { fogN: RD * 16 * 0.75, fogF: RD * 16 * 1.45, cloudO: 1, dim: 0.66, rain: 1, snow: 0, gray: 0.55 };
    case 'snow': return { fogN: RD * 16 * 0.8, fogF: RD * 16 * 1.5, cloudO: 1, dim: 0.82, rain: 0, snow: 1, gray: 0.5 };
    default: return { fogN: RD * 16 * 1.1, fogF: RD * 16 * 2.05, cloudO: 0.8, dim: 1, rain: 0, snow: 0, gray: 0 }; // 晴天：淡出只发生在地平线层边缘
  }
}
export function updateWeather(dt) {
  weatherT -= dt;
  if (weatherT <= 0) {
    const r = Math.random();
    weather = r < 0.42 ? 'sunny' : r < 0.56 ? 'cloudy' : r < 0.78 ? 'overcast' : r < 0.91 ? 'rain' : 'snow'; // 起雾不再单独出现，只保留 ?weather=fog 调试入口
    weatherT = 50 + Math.random() * 110;
    showToast(T('w' + weather[0].toUpperCase() + weather.slice(1)));
  }
  const tg = weatherTarget(weather);
  const k = Math.min(1, dt * 0.5);
  for (const key of ['fogN', 'fogF', 'cloudO', 'dim', 'rain', 'snow', 'gray']) wCur[key] += (tg[key] - wCur[key]) * k;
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
const RN = 700;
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
let rainGain = null;
export function updatePrecip(dt, now) {
  const active = Math.max(wCur.rain, wCur.snow);
  const isRain = wCur.rain >= wCur.snow;
  rainLines.visible = active > 0.03 && isRain;
  snowPts.visible = active > 0.03 && !isRain;
  if (rainGain) rainGain.gain.value = muted ? 0 : wCur.rain * 0.13;
  if (rainLines.visible) {
    const arr = rainGeo.attributes.position.array;
    for (let i = 0; i < RN; i++) {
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
    for (let i = 0; i < 300; i++) {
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
export function _setWeather(v: any) { weather = v; }
export function _setWeatherT(v: any) { weatherT = v; }
