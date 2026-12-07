// 奇偶校验入口（由 tools/checks/structure_parity_check.mjs 通过 rolldown 打包后在 Node 中运行）
// 环境 shim 由打包 banner 注入（在模块求值前执行）
declare const process: any;
import { genChunkData, SPAWN, crystalCenter, citadelCenter, zigguratCenter, continentCenter } from '../../src/worldgen';
import { WORLDGEN_VERSION } from '../../src/config';
const H = 512;
type Center = { x: number; z: number; [field: string]: number };
type Region = { name: string; cx0: number; cz0: number; n: number };
type RegionResult = { name: string; cols: number; hash: string };
function findCenter(centerFn: (rx: number, rz: number) => Center | null, x0: number, z0: number): Center | null {
  for (let rz = z0; rz <= z0 + 24; rz++) for (let rx = x0; rx <= x0 + 24; rx++) {
    const s = centerFn(rx, rz);
    if (s) return s;
  }
  return null;
}
const crystal = findCenter(crystalCenter, Math.floor((SPAWN.x + 200) / 512), Math.floor((SPAWN.z + 200) / 512));
const citadel = findCenter(citadelCenter, Math.floor((SPAWN.x + 300) / 320), Math.floor((SPAWN.z + 300) / 320));
const ziggurat = findCenter(zigguratCenter, Math.floor((SPAWN.x + 250) / 288), Math.floor((SPAWN.z + 250) / 288));
const continent = findCenter(continentCenter, Math.floor((SPAWN.x + 450) / 448), Math.floor((SPAWN.z + 450) / 448));
const regions: Region[] = [
  { name: 'spawn', cx0: Math.floor(SPAWN.x / 16) - 16, cz0: Math.floor(SPAWN.z / 16) - 16, n: 32 },
  crystal ? { name: 'crystal', cx0: Math.floor(crystal.x / 16) - 16, cz0: Math.floor(crystal.z / 16) - 16, n: 32 } : null,
  citadel ? { name: 'citadel', cx0: Math.floor(citadel.x / 16) - 16, cz0: Math.floor(citadel.z / 16) - 16, n: 32 } : null,
  ziggurat ? { name: 'ziggurat', cx0: Math.floor(ziggurat.x / 16) - 16, cz0: Math.floor(ziggurat.z / 16) - 16, n: 32 } : null,
  continent ? { name: 'continent', cx0: Math.floor(continent.x / 16) - 16, cz0: Math.floor(continent.z / 16) - 16, n: 32 } : null,
].filter((region): region is Region => region !== null);
// 分片模式（verify 5 路并行）：只计算指定区域；不带 PARITY_REGION 时全量（单跑语义不变）。
const ONLY_REGION = String(process.env.PARITY_REGION || '');
const selectedRegions = ONLY_REGION ? regions.filter((r) => r.name === ONLY_REGION) : regions;
const results = { seed: process.env.PARITY_SEED || '1337', worldgenVersion: WORLDGEN_VERSION, spawn: SPAWN,
  centers: { crystal: crystal && { x: crystal.x, z: crystal.z }, citadel: citadel && { x: citadel.x, z: citadel.z },
    ziggurat: ziggurat && { x: ziggurat.x, z: ziggurat.z }, continent: continent && { x: continent.x, z: continent.z } }, regions: [] as RegionResult[] };
for (const reg of selectedRegions) {
  let h = 0x811c9dc5, cols = 0;
  for (let cz = reg.cz0; cz < reg.cz0 + reg.n; cz++) for (let cx = reg.cx0; cx < reg.cx0 + reg.n; cx++) {
    const data = genChunkData(cx, cz);
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const wx = cx * 16 + lx, wz = cz * 16 + lz;
      if (((wx % 7) + 7) % 7 !== 0 || ((wz % 7) + 7) % 7 !== 0) continue;
      cols++;
      const base0 = lx + lz * 16;
      for (let y = 0; y < H; y++) {
        h ^= data[base0 + y * 256];
        h = (h * 0x01000193) >>> 0;
      }
    }
  }
  const hash = ('00000000' + h.toString(16)).slice(-8);
  results.regions.push({ name: reg.name, cols, hash });
  console.error('region', reg.name, 'cols', cols, 'hash', hash);
}
globalThis.__PARITY_RESULT = results;
