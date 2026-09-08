/* 我的世界 — 第三人称 Steve 模型
 * 角色模型独立于地图绘制；手持物模型由调用方注入，避免地图/背包循环依赖。
 */
import * as THREE from 'three';
import { WALK, attackT, camMode, curBright, dead, fpFallback, hurtT, walkPhase } from './config';
import { scene } from './render';
import { player } from './player';

export interface HeldModels {
  heldGroup: THREE.Group;
  heldItemModel: THREE.Object3D | null;
  handItemModel: THREE.Object3D | null;
}

const steveGroup = new THREE.Group();
const steveMats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }> = [];
const SKIN = '#c8946c', HAIR = '#3b2a1a', SHIRT = '#00a2a2', PANTS = '#3f3fa0', SHOE = '#44446a';

function steveTex(w: number, h: number, painter: (g: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d')!;
  painter(g);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

function steveBox(parent: THREE.Group, w: number, h: number, d: number, color: THREE.ColorRepresentation, x: number, y: number, z: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
  steveMats.push({ mat: m.material, base: new THREE.Color(color) });
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

const faceTex = steveTex(8, 8, g => {
  const px = (x: number, y: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    let c = SKIN;
    if (y < 2 || (y === 2 && (x === 0 || x === 7))) c = HAIR;
    if (y === 4) c = (x === 1 || x === 6) ? '#ffffff' : (x === 2 || x === 5) ? '#4a3fa8' : c;
    if (y === 5 && (x === 3 || x === 4)) c = '#a8785a';
    if (y === 6 && (x === 3 || x === 4)) c = '#8a5a4a';
    px(x, y, c);
  }
});
const bodyTex = steveTex(8, 12, g => {
  for (let y = 0; y < 12; y++) for (let x = 0; x < 8; x++) {
    let c = SHIRT;
    if (y === 0 && (x === 3 || x === 4)) c = SKIN;
    if (y === 1) c = '#008f8f';
    if (y >= 10) c = '#008a8a';
    g.fillStyle = c; g.fillRect(x, y, 1, 1);
  }
});

const legL = new THREE.Group(), legR = new THREE.Group();
legL.position.set(-0.125, 0.75, 0); legR.position.set(0.125, 0.75, 0);
steveBox(legL, 0.25, 0.6, 0.25, PANTS, 0, -0.3, 0);
steveBox(legL, 0.26, 0.16, 0.27, SHOE, 0, -0.67, 0.01);
steveBox(legR, 0.25, 0.6, 0.25, PANTS, 0, -0.3, 0);
steveBox(legR, 0.26, 0.16, 0.27, SHOE, 0, -0.67, 0.01);
steveGroup.add(legL); steveGroup.add(legR);
{
  const bodyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.75, 0.25),
    [
      new THREE.MeshBasicMaterial({ color: SHIRT }), new THREE.MeshBasicMaterial({ color: SHIRT }),
      new THREE.MeshBasicMaterial({ color: SHIRT }), new THREE.MeshBasicMaterial({ color: SHIRT }),
      new THREE.MeshBasicMaterial({ color: SHIRT }), new THREE.MeshBasicMaterial({ map: bodyTex }),
    ]
  );
  bodyMesh.material.forEach(m => steveMats.push({ mat: m, base: new THREE.Color(m.color ? m.color.getHex() : 0xffffff) }));
  bodyMesh.position.set(0, 1.125, 0);
  steveGroup.add(bodyMesh);
}
export const armL = new THREE.Group(), armR = new THREE.Group();
armL.position.set(-0.375, 1.425, 0); armR.position.set(0.375, 1.425, 0);
for (const arm of [armL, armR]) {
  steveBox(arm, 0.25, 0.55, 0.25, SKIN, 0, -0.28, 0);
  steveBox(arm, 0.26, 0.2, 0.26, SHIRT, 0, -0.06, 0);
  steveBox(arm, 0.24, 0.12, 0.24, '#b5845e', 0, -0.62, 0);
}
steveGroup.add(armL); steveGroup.add(armR);
export const headPivot = new THREE.Group();
headPivot.position.set(0, 1.5, 0);
steveBox(headPivot, 0.5, 0.5, 0.5, SKIN, 0, 0.25, 0);
steveBox(headPivot, 0.52, 0.14, 0.52, HAIR, 0, 0.44, 0);
steveBox(headPivot, 0.52, 0.3, 0.1, HAIR, 0, 0.28, 0.24);
{
  const faceMat = new THREE.MeshBasicMaterial({ map: faceTex });
  steveMats.push({ mat: faceMat, base: new THREE.Color(0xffffff) });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), faceMat);
  face.position.set(0, 0.25, -0.253);
  headPivot.add(face);
}
steveGroup.add(headPivot);
steveGroup.scale.setScalar(1.12);
steveGroup.visible = false;
scene.add(steveGroup);

export function updateSteve(_dt: number, held: HeldModels) {
  const hb = Math.max(0.35, Math.min(1, curBright * 1.15));
  const heldItemModel = held.heldItemModel as THREE.Mesh | null;
  const handItemModel = held.handItemModel as THREE.Mesh | null;
  if (heldItemModel?.material instanceof THREE.MeshBasicMaterial) heldItemModel.material.color.setScalar(hb);
  if (handItemModel?.material instanceof THREE.MeshBasicMaterial) handItemModel.material.color.setScalar(hb);
  steveGroup.visible = camMode !== 0 && !fpFallback && !dead;
  held.heldGroup.visible = camMode === 0 || fpFallback;
  if (!steveGroup.visible) return;
  steveGroup.position.copy(player.pos);
  steveGroup.rotation.y = player.yaw;
  const hsp = Math.hypot(player.vel.x, player.vel.z);
  const swing = (player.onGround && hsp > 0.4 ? Math.sin(walkPhase) : 0) * 0.75 * Math.min(1, hsp / WALK);
  armL.rotation.x = swing;
  armR.rotation.x = -swing - (attackT > 0 ? Math.sin((attackT / 0.3) * Math.PI) * 1.7 : 0);
  legL.rotation.x = -swing;
  legR.rotation.x = swing;
  headPivot.rotation.x = -player.pitch * 0.85;
  const red = new THREE.Color(1, 0.15, 0.15);
  for (const s of steveMats) {
    s.mat.color.copy(s.base).multiplyScalar(Math.max(0.3, curBright));
    if (hurtT > 0) s.mat.color.lerp(red, 0.55);
  }
}
