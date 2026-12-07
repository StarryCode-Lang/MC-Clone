/* 地形材质与 TSL shader 边界。
 * 网格调度/几何构建留在 mesher.ts；本模块只创建材质和共享光照 uniform。
 */
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, clamp, float, floor, fract, mix, max, min, normalFlat, normalize, positionLocal, positionView, positionWorld, pow, sin, cos, smoothstep, texture, uniform, uniformArray, uv as uvAttr, vec2, vec3 } from 'three/tsl';
import { atlasTex } from './atlas';
import { ATLAS_COLS, ATLAS_ROWS } from './tileuv';
import { uSunDir } from './render';
import { uLightingQuality, visualQuality } from './lighting_quality';

export const uDayUniform = uniform(new THREE.Color(1, 1, 1));
const _lightArr = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0));
export const uLightsUniform = { value: _lightArr, node: uniformArray(_lightArr, 'vec4') };
export const uTimeUniform = uniform(0);
/** R7-A D198 夜视：生效时把地形最低亮度地板从 0.045 抬到 0.62（官方「light level 15」的近似）。 */
export const uNightVision = uniform(0);
export const uSunVisibility = uniform(1);

const shadeA = attribute('shade') as unknown as ReturnType<typeof vec3>;
const skylA = attribute('skyl') as unknown as ReturnType<typeof vec3>;
const blocklA = attribute('blockl') as unknown as ReturnType<typeof vec3>;

type LightNode = ReturnType<typeof vec3>;

function terrainTorch(blockv: LightNode, dynLights: boolean) {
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
  return torch;
}

