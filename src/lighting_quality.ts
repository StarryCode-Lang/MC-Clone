/* 写实光影的唯一档位来源；材质与后处理共享同一 uniform，切档不重建区块几何。 */
import { uniform } from 'three/tsl';
import { params, settings } from './config';

export type VisualQuality = 0 | 1 | 2;

function initialQuality(): VisualQuality {
  const requested = Number.parseInt(params.get('quality') || '', 10);
  if (requested === 0 || requested === 1 || requested === 2) return requested;
  return settings.visuals;
}

export let visualQuality = initialQuality();
export const uLightingQuality = uniform(visualQuality);

export function visualFeatures(quality = visualQuality) {
  return {
    directionalLighting: quality >= 1,
    surfaceDetail: quality >= 1,
    ambientOcclusion: quality >= 1,
    bloom: quality >= 1,
    screenSpaceReflections: quality === 2,
    // three r185 ShadowNode 与自定义 TSL 材质组合不稳定；用 GTAO 接触阴影替代几何阴影贴图。
    directionalShadows: false,
    toneMapping: quality >= 1,
  };
}

export function applyVisualQuality(quality: VisualQuality): void {
  visualQuality = quality;
  settings.visuals = quality;
  uLightingQuality.value = quality;
}
