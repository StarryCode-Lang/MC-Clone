/* 地形材质与 TSL shader 边界。
 * 网格调度/几何构建留在 mesher.ts；本模块只创建材质和共享光照 uniform。
 */
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, clamp, float, fract, mix, max, min, positionLocal, positionWorld, sin, cos, texture, uniform, uniformArray, uv as uvAttr, vec2, vec3 } from 'three/tsl';
import { atlasTex } from './atlas';
import { ATLAS_COLS, ATLAS_ROWS } from './tileuv';

export const uDayUniform = uniform(new THREE.Color(1, 1, 1));
const _lightArr = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0));
export const uLightsUniform = { value: _lightArr, node: uniformArray(_lightArr, 'vec4') };
export const uTimeUniform = uniform(0);
/** R7-A D198 夜视：生效时把地形最低亮度地板从 0.045 抬到 0.62（官方「light level 15」的近似）。 */
export const uNightVision = uniform(0);

const shadeA = attribute('shade');
const skylA = attribute('skyl');
const blocklA = attribute('blockl');

type LightNode = ReturnType<typeof vec3>;

function terrainLight(skyv: LightNode, blockv: LightNode, dynLights: boolean) {
  let torch = vec3(1.0, 0.84, 0.58).mul(blockv);
  if (dynLights) {
    for (let i = 0; i < 8; i++) {
      const L = uLightsUniform.node.element(i);
      // @ts-expect-error @types/three omits vector swizzles on uniformArray elements; TSL provides them at runtime.
      const d = positionWorld.sub(L.xyz).length();
      // @ts-expect-error @types/three omits scalar swizzles on uniformArray elements; TSL provides them at runtime.
      const a = clamp(float(1.0).sub(d.div(L.w.max(1e-4))), 0.0, 1.0);
      torch = torch.add(vec3(1.0, 0.62, 0.30).mul(a.mul(a)));
    }
  }
  let light = max(skyv, torch);
  // D198 夜视：地板按 uNightVision 在 0.045 → 0.62 之间抬升（不改变方块光/天空光本身）
  light = max(light, mix(vec3(0.045), vec3(0.62), uNightVision));
  light = min(light, vec3(1.22));
  return light;
}

function terrainUV(isWater: boolean) {
  const uvCell = uvAttr();
  // @ts-expect-error @types/three does not carry the explicit attribute node type through fluent TSL operations.
  const uvMap = attribute('tileOrigin', 'vec2').add(0.25).add(fract(uvCell).mul(0.5)).div(vec2(ATLAS_COLS, ATLAS_ROWS));
  if (!isWater) return uvMap;
  return uvMap.add(vec2(
    sin(uTimeUniform.mul(1.3).add(positionWorld.x)).mul(0.0012),
    cos(uTimeUniform.mul(1.1).add(positionWorld.z)).mul(0.0012)));
}

function makeTerrainMat(opacity: number, transparent: boolean, side: THREE.Side, isWater: boolean, opts: { dynLights: boolean; cellUV: boolean }) {
  const mat = new MeshBasicNodeMaterial();
  mat.transparent = transparent;
  mat.side = side;
  mat.depthWrite = !transparent;
  mat.fog = true;
  const uv2 = opts.cellUV ? terrainUV(isWater) : uvAttr();
  const texN = texture(atlasTex, uv2);
  // @ts-expect-error @types/three loses the vec3 type of custom attributes; the mesh attributes are defined by mesher.ts.
  let light = terrainLight(skylA.mul(uDayUniform), blocklA, opts.dynLights);
  if (isWater) {
    light = light.mul(float(1.0).add(
      sin(uTimeUniform.mul(2.2).add(positionWorld.x.mul(2.5)).add(positionWorld.z.mul(1.9))).mul(0.06)));
    const wave = sin(positionWorld.x.mul(1.8).add(uTimeUniform.mul(2.4))).mul(0.035)
      .add(cos(positionWorld.z.mul(1.5).add(uTimeUniform.mul(1.8))).mul(0.035));
    mat.positionNode = positionLocal.add(vec3(0.0, wave, 0.0));
  }
  // @ts-expect-error @types/three loses the custom shade attribute type in this valid TSL color expression.
  mat.colorNode = texN.rgb.mul(shadeA).mul(light);
  mat.opacityNode = texN.a.mul(opacity);
  // @ts-expect-error Three accepts a numeric alpha-test node and converts it with nodeObject at runtime.
  mat.alphaTestNode = 0.5;
  return mat;
}

export const matOpaque = makeTerrainMat(1, false, THREE.FrontSide, false, { dynLights: false, cellUV: false });
export const matTerrain = makeTerrainMat(1, false, THREE.FrontSide, false, { dynLights: false, cellUV: true });
export const matWater = makeTerrainMat(0.72, true, THREE.DoubleSide, true, { dynLights: false, cellUV: true });
export const matFarTerrain = makeTerrainMat(1, false, THREE.DoubleSide, false, { dynLights: false, cellUV: false });
export const matHorizon = makeTerrainMat(1, false, THREE.DoubleSide, false, { dynLights: false, cellUV: false });
export const matWaterFar = makeTerrainMat(0.72, true, THREE.DoubleSide, true, { dynLights: false, cellUV: false });
export const matWaterDirect = makeTerrainMat(0.72, true, THREE.DoubleSide, true, { dynLights: false, cellUV: false });

for (const mat of [matFarTerrain, matWaterFar]) {
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 1;
  mat.polygonOffsetUnits = 1;
}
for (const mat of [matHorizon, matWaterDirect]) {
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 2;
  mat.polygonOffsetUnits = 2;
}

/* 家具类小网格材质（箱子开盖等独立于区块贪心网格的动态物件）：
 * 与地形共用图集、光照曲线与昼夜 uniform，几何需自带 shade/skyl/blockl/uv 属性。 */
export const matFurniture = (() => {
  const mat = new MeshBasicNodeMaterial();
  const texN = texture(atlasTex, uvAttr());
  // @ts-expect-error @types/three loses the vec3 type of custom attributes; the mesh attributes are defined by the caller.
  let light = terrainLight(skylA.mul(uDayUniform), blocklA, false);
  // @ts-expect-error @types/three loses the custom shade attribute type in this valid TSL color expression.
  mat.colorNode = texN.rgb.mul(shadeA).mul(light);
  return mat;
})();