/** 写实方向光 + 屏幕导数表面细节 + 高光；经典档在构图期直接返回原路径。 */
function realisticLighting(uvMap: ReturnType<typeof terrainUV>, isWater: boolean, dynLights: boolean) {
  const sky = skylA.mul(uDayUniform);
  const torch = terrainTorch(blocklA, dynLights);
  let base = max(sky, torch);
  base = max(base, mix(vec3(0.045), vec3(0.62), uNightVision));
  base = min(base, vec3(1.22));
  // 经典档不创建方向光、细节采样或 ShadowNode，保持原有材质与帧率路径。
  if (visualQuality === 0) return { light: base, spec: vec3(0.0) };

  const amount = clamp(uLightingQuality.mul(0.45), 0.0, 0.9);
  let n = normalFlat;
  // 均衡档优先守帧：方向光/高光仍生效，但跳过 4 次图集高度采样；电影档才开屏幕导数凹凸。
  if (!isWater && visualQuality === 2) {
    // —— 凹凸高度采样（tile 内归一化，禁止跨 tile 取样）——
    // 旧实现按整格图集偏移 (1/COLS, 1/ROWS) 采左右/上下邻居高度；在 tile 边缘，偏移后的 UV 落到
    // 相邻 tile 的纹理上（跨图块串味），表现为块面边缘脏边/接缝。这里先把图集 UV 还原成
    // 「tile 索引 + tile 内归一化坐标」，在 tile 内做小偏移并 clamp 回 [0,1]，再折回图集 UV。
    const colAtlas = uvMap.x.mul(ATLAS_COLS);
    const rowAtlas = uvMap.y.mul(ATLAS_ROWS);
    const tileCol = floor(colAtlas);
    const tileRow = floor(rowAtlas);
    const lu = fract(colAtlas);
    const lv = fract(rowAtlas);
    const d = float(0.08); // 偏移量（tile 内分数），clamp 后不会越出当前 tile
    const luL = clamp(lu.sub(d), 0.0, 1.0);
    const luR = clamp(lu.add(d), 0.0, 1.0);
    const lvD = clamp(lv.sub(d), 0.0, 1.0);
    const lvU = clamp(lv.add(d), 0.0, 1.0);
    // TSL 复合节点类型在 @types/three 下推断过严；运行时按 vec2 图集 UV 取值。
    const tileUV = (lcx: unknown, lcy: unknown) =>
      vec2(tileCol.add(lcx as never), tileRow.add(lcy as never)).div(vec2(ATLAS_COLS, ATLAS_ROWS));
    const hL = texture(atlasTex, tileUV(luL, lv) as never).rgb.dot(vec3(0.299, 0.587, 0.114));
    const hR = texture(atlasTex, tileUV(luR, lv) as never).rgb.dot(vec3(0.299, 0.587, 0.114));
    const hD = texture(atlasTex, tileUV(lu, lvD) as never).rgb.dot(vec3(0.299, 0.587, 0.114));
    const hU = texture(atlasTex, tileUV(lu, lvU) as never).rgb.dot(vec3(0.299, 0.587, 0.114));
    const dx = positionWorld.dFdx(), dy = positionWorld.dFdy();
    const dhx = hR.sub(hL), dhy = hU.sub(hD);
    // 将高度梯度投到屏幕切线；强度受控，避免像素贴图变成噪点。
    const bump = dx.mul(dhy).sub(dy.mul(dhx)).mul(0.006);
    n = normalize(n.add(bump));
  }
  const l = uSunDir.transformDirection(cameraViewMatrix).normalize();
  const v = positionView.negate().normalize();
  const noL = max(n.dot(l), 0.0);
  const dayGate = smoothstep(-0.08, 0.18, uSunDir.y);
  const sunlight = dayGate.mul(uSunVisibility);
  const directSky = sky.mul(mix(float(0.76), float(0.26).add(noL.mul(1.2)), sunlight));
  const realistic = min(
    max(max(directSky, torch), mix(vec3(0.045), vec3(0.62), uNightVision)),
    vec3(1.25),
  );
  const light = mix(base, realistic, amount);
  // 均衡档去掉高光：Blinn-Phong 的两次 pow（fresnel^5 + 变指数 specular）在 2K 下是每像素固定成本。
  // 2026-12-07 A/B：同一机位、同一路线，均衡档 idle p95 22.3ms → 去掉高光后接近 p95 11.5ms（见
  // PERFORMANCE.md「均衡档高光 A/B」）。电影档保留完整高光，均衡档优先守帧与体素轮廓稳定。
  if (visualQuality === 1) return { light, spec: vec3(0.0) };
  const h = normalize(l.add(v));
  const fresnel = float(0.04).add(pow(float(1.0).sub(max(v.dot(h), 0.0)), 5.0).mul(0.96));
  const exponent = mix(float(72.0), float(12.0), amount);
  const specStrength = mix(float(0.025), float(0.16), amount);
  const spec = vec3(1.0, 0.93, 0.8).mul(pow(max(n.dot(h), 0.0), exponent))
    .mul(fresnel).mul(specStrength).mul(sunlight).mul(skylA).mul(noL);
  return { light, spec };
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

const terrainMaterialRebuilders: Array<() => void> = [];

function makeTerrainMat(opacity: number, transparent: boolean, side: THREE.Side, isWater: boolean, opts: { dynLights: boolean; cellUV: boolean }) {
  const mat = new MeshBasicNodeMaterial();
  mat.transparent = transparent;
  mat.side = side;
  mat.depthWrite = !transparent;
  mat.fog = true;
  const rebuild = () => {
    const uv2 = opts.cellUV ? terrainUV(isWater) : uvAttr();
    const texN = texture(atlasTex, uv2);
    let { light, spec } = realisticLighting(uv2, isWater, opts.dynLights);
    if (isWater) {
      // 保留原有水面波动与太阳窄瓣高光，写实档再叠加菲涅耳/微表面项。
      light = light.mul(float(1.0).add(
        sin(uTimeUniform.mul(2.2).add(positionWorld.x.mul(2.5)).add(positionWorld.z.mul(1.9))).mul(0.06)));
      const viewDir = cameraPosition.sub(positionWorld).normalize();
      const reflectDir = vec3(viewDir.x.mul(-1.0), viewDir.y, viewDir.z.mul(-1.0)).normalize();
      const glint = pow(max(reflectDir.dot(uSunDir), float(0.0)), float(26.0))
        .mul(smoothstep(0, 0.12, uSunDir.y)).mul(uSunVisibility).mul(skylA).mul(0.55);
      light = light.add(vec3(1.0, 0.96, 0.86).mul(glint));
      const wave = sin(positionWorld.x.mul(1.8).add(uTimeUniform.mul(2.4))).mul(0.035)
        .add(cos(positionWorld.z.mul(1.5).add(uTimeUniform.mul(1.8))).mul(0.035));
      mat.positionNode = positionLocal.add(vec3(0.0, wave, 0.0));
    }
    mat.colorNode = texN.rgb.mul(shadeA).mul(light).add(spec);
    mat.opacityNode = texN.a.mul(opacity);
    // @ts-expect-error Three accepts a numeric alpha-test node and converts it with nodeObject at runtime.
    mat.alphaTestNode = 0.5;
    mat.needsUpdate = true;
  };
  terrainMaterialRebuilders.push(rebuild);
  rebuild();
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
  const rebuild = () => {
    const texN = texture(atlasTex, uvAttr());
    const { light, spec } = realisticLighting(uvAttr(), false, false);
    mat.colorNode = texN.rgb.mul(shadeA).mul(light).add(spec);
    mat.needsUpdate = true;
  };
  terrainMaterialRebuilders.push(rebuild);
  rebuild();
  return mat;
})();

if (typeof window !== 'undefined') window.addEventListener('mc-visual-quality', () => {
  // 电影档才创建 ShadowNode；切档必须替换节点图，不能只翻 needsUpdate。
  for (const rebuild of terrainMaterialRebuilders) rebuild();
});
