import * as THREE from 'three';
import { SKIN_SIZE, LAYOUT, OVERLAY_ORIGIN, faceRects, partBox } from './skin.js';

/**
 * 生成一个“皮肤盒子”几何体：
 * 每个面按皮肤纹理中的矩形区域设置 UV，因此可以直接用射线命中点的 uv 换算像素坐标。
 * 面顺序：[front, back, right, left, top, bottom]
 */
function boxGeometry(w, h, d, rects) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;

  const faces = [
    [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]], // front +Z
    [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]], // back -Z
    [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]], // right +X
    [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]], // left -X
    [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]], // top +Y
    [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]], // bottom -Y
  ];

  faces.forEach((verts, fi) => {
    const r = rects[fi];
    const u0 = r.x / SKIN_SIZE;
    const u1 = (r.x + r.w) / SKIN_SIZE;
    const v1 = 1 - r.y / SKIN_SIZE;
    const v0 = 1 - (r.y + r.h) / SKIN_SIZE;
    const base = positions.length / 3;
    verts.forEach((v) => positions.push(v[0], v[1], v[2]));
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const PART_SPECS = [
  { id: 'head', y: 12 },
  { id: 'torso', y: 2 },
  { id: 'rArm', y: 2, side: -1 },
  { id: 'lArm', y: 2, side: 1 },
  { id: 'rLeg', y: -10, x: -2 },
  { id: 'lLeg', y: -10, x: 2 },
];

export class SkinModel {
  constructor({ texture }) {
    this.group = new THREE.Group();
    this.texture = texture;
    this.modelType = 'classic';
    this.parts = new Map();

    this.baseMaterial = new THREE.MeshLambertMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.02,
    });
    this.overlayMaterial = new THREE.MeshLambertMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.build('classic');
  }

  /** 画布尺寸变化后，用一个全新的贴图对象强制重新上传 */
  setTexture(tex) {
    this.texture = tex;
    this.baseMaterial.map = tex;
    this.overlayMaterial.map = tex;
    this.baseMaterial.needsUpdate = true;
    this.overlayMaterial.needsUpdate = true;
  }

  dispose() {
    for (const part of this.parts.values()) {
      part.base.geometry.dispose();
      part.overlay.geometry.dispose();
    }
    this.parts.clear();
    while (this.group.children.length) this.group.remove(this.group.children[0]);
  }

  build(modelType) {
    this.modelType = modelType;
    this.dispose();

    for (const spec of PART_SPECS) {
      const box = partBox(spec.id, modelType, 'base');
      const overlayBox = partBox(spec.id, modelType, 'overlay');

      const group = new THREE.Group();
      const isSlimArm = modelType === 'slim' && (spec.id === 'rArm' || spec.id === 'lArm');
      const armWidth = isSlimArm ? 3 : 4;
      let x = spec.x ?? 0;
      if (spec.side === -1) x = -(4 + armWidth / 2);
      if (spec.side === 1) x = 4 + armWidth / 2;
      const y = spec.y;

      const baseGeo = boxGeometry(box.w, box.h, box.d, faceRects(box));
      const base = new THREE.Mesh(baseGeo, this.baseMaterial);
      base.position.set(x, y, 0);
      base.userData = { partId: spec.id, layer: 'base', rects: faceRects(box) };

      const overlayGeo = boxGeometry(overlayBox.w + 0.5, overlayBox.h + 0.5, overlayBox.d + 0.5, faceRects(overlayBox));
      const overlay = new THREE.Mesh(overlayGeo, this.overlayMaterial);
      overlay.position.set(x, y, 0);
      overlay.userData = { partId: spec.id, layer: 'overlay', rects: faceRects(overlayBox), order: 1 };

      group.add(base, overlay);
      this.group.add(group);
      this.parts.set(spec.id, { base, overlay, group });
    }

  }

  setPartVisible(partId, layer, visible) {
    const part = this.parts.get(partId);
    if (!part) return;
    part[layer].visible = visible;
  }

  getPaintMeshes() {
    const meshes = [];
    for (const part of this.parts.values()) {
      if (part.base.visible) meshes.push(part.base);
      if (part.overlay.visible) meshes.push(part.overlay);
    }
    return meshes;
  }
}

export { LAYOUT, OVERLAY_ORIGIN, faceRects, partBox };
