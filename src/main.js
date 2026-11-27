import * as THREE from 'three';
import {
  SkinTexture,
  createDefaultSkin,
  normalizeSkinImage,
  hexToRgb,
  rgbToHex,
  rgbToHsv,
  hsvToRgb,
  mixToward,
  SKIN_SIZE,
  LAYOUT,
  faceRects,
  partBox,
} from './skin.js';
import { SkinModel } from './model.js';
import { translate } from './i18n.js';

/* ------------------------------------------------------------------ */
/* 状态                                                                */
/* ------------------------------------------------------------------ */

const TOOLS = ['brush', 'eraser', 'fill', 'picker', 'orbit'];

let TEX_SIZE = SKIN_SIZE;

const state = {
  tool: 'brush',
  brushSize: 3,
  color: '#e0453f',
  opacity: 1,
  modelType: 'classic',
  grid: true,
  symmetry: false,
  viewMode: 'split',
  theme: 'dark',
  lang: 'zh',
  texSize: SKIN_SIZE,
  annotations: true,
  visible: {},
  recent: ['#e0453f', '#ffffff', '#111111', '#3a9d99', '#3b5590', '#f2c14e'],
};

for (const id of Object.keys(LAYOUT)) {
  state.visible[id] = { base: true, overlay: true };
}

/* ------------------------------------------------------------------ */
/* 纹理 / 模型                                                          */
/* ------------------------------------------------------------------ */

const skin = new SkinTexture();
skin.loadFromCanvas(createDefaultSkin());

function makeSkinTexture() {
  const t = new THREE.CanvasTexture(skin.canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

let texture = makeSkinTexture();

const skinModel = new SkinModel({ texture });

/** 把 64 单位空间的矩形换算到当前纹理像素 */
function scaleRect(r) {
  const k = TEX_SIZE / SKIN_SIZE;
  return { x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k };
}

const FACE_KEYS = ['face.front', 'face.back', 'face.right', 'face.left', 'face.top', 'face.bottom'];
const PART_KEYS = { head: 'part.head', torso: 'part.torso', rArm: 'part.rArm', lArm: 'part.lArm', rLeg: 'part.rLeg', lLeg: 'part.lLeg' };

const t = (key, params) => translate(state.lang, key, params);

/** 2D 视图的区块标注（当前纹理尺寸下的像素坐标） */
let annotations = [];

/** 纹理像素 -> 所属面矩形，用于 2D 视图、对称绘制、填充范围 */
let rectMap = new Array(TEX_SIZE * TEX_SIZE).fill(null);

function rebuildRectMap() {
  rectMap = new Array(TEX_SIZE * TEX_SIZE).fill(null);
  annotations = [];
  for (const id of Object.keys(LAYOUT)) {
    for (const layer of ['base', 'overlay']) {
      faceRects(partBox(id, state.modelType, layer)).forEach((unitRect, i) => {
        const r = scaleRect(unitRect);
        const joiner = state.lang === 'en' ? ' ' : '';
        annotations.push({ rect: r, label: t(PART_KEYS[id]) + joiner + t(FACE_KEYS[i]), overlay: layer === 'overlay' });
        const x0 = Math.round(r.x);
        const y0 = Math.round(r.y);
        const x1 = Math.round(r.x + r.w);
        const y1 = Math.round(r.y + r.h);
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            if (y >= 0 && y < TEX_SIZE && x >= 0 && x < TEX_SIZE && !rectMap[y * TEX_SIZE + x]) {
              rectMap[y * TEX_SIZE + x] = r;
            }
          }
        }
      });
    }
  }
}

function rectAt(x, y) {
  if (x < 0 || y < 0 || x >= TEX_SIZE || y >= TEX_SIZE) return null;
  return rectMap[y * TEX_SIZE + x];
}

rebuildRectMap();

/* ------------------------------------------------------------------ */
/* 场景                                                                 */
/* ------------------------------------------------------------------ */

const viewCanvas = document.getElementById('view');
const stage = document.getElementById('stage');
const center = document.getElementById('center');

const renderer = new THREE.WebGLRenderer({ canvas: viewCanvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);

scene.add(new THREE.HemisphereLight(0xffffff, 0x59637a, 3.0));
const key = new THREE.DirectionalLight(0xffffff, 1.35);
key.position.set(40, 80, 120);
scene.add(key);
const rim = new THREE.DirectionalLight(0x88aaff, 0.75);
rim.position.set(-80, 30, -60);
scene.add(rim);

scene.add(skinModel.group);

// 地面柔和阴影
const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = 256;
shadowCanvas.height = 256;
{
  const ctx = shadowCanvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 124);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
}
const shadow = new THREE.Mesh(
  new THREE.PlaneGeometry(56, 40),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false })
);
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = -16.2;
scene.add(shadow);

/* ------------------------------------------------------------------ */
/* 相机控制                                                             */
/* ------------------------------------------------------------------ */

const cam = {
  theta: 0.18,
  phi: 0.12,
  dist: 68,
  targetTheta: 0.18,
  targetPhi: 0.12,
  targetDist: 68,
  panX: 0,
  panY: 0,
};

function updateCamera() {
  cam.theta += (cam.targetTheta - cam.theta) * 0.25;
  cam.phi += (cam.targetPhi - cam.phi) * 0.25;
  cam.dist += (cam.targetDist - cam.dist) * 0.25;
  const cp = Math.cos(cam.phi);
  camera.position.set(
    cam.dist * cp * Math.sin(cam.theta) + cam.panX,
    cam.dist * Math.sin(cam.phi) + 2 + cam.panY,
    cam.dist * cp * Math.cos(cam.theta)
  );
  camera.lookAt(cam.panX, 2 + cam.panY, 0);
}

/* ------------------------------------------------------------------ */
/* 渲染尺寸                                                             */
/* ------------------------------------------------------------------ */

function resize() {
  const rect = stage.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  edDirty = true;
}

/* ------------------------------------------------------------------ */
/* 绘制核心                                                             */
/* ------------------------------------------------------------------ */

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

let dirty = true;
let edDirty = true;
let undoStack = [];
let redoStack = [];

function pushUndo() {
  undoStack.push(skin.snapshot());
  if (undoStack.length > 40) undoStack.shift();
  redoStack.length = 0;
  updateHistoryButtons();
}

function undo() {
  if (!undoStack.length) return;
  redoStack.push(skin.snapshot());
  skin.restore(undoStack.pop());
  afterTextureChange();
  updateHistoryButtons();
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(skin.snapshot());
  skin.restore(redoStack.pop());
  afterTextureChange();
  updateHistoryButtons();
}

function afterTextureChange() {
  dirty = true;
  edDirty = true;
  scheduleSave();
}

function updateHistoryButtons() {
  document.getElementById('btnUndo').disabled = undoStack.length === 0;
  document.getElementById('btnRedo').disabled = redoStack.length === 0;
}

/** 从 3D 事件得到模型命中信息 */
function pickModel(e) {
  const rect = viewCanvas.getBoundingClientRect();
  ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(skinModel.getPaintMeshes(), false);
  return hits.length ? hits[0] : null;
}

function hitToPixel(hit) {
  const rects = hit.object.userData.rects;
  const faceIdx = Math.floor(hit.faceIndex / 2);
  const rect = scaleRect(rects[faceIdx] || rects[0]);
  const px = Math.floor(hit.uv.x * TEX_SIZE);
  const py = Math.floor((1 - hit.uv.y) * TEX_SIZE);
  return {
    px: Math.min(rect.x + rect.w - 1, Math.max(rect.x, px)),
    py: Math.min(rect.y + rect.h - 1, Math.max(rect.y, py)),
    rect,
    faceIdx,
    mesh: hit.object,
  };
}

function brushPixels(px, py, size) {
  const out = [];
  const startX = px - Math.floor((size - 1) / 2);
  const startY = py - Math.floor((size - 1) / 2);
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const x = startX + dx;
      const y = startY + dy;
      if (x >= 0 && y >= 0 && x < TEX_SIZE && y < TEX_SIZE) out.push([x, y]);
    }
  }
  return out;
}

/** 对称：把每个像素镜像到同一个面矩形的另一侧 */
function withMirror(pixels) {
  if (!state.symmetry) return pixels;
  const out = pixels.slice();
  for (const [x, y] of pixels) {
    const r = rectAt(x, y);
    if (!r) continue;
    const mx = 2 * r.x + r.w - 1 - x;
    if (mx !== x) out.push([mx, y]);
  }
  return out;
}

/** 一笔中已经画过的像素（避免半透明叠加变深） */
let strokeSeen = null;

function paintPixels(pixels, opts = {}) {
  const rgb = hexToRgb(opts.color || state.color);
  const alpha = opts.alpha ?? state.opacity;
  const erase = opts.erase ?? state.tool === 'eraser';
  const fresh = [];
  for (const p of withMirror(pixels)) {
    const k = p[0] + ',' + p[1];
    if (strokeSeen) {
      if (strokeSeen.has(k)) continue;
      strokeSeen.add(k);
    }
    fresh.push(p);
  }
  if (!fresh.length) return;
  skin.stampPixels(fresh, rgb, alpha, erase);
  afterTextureChange();
}

function linePixels(x0, y0, x1, y1) {
  const pts = [];
  let dx = Math.abs(x1 - x0);
  let dy = Math.abs(y1 - y0);
  let sx = x0 < x1 ? 1 : -1;
  let sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    pts.push([x0, y0]);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return pts;
}

function fillAt(px, py) {
  const rect = rectAt(px, py);
  const rgb = hexToRgb(state.color);
  skin.fillAt(px, py, rect, rgb, state.opacity);
  if (state.symmetry && rect) {
    const mx = 2 * rect.x + rect.w - 1 - px;
    if (mx !== px) skin.fillAt(mx, py, rect, rgb, state.opacity);
  }
  afterTextureChange();
}

/* ------------------------------------------------------------------ */
/* 指针捕获工具                                                         */
/* ------------------------------------------------------------------ */

function capturePointer(el, pointerId) {
  try {
    el.setPointerCapture(pointerId);
  } catch (e) {
    /* 合成事件可能没有真实指针，忽略 */
  }
}

function releasePointer(el, pointerId) {
  try {
    if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
  } catch (e) {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* 3D 指针交互                                                          */
/* ------------------------------------------------------------------ */

const pointer = {
  down: false,
  mode: null,
  lastX: 0,
  lastY: 0,
  lastPixel: null,
  lastMesh: null,
  lastFace: null,
  spaceDown: false,
};

function onPointerDown(e) {
  const isOrbit = e.button === 2 || e.button === 1 || state.tool === 'orbit' || pointer.spaceDown;
  if (isOrbit) {
    pointer.mode = e.button === 1 ? 'pan' : 'orbit';
    pointer.down = true;
    pointer.lastX = e.clientX;
    pointer.lastY = e.clientY;
    capturePointer(viewCanvas, e.pointerId);
    stage.classList.add('dragging');
    return;
  }
  if (e.button !== 0) return;

  pointer.down = true;
  pointer.lastX = e.clientX;
  pointer.lastY = e.clientY;
  capturePointer(viewCanvas, e.pointerId);

  const hit = pickModel(e);
  if (!hit) return;
  const info = hitToPixel(hit);

  if (state.tool === 'picker' || e.altKey) {
    pickColorAt(info.px, info.py);
    return;
  }

  pushUndo();
  strokeSeen = new Set();
  pointer.mode = 'paint';
  pointer.lastPixel = { px: info.px, py: info.py };
  pointer.lastFace = info.faceIdx;
  pointer.lastMesh = info.mesh;

  if (state.tool === 'fill') {
    fillAt(info.px, info.py);
    strokeSeen = null;
    return;
  }
  paintPixels(brushPixels(info.px, info.py, state.brushSize));
}

function onPointerMove(e) {
  if (!pointer.down) return;

  if (pointer.mode === 'orbit') {
    const dx = e.clientX - pointer.lastX;
    const dy = e.clientY - pointer.lastY;
    pointer.lastX = e.clientX;
    pointer.lastY = e.clientY;
    cam.targetTheta -= dx * 0.008;
    cam.targetPhi = Math.max(-1.1, Math.min(1.2, cam.targetPhi + dy * 0.007));
    return;
  }

  if (pointer.mode === 'pan') {
    const dx = e.clientX - pointer.lastX;
    const dy = e.clientY - pointer.lastY;
    pointer.lastX = e.clientX;
    pointer.lastY = e.clientY;
    cam.panX -= dx * 0.06;
    cam.panY += dy * 0.06;
    return;
  }

  if (pointer.mode !== 'paint') return;
  if (state.tool === 'fill' || state.tool === 'picker') return;

  const hit = pickModel(e);
  if (!hit) return;
  const info = hitToPixel(hit);

  if (pointer.lastPixel) {
    if (info.faceIdx === pointer.lastFace && info.mesh === pointer.lastMesh) {
      const pts = linePixels(pointer.lastPixel.px, pointer.lastPixel.py, info.px, info.py);
      const all = [];
      for (const [x, y] of pts) all.push(...brushPixels(x, y, state.brushSize));
      paintPixels(all);
    } else {
      paintPixels(brushPixels(info.px, info.py, state.brushSize));
    }
  }
  pointer.lastPixel = { px: info.px, py: info.py };
  pointer.lastFace = info.faceIdx;
  pointer.lastMesh = info.mesh;
}

function onPointerUp(e) {
  pointer.down = false;
  pointer.mode = null;
  pointer.lastPixel = null;
  pointer.lastFace = null;
  pointer.lastMesh = null;
  strokeSeen = null;
  stage.classList.remove('dragging');
  if (e && e.pointerId !== undefined) releasePointer(viewCanvas, e.pointerId);
}

function pickColorAt(px, py) {
  const picked = skin.pick(px, py);
  if (picked.alpha === 0) {
    toast(t('toast.noColor'));
    return;
  }
  setColor(picked.hex);
  if (picked.alpha < 0.99) setOpacity(picked.alpha);
  toast(t('toast.picked', { hex: picked.hex.toUpperCase() }));
}

viewCanvas.addEventListener('pointerdown', onPointerDown);
viewCanvas.addEventListener('pointermove', onPointerMove);
viewCanvas.addEventListener('pointerup', onPointerUp);
viewCanvas.addEventListener('pointercancel', onPointerUp);
viewCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
viewCanvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    cam.targetDist = Math.max(26, Math.min(160, cam.targetDist * Math.exp(e.deltaY * 0.0012)));
  },
  { passive: false }
);

/* ------------------------------------------------------------------ */
/* 2D 纹理编辑器                                                        */
/* ------------------------------------------------------------------ */

const edCanvas = document.getElementById('tex2dEditor');
const edCtx = edCanvas.getContext('2d');
function themeIsLight() {
  return state.theme === 'light';
}

/** ???????????? */
function makeCheckerPattern() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  ctx.fillStyle = themeIsLight() ? '#e9edf4' : '#1b1f28';
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = themeIsLight() ? '#f5f8fc' : '#232833';
  ctx.fillRect(0, 0, 8, 8);
  ctx.fillRect(8, 8, 8, 8);
  return edCtx.createPattern(c, 'repeat');
}

let checker = makeCheckerPattern();

const ed = { scale: 1, ox: 0, oy: 0, w: 0, h: 0, dpr: 1, hover: null };

/** 2D 视图的缩放 / 平移 */
const edView = { zoom: 1, panX: 0, panY: 0 };

function clampEdPan() {
  const tw = TEX_SIZE * ed.scale;
  const th = TEX_SIZE * ed.scale;
  const maxX = Math.max(0, (tw - ed.w) / 2);
  const maxY = Math.max(0, (th - ed.h) / 2);
  edView.panX = Math.max(-maxX, Math.min(maxX, edView.panX));
  edView.panY = Math.max(-maxY, Math.min(maxY, edView.panY));
}

function layoutEditor() {
  const rect = edCanvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  if (edCanvas.width !== Math.round(w * dpr) || edCanvas.height !== Math.round(h * dpr)) {
    edCanvas.width = Math.round(w * dpr);
    edCanvas.height = Math.round(h * dpr);
  }
  ed.w = w;
  ed.h = h;
  ed.dpr = dpr;
  ed.scale = (Math.min(w, h) / TEX_SIZE) * edView.zoom;
  clampEdPan();
  ed.ox = (w - TEX_SIZE * ed.scale) / 2 + edView.panX;
  ed.oy = (h - TEX_SIZE * ed.scale) / 2 + edView.panY;
}

function updateZoomLabel() {
  document.getElementById('edZoomLabel').textContent = Math.round(edView.zoom * 100) + '%';
}

/** 以屏幕某点为中心缩放 */
function zoomEditorAt(clientX, clientY, newZoom) {
  layoutEditor();
  const rect = edCanvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const ux = (sx - ed.ox) / ed.scale;
  const uy = (sy - ed.oy) / ed.scale;

  edView.zoom = Math.max(1, Math.min(16, newZoom));
  ed.scale = (Math.min(ed.w, ed.h) / TEX_SIZE) * edView.zoom;
  edView.panX = sx - ux * ed.scale - (ed.w - TEX_SIZE * ed.scale) / 2;
  edView.panY = sy - uy * ed.scale - (ed.h - TEX_SIZE * ed.scale) / 2;
  layoutEditor();
  updateZoomLabel();
  edDirty = true;
}

function resetEditorView() {
  edView.zoom = 1;
  edView.panX = 0;
  edView.panY = 0;
  layoutEditor();
  updateZoomLabel();
  edDirty = true;
}

function drawEditor() {
  if (state.viewMode === '3d') return;
  const rect = edCanvas.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return;
  layoutEditor();

  const { dpr, scale, ox, oy, w, h } = ed;
  edCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  edCtx.clearRect(0, 0, w, h);

  edCtx.fillStyle = checker;
  edCtx.fillRect(ox, oy, TEX_SIZE * scale, TEX_SIZE * scale);

  edCtx.imageSmoothingEnabled = false;
  edCtx.drawImage(skin.canvas, ox, oy, TEX_SIZE * scale, TEX_SIZE * scale);

  if (state.grid) {
    edCtx.strokeStyle = themeIsLight() ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255,255,255,0.13)';
    edCtx.lineWidth = 1;
    edCtx.beginPath();
    for (let i = 0; i <= TEX_SIZE; i++) {
      const x = Math.round(ox + i * scale) + 0.5;
      const y = Math.round(oy + i * scale) + 0.5;
      edCtx.moveTo(x, oy);
      edCtx.lineTo(x, oy + TEX_SIZE * scale);
      edCtx.moveTo(ox, y);
      edCtx.lineTo(ox + TEX_SIZE * scale, y);
    }
    edCtx.stroke();
  }

  // 区块标注：内层粉色、外层蓝色
  if (state.annotations) {
    const baseColor = 'rgba(255, 92, 170, 0.9)';
    const overlayColor = 'rgba(76, 190, 255, 0.92)';
    edCtx.lineWidth = 1.5;
    for (const a of annotations) {
      const x = ox + a.rect.x * scale;
      const y = oy + a.rect.y * scale;
      const rw = a.rect.w * scale;
      const rh = a.rect.h * scale;
      edCtx.strokeStyle = a.overlay ? overlayColor : baseColor;
      edCtx.strokeRect(x + 0.5, y + 0.5, rw - 1, rh - 1);

      // 文字标签（放得下才画，避免溢出）
      const fontSize = Math.max(8, Math.min(11, Math.round(scale * 1.1)));
      const candidates = a.overlay ? [t('annot.overlay') + a.label, a.label] : [a.label];
      let drawn = false;
      for (const text of candidates) {
        for (const fs of [fontSize, 8, 7]) {
          edCtx.font = `600 ${fs}px "Microsoft YaHei", "PingFang SC", sans-serif`;
          const tw = edCtx.measureText(text).width;
          if (tw + 7 <= rw - 2 && fs + 5 <= rh - 2) {
            edCtx.textBaseline = 'top';
            edCtx.fillStyle = 'rgba(8, 10, 14, 0.66)';
            edCtx.fillRect(x + 2, y + 2, tw + 5, fs + 3);
            edCtx.fillStyle = a.overlay ? '#bfe9ff' : '#ffd0e6';
            edCtx.fillText(text, x + 4, y + 3);
            drawn = true;
            break;
          }
        }
        if (drawn) break;
      }
    }
  }

  if (ed.hover) {
    const r = rectAt(ed.hover.x, ed.hover.y);
    if (r) {
      edCtx.strokeStyle = 'rgba(91,140,255,1)';
      edCtx.lineWidth = 2;
      edCtx.strokeRect(ox + r.x * scale + 1, oy + r.y * scale + 1, r.w * scale - 2, r.h * scale - 2);
    }
    if (state.tool === 'brush' || state.tool === 'eraser') {
      const size = state.brushSize;
      const sx = ed.hover.x - Math.floor((size - 1) / 2);
      const sy = ed.hover.y - Math.floor((size - 1) / 2);
      edCtx.strokeStyle = themeIsLight() ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255,255,255,0.9)';
      edCtx.lineWidth = 1;
      edCtx.strokeRect(ox + sx * scale + 0.5, oy + sy * scale + 0.5, size * scale - 1, size * scale - 1);
    }
  }
}

function editorPixel(e) {
  layoutEditor(); // 布局可能刚变化（切换视图/窗口缩放），先同步一次
  const rect = edCanvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left - ed.ox) / ed.scale);
  const y = Math.floor((e.clientY - rect.top - ed.oy) / ed.scale);
  if (x < 0 || y < 0 || x >= TEX_SIZE || y >= TEX_SIZE) return null;
  return { x, y };
}

let painting2d = false;
let last2d = null;
let pan2d = null;

edCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

edCanvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    zoomEditorAt(e.clientX, e.clientY, edView.zoom * Math.exp(-e.deltaY * 0.0018));
  },
  { passive: false }
);

edCanvas.addEventListener('dblclick', () => resetEditorView());

document.getElementById('edZoomIn').addEventListener('click', () => {
  const r = edCanvas.getBoundingClientRect();
  zoomEditorAt(r.left + r.width / 2, r.top + r.height / 2, edView.zoom * 1.4);
});
document.getElementById('edZoomOut').addEventListener('click', () => {
  const r = edCanvas.getBoundingClientRect();
  zoomEditorAt(r.left + r.width / 2, r.top + r.height / 2, edView.zoom / 1.4);
});
document.getElementById('edZoomReset').addEventListener('click', resetEditorView);

edCanvas.addEventListener('pointerdown', (e) => {
  // 右键 / 中键 / 空格 + 拖动 = 平移画布
  if (e.button === 2 || e.button === 1 || pointer.spaceDown) {
    pan2d = { x: e.clientX, y: e.clientY };
    capturePointer(edCanvas, e.pointerId);
    edCanvas.style.cursor = 'grabbing';
    return;
  }
  const p = editorPixel(e);
  if (!p) return;
  ed.hover = p;
  if (state.tool === 'picker' || e.altKey) {
    pickColorAt(p.x, p.y);
    return;
  }
  pushUndo();
  painting2d = true;
  last2d = p;
  strokeSeen = new Set();
  capturePointer(edCanvas, e.pointerId);
  if (state.tool === 'fill') {
    fillAt(p.x, p.y);
    strokeSeen = null;
    painting2d = false;
    return;
  }
  paintPixels(brushPixels(p.x, p.y, state.brushSize));
  edDirty = true;
});

edCanvas.addEventListener('pointermove', (e) => {
  if (pan2d) {
    edView.panX += e.clientX - pan2d.x;
    edView.panY += e.clientY - pan2d.y;
    pan2d = { x: e.clientX, y: e.clientY };
    layoutEditor();
    edDirty = true;
    return;
  }
  const p = editorPixel(e);
  if (!p) {
    edDirty = true;
    return;
  }
  if (!ed.hover || ed.hover.x !== p.x || ed.hover.y !== p.y) edDirty = true;
  ed.hover = p;
  if (!painting2d || state.tool === 'fill') return;
  if (last2d) {
    const pts = linePixels(last2d.x, last2d.y, p.x, p.y);
    const all = [];
    for (const [x, y] of pts) all.push(...brushPixels(x, y, state.brushSize));
    paintPixels(all);
  } else {
    paintPixels(brushPixels(p.x, p.y, state.brushSize));
  }
  last2d = p;
  edDirty = true;
});

function end2d(e) {
  painting2d = false;
  last2d = null;
  pan2d = null;
  strokeSeen = null;
  edCanvas.style.cursor = state.tool === 'picker' ? 'copy' : 'crosshair';
  if (e && e.pointerId !== undefined) releasePointer(edCanvas, e.pointerId);
}

edCanvas.addEventListener('pointerup', end2d);
edCanvas.addEventListener('pointercancel', end2d);
edCanvas.addEventListener('pointerleave', () => {
  ed.hover = null;
  edDirty = true;
});

/* ------------------------------------------------------------------ */
/* 颜色 UI：HSV 取色面板 + 渐变色                                        */
/* ------------------------------------------------------------------ */

const hexInput = document.getElementById('hexInput');
const opacityInput = document.getElementById('opacity');
const opacityVal = document.getElementById('opacityVal');
const recentEl = document.getElementById('recent');
const svCanvas = document.getElementById('svCanvas');
const svCtx = svCanvas.getContext('2d', { willReadFrequently: true });
const svCursor = document.getElementById('svCursor');
const hueCanvas = document.getElementById('hueCanvas');
const hueCtx = hueCanvas.getContext('2d');
const hueCursor = document.getElementById('hueCursor');
const currentSwatch = document.getElementById('currentSwatch');
const gradientRow = document.getElementById('gradientRow');

const hsv = { h: 0, s: 0.75, v: 0.9 };

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** 色相条（只画一次） */
function drawHueStrip() {
  const w = hueCanvas.width;
  const h = hueCanvas.height;
  const grad = hueCtx.createLinearGradient(0, 0, 0, h);
  for (let i = 0; i <= 6; i++) {
    grad.addColorStop(i / 6, `hsl(${Math.min(360, i * 60)}, 100%, 50%)`);
  }
  hueCtx.fillStyle = grad;
  hueCtx.fillRect(0, 0, w, h);
}

/** 饱和度 / 明度面板 */
function drawSvSquare() {
  const w = svCanvas.width;
  const h = svCanvas.height;
  const img = svCtx.createImageData(w, h);
  const data = img.data;
  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1);
    for (let x = 0; x < w; x++) {
      const s = x / (w - 1);
      const { r, g, b } = hsvToRgb(hsv.h, s, v);
      const i = (y * w + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  svCtx.putImageData(img, 0, 0);
}

function syncSwatches() {
  svCursor.style.left = hsv.s * 100 + '%';
  svCursor.style.top = (1 - hsv.v) * 100 + '%';
  hueCursor.style.top = (hsv.h / 360) * 100 + '%';
}

/** 当前颜色的渐变（黑 → 本色 → 白） */
function renderGradient() {
  const base = hexToRgb(state.color);
  gradientRow.innerHTML = '';
  for (let i = 0; i < 11; i++) {
    const f = (i / 10) * 2 - 1;
    const target = f < 0 ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };
    const mixed = mixToward(base, target, Math.abs(f) * 0.92);
    const hex = rgbToHex(mixed.r, mixed.g, mixed.b);
    const b = document.createElement('button');
    b.className = 'grad-swatch';
    b.style.background = hex;
    b.title = hex.toUpperCase();
    b.addEventListener('click', () => setColor(hex));
    gradientRow.appendChild(b);
  }
}

function setColor(hex, remember = true, syncHsv = true) {
  state.color = hex.toLowerCase();
  hexInput.value = state.color.slice(1).toUpperCase();

  if (syncHsv) {
    const { r, g, b } = hexToRgb(state.color);
    const c = rgbToHsv(r, g, b);
    if (c.s > 0.004) hsv.h = c.h; // 灰色时保留原色相，避免抖动
    hsv.s = c.s;
    hsv.v = c.v;
    drawSvSquare();
  }

  currentSwatch.style.background = state.color;
  syncSwatches();
  renderGradient();

  if (remember) {
    state.recent = [state.color, ...state.recent.filter((c) => c !== state.color)].slice(0, 12);
    renderRecent();
  }
  scheduleSave();
}

function setOpacity(v) {
  state.opacity = Math.max(0.02, Math.min(1, v));
  const pct = Math.round(state.opacity * 100);
  opacityInput.value = String(pct);
  opacityVal.textContent = pct + '%';
  scheduleSave();
}

function renderRecent() {
  recentEl.innerHTML = '';
  for (const hex of state.recent) {
    const b = document.createElement('button');
    b.className = 'swatch' + (hex === state.color ? ' active' : '');
    b.style.background = hex;
    b.title = hex.toUpperCase();
    b.addEventListener('click', () => setColor(hex));
    recentEl.appendChild(b);
  }
}

function applyHexInput() {
  let v = hexInput.value.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(v)) v = v.split('').map((c) => c + c).join('');
  if (/^[0-9a-f]{6}$/i.test(v)) {
    setColor('#' + v.toLowerCase());
    toast(t('toast.colorUpdated', { hex: state.color.toUpperCase() }));
  } else {
    hexInput.value = state.color.slice(1).toUpperCase();
    toast(t('toast.hexInvalid'));
  }
  hexInput.blur();
}

/* --- 面板拖动 --- */

function applySvFromEvent(e) {
  const r = svCanvas.getBoundingClientRect();
  hsv.s = clamp01((e.clientX - r.left) / r.width);
  hsv.v = clamp01(1 - (e.clientY - r.top) / r.height);
  const { r: rr, g, b } = hsvToRgb(hsv.h, hsv.s, hsv.v);
  setColor(rgbToHex(rr, g, b), false, false);
}

function applyHueFromEvent(e) {
  const r = hueCanvas.getBoundingClientRect();
  hsv.h = clamp01((e.clientY - r.top) / r.height) * 359.9;
  drawSvSquare();
  const { r: rr, g, b } = hsvToRgb(hsv.h, hsv.s, hsv.v);
  setColor(rgbToHex(rr, g, b), false, false);
}

/** 拖动结束时才把最终颜色记进「最近使用」，避免中间色刷屏 */
function commitRecent(hex) {
  state.recent = [hex, ...state.recent.filter((c) => c !== hex)].slice(0, 12);
  renderRecent();
  scheduleSave();
}

let svDragging = false;
let hueDragging = false;

svCanvas.addEventListener('pointerdown', (e) => {
  svDragging = true;
  capturePointer(svCanvas, e.pointerId);
  applySvFromEvent(e);
});
svCanvas.addEventListener('pointermove', (e) => {
  if (svDragging) applySvFromEvent(e);
});
function endSv(e) {
  const wasDragging = svDragging;
  svDragging = false;
  if (wasDragging) commitRecent(state.color);
  if (e && e.pointerId !== undefined) releasePointer(svCanvas, e.pointerId);
}
svCanvas.addEventListener('pointerup', endSv);
svCanvas.addEventListener('pointercancel', endSv);

hueCanvas.addEventListener('pointerdown', (e) => {
  hueDragging = true;
  capturePointer(hueCanvas, e.pointerId);
  applyHueFromEvent(e);
});
hueCanvas.addEventListener('pointermove', (e) => {
  if (hueDragging) applyHueFromEvent(e);
});
function endHue(e) {
  const wasDragging = hueDragging;
  hueDragging = false;
  if (wasDragging) commitRecent(state.color);
  if (e && e.pointerId !== undefined) releasePointer(hueCanvas, e.pointerId);
}
hueCanvas.addEventListener('pointerup', endHue);
hueCanvas.addEventListener('pointercancel', endHue);

hexInput.addEventListener('change', applyHexInput);
hexInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    applyHexInput();
  }
  e.stopPropagation();
});
document.getElementById('btnApplyColor').addEventListener('click', applyHexInput);
document.getElementById('btnPickColor').addEventListener('click', () => setTool('picker'));
opacityInput.addEventListener('input', () => setOpacity(Number(opacityInput.value) / 100));

/* ------------------------------------------------------------------ */
/* 工具 UI                                                              */
/* ------------------------------------------------------------------ */

const toolButtons = [...document.querySelectorAll('[data-tool]')];

function setTool(tool) {
  state.tool = tool;
  toolButtons.forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  viewCanvas.style.cursor = tool === 'orbit' ? 'grab' : tool === 'picker' ? 'copy' : 'crosshair';
  edCanvas.style.cursor = tool === 'picker' ? 'copy' : 'crosshair';
  document.getElementById('brushSizeRow').style.opacity = tool === 'fill' || tool === 'picker' ? '0.35' : '1';
  edDirty = true;
  scheduleSave();
}

toolButtons.forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

const brushRange = document.getElementById('brushSize');
const brushVal = document.getElementById('brushSizeVal');
brushRange.addEventListener('input', () => {
  state.brushSize = Number(brushRange.value);
  brushVal.textContent = state.brushSize + ' px';
  edDirty = true;
  scheduleSave();
});

const btnSymmetry = document.getElementById('btnSymmetry');
function setSymmetry(on) {
  state.symmetry = on;
  btnSymmetry.classList.toggle('on', on);
  btnSymmetry.querySelector('span').textContent = on ? t('sym.on') : t('sym.off');
  scheduleSave();
}
btnSymmetry.addEventListener('click', () => setSymmetry(!state.symmetry));

/* ------------------------------------------------------------------ */
/* 视图模式                                                             */
/* ------------------------------------------------------------------ */

const viewButtons = [...document.querySelectorAll('[data-view]')];

function setViewMode(mode) {
  state.viewMode = mode;
  center.dataset.mode = mode;
  viewButtons.forEach((b) => b.classList.toggle('active', b.dataset.view === mode));
  requestAnimationFrame(() => {
    resize();
    edDirty = true;
  });
  scheduleSave();
}

viewButtons.forEach((b) => b.addEventListener('click', () => setViewMode(b.dataset.view)));

/* ------------------------------------------------------------------ */
/* 部位列表                                                             */
/* ------------------------------------------------------------------ */

const partsList = document.getElementById('partsList');
const partButtons = new Map();
const btnAllBase = document.getElementById('btnAllBase');
const btnAllOverlay = document.getElementById('btnAllOverlay');

function syncLayerChips() {
  const anyBase = Object.keys(LAYOUT).some((id) => state.visible[id].base);
  const anyOverlay = Object.keys(LAYOUT).some((id) => state.visible[id].overlay);
  btnAllBase.classList.toggle('on', anyBase);
  btnAllOverlay.classList.toggle('on', anyOverlay);
}

function setAllLayers(layer, on) {
  for (const id of Object.keys(LAYOUT)) {
    state.visible[id][layer] = on;
    skinModel.setPartVisible(id, layer, on);
    const btn = partButtons.get(id + ':' + layer);
    if (btn) btn.classList.toggle('on', on);
  }
  syncLayerChips();
  edDirty = true;
  scheduleSave();
}

function toggleAllLayers(layer) {
  const any = Object.keys(LAYOUT).some((id) => state.visible[id][layer]);
  setAllLayers(layer, !any);
}

btnAllBase.addEventListener('click', () => toggleAllLayers('base'));
btnAllOverlay.addEventListener('click', () => toggleAllLayers('overlay'));

function buildPartsList() {
  partsList.innerHTML = '';
  partButtons.clear();
  for (const id of Object.keys(LAYOUT)) {
    const row = document.createElement('div');
    row.className = 'part-row';
    const name = document.createElement('span');
    name.className = 'part-name';
    name.textContent = t(PART_KEYS[id]);
    row.appendChild(name);

    const toggles = document.createElement('div');
    toggles.className = 'part-toggles';

    for (const layer of ['base', 'overlay']) {
      const btn = document.createElement('button');
      btn.className = 'part-toggle' + (state.visible[id][layer] ? ' on' : '');
      btn.textContent = layer === 'base' ? t('layers.base') : t('layers.overlay');
      btn.title = layer === 'base' ? t('layer.base.title') : t('layer.overlay.title');
      btn.addEventListener('click', () => {
        state.visible[id][layer] = !state.visible[id][layer];
        btn.classList.toggle('on', state.visible[id][layer]);
        skinModel.setPartVisible(id, layer, state.visible[id][layer]);
        syncLayerChips();
        scheduleSave();
      });
      partButtons.set(id + ':' + layer, btn);
      toggles.appendChild(btn);
    }
    row.appendChild(toggles);
    partsList.appendChild(row);
  }
  syncLayerChips();
}

/* ------------------------------------------------------------------ */
/* 模型 / 网格                                                          */
/* ------------------------------------------------------------------ */

const modelSelect = document.getElementById('modelSelect');
modelSelect.addEventListener('change', () => {
  state.modelType = modelSelect.value;
  skinModel.build(state.modelType);
  rebuildRectMap();
  for (const id of Object.keys(LAYOUT)) {
    for (const layer of ['base', 'overlay']) {
      skinModel.setPartVisible(id, layer, state.visible[id][layer]);
    }
  }
  edDirty = true;
  scheduleSave();
});

const btnGrid = document.getElementById('btnGrid');
function setGrid(on) {
  state.grid = on;
  btnGrid.classList.toggle('on', on);
  edDirty = true;
  scheduleSave();
}
btnGrid.addEventListener('click', () => setGrid(!state.grid));

/* ------------------------------------------------------------------ */
/* 纹理尺寸 64×64 / 128×128                                             */
/* ------------------------------------------------------------------ */

const sizeSelect = document.getElementById('sizeSelect');
const btnAnnotations = document.getElementById('btnAnnotations');

function setTextureSize(size, options = {}) {
  const next = Number(size) === 128 ? 128 : 64;
  TEX_SIZE = next;
  state.texSize = next;
  sizeSelect.value = String(next);
  skin.resize(next);
  // 画布尺寸变了，换一个新贴图让 WebGL 重新分配纹理
  const old = texture;
  texture = makeSkinTexture();
  skinModel.setTexture(texture);
  if (old) old.dispose();
  rebuildRectMap();
  undoStack.length = 0;
  redoStack.length = 0;
  updateHistoryButtons();
  dirty = true;
  edDirty = true;
  if (!options.silent) toast(t('toast.sizeSwitched', { size: next }));
  scheduleSave();
}

sizeSelect.addEventListener('change', () => setTextureSize(Number(sizeSelect.value)));

function setAnnotations(on) {
  state.annotations = on;
  btnAnnotations.classList.toggle('on', on);
  edDirty = true;
  scheduleSave();
}

btnAnnotations.addEventListener('click', () => setAnnotations(!state.annotations));

/* ------------------------------------------------------------------ */
/* 历史 / 导入导出                                                       */
/* ------------------------------------------------------------------ */

document.getElementById('btnUndo').addEventListener('click', undo);
document.getElementById('btnRedo').addEventListener('click', redo);

document.getElementById('btnNew').addEventListener('click', () => {
  if (!window.confirm(t('confirm.newSkin'))) return;
  pushUndo();
  skin.clear();
  afterTextureChange();
  toast(t('toast.newSkin'));
});

const fileInput = document.getElementById('fileInput');
document.getElementById('btnImport').addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', async () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const normalized = normalizeSkinImage(bmp, TEX_SIZE);
    setTextureSize(normalized.size);
    pushUndo();
    skin.loadFromCanvas(normalized.canvas);
    afterTextureChange();
    toast(t('toast.imported', { name: file.name, size: normalized.size }));
  } catch (err) {
    console.error(err);
    toast(t('toast.importFailed'));
  } finally {
    fileInput.value = '';
  }
});

document.getElementById('btnExport').addEventListener('click', () => {
  skin.canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = 'skin-' + TEX_SIZE + '-' + new Date().toISOString().slice(0, 10) + '.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(t('toast.exported', { size: TEX_SIZE }));
  }, 'image/png');
});

/* ------------------------------------------------------------------ */
/* 提示                                                                 */
/* ------------------------------------------------------------------ */

let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ------------------------------------------------------------------ */
/* 本地保存                                                             */
/* ------------------------------------------------------------------ */

const SAVE_KEY = 'local-skin-editor:v1';
let saveTimer = null;

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 500);
}

function save() {
  try {
    localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({
        skin: skin.toDataURL(),
        state: {
          modelType: state.modelType,
          grid: state.grid,
          symmetry: state.symmetry,
          viewMode: state.viewMode,
          theme: state.theme,
          lang: state.lang,
          texSize: state.texSize,
          annotations: state.annotations,
          brushSize: state.brushSize,
          color: state.color,
          opacity: state.opacity,
          recent: state.recent,
          visible: state.visible,
          tool: state.tool,
        },
      })
    );
  } catch (e) {
    /* file:// 或隐私模式下可能不可用，忽略 */
  }
}

function loadSaved() {
  let raw = null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch (e) {
    return false;
  }
  if (!raw) return false;
  try {
    const data = JSON.parse(raw);
    if (data.state) {
      const s = data.state;
      if (s.modelType === 'classic' || s.modelType === 'slim') {
        state.modelType = s.modelType;
        modelSelect.value = s.modelType;
        skinModel.build(s.modelType);
        rebuildRectMap();
      }
      if (s.visible) {
        for (const id of Object.keys(LAYOUT)) {
          if (s.visible[id]) state.visible[id] = { ...state.visible[id], ...s.visible[id] };
        }
      }
      setGrid(s.grid !== false);
      setAnnotations(s.annotations !== false);
      if (s.texSize === 128 || s.texSize === 64) setTextureSize(s.texSize, { silent: true });
      setSymmetry(!!s.symmetry);
      state.brushSize = s.brushSize || 3;
      brushRange.value = String(state.brushSize);
      brushVal.textContent = state.brushSize + ' px';
      state.recent = Array.isArray(s.recent) && s.recent.length ? s.recent : state.recent;
      setColor(s.color || state.color, false);
      setOpacity(typeof s.opacity === 'number' ? s.opacity : 1);
      setTool(TOOLS.includes(s.tool) ? s.tool : 'brush');
      setViewMode(['3d', '2d', 'split'].includes(s.viewMode) ? s.viewMode : 'split');
      if (s.theme) applyTheme(s.theme, false);
      if (s.lang) applyLanguage(s.lang, false);
    }
    if (data.skin) {
      const img = new Image();
      img.onload = () => {
        const normalized = normalizeSkinImage(img, TEX_SIZE);
        if (normalized.size !== TEX_SIZE) setTextureSize(normalized.size, { silent: true });
        skin.loadFromCanvas(normalized.canvas);
        afterTextureChange();
      };
      img.src = data.skin;
    }
    return true;
  } catch (e) {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* 键盘快捷键                                                           */
/* ------------------------------------------------------------------ */

window.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

  if (e.code === 'Space') {
    pointer.spaceDown = true;
    e.preventDefault();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
    return;
  }
  const k = e.key.toLowerCase();
  const map = { b: 'brush', e: 'eraser', g: 'fill', i: 'picker', h: 'orbit' };
  if (map[k]) {
    setTool(map[k]);
    return;
  }
  if (k === 'x') {
    setSymmetry(!state.symmetry);
    return;
  }
  if (e.key === '[') {
    brushRange.value = String(Math.max(1, state.brushSize - 1));
    brushRange.dispatchEvent(new Event('input'));
  }
  if (e.key === ']') {
    brushRange.value = String(Math.min(16, state.brushSize + 1));
    brushRange.dispatchEvent(new Event('input'));
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') pointer.spaceDown = false;
});

/* ------------------------------------------------------------------ */
/* 视图按钮                                                             */
/* ------------------------------------------------------------------ */

document.getElementById('zoomIn').addEventListener('click', () => {
  cam.targetDist = Math.max(26, cam.targetDist * 0.85);
});
document.getElementById('zoomOut').addEventListener('click', () => {
  cam.targetDist = Math.min(160, cam.targetDist * 1.18);
});
document.getElementById('resetView').addEventListener('click', () => {
  cam.targetTheta = 0.18;
  cam.targetPhi = 0.12;
  cam.targetDist = 68;
  cam.panX = 0;
  cam.panY = 0;
});

/* ------------------------------------------------------------------ */
/* 界面语言（中文 / English / 日本語）                                  */
/* ------------------------------------------------------------------ */

const langSelect = document.getElementById('langSelect');

function applyLanguage(lang, saveIt = true) {
  state.lang = ['zh', 'en', 'ja'].includes(lang) ? lang : 'zh';
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : state.lang;
  langSelect.value = state.lang;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });

  rebuildRectMap(); // 区块标注文字跟着换语言
  buildPartsList(); // 部位名 + 内层/外层按钮
  setSymmetry(state.symmetry); // 开启 / 关闭
  edDirty = true;
  if (saveIt) scheduleSave();
}

langSelect.addEventListener('change', () => {
  applyLanguage(langSelect.value);
  toast(t('toast.lang', { lang: langSelect.options[langSelect.selectedIndex].text }));
});

/* ------------------------------------------------------------------ */
/* 主题（深色 / 浅色）                                                  */
/* ------------------------------------------------------------------ */

function applyTheme(theme, saveIt = true) {
  state.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.style.colorScheme = state.theme;
  checker = makeCheckerPattern();
  if (typeof shadow !== 'undefined') shadow.material.opacity = state.theme === 'light' ? 0.5 : 1;
  edDirty = true;
  if (saveIt) scheduleSave();
}

document.getElementById('btnTheme').addEventListener('click', () => {
  applyTheme(themeIsLight() ? 'dark' : 'light');
  toast(t(themeIsLight() ? 'toast.themeLight' : 'toast.themeDark'));
});

/* ------------------------------------------------------------------ */
/* 主循环                                                               */
/* ------------------------------------------------------------------ */

function animate() {
  requestAnimationFrame(animate);
  updateCamera();
  if (dirty) {
    texture.needsUpdate = true;
    dirty = false;
  }
  if (edDirty) {
    drawEditor();
    edDirty = false;
  }
  if (state.viewMode !== '3d') {
    const r = edCanvas.getBoundingClientRect();
    if (Math.abs(r.width - ed.w) > 1 || Math.abs(r.height - ed.h) > 1) {
      drawEditor();
    }
  }
  renderer.render(scene, camera);
}

/* ------------------------------------------------------------------ */
/* 启动                                                                 */
/* ------------------------------------------------------------------ */

let savedTheme = null;
let savedLang = null;
try {
  const rawSaved = localStorage.getItem(SAVE_KEY);
  if (rawSaved) {
    const st = JSON.parse(rawSaved).state || {};
    savedTheme = st.theme || null;
    savedLang = st.lang || null;
  }
} catch (e) {
  /* ignore */
}
applyTheme(savedTheme || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'), false);

const sysLang = (navigator.language || 'zh').toLowerCase();
applyLanguage(savedLang || (sysLang.startsWith('ja') ? 'ja' : sysLang.startsWith('zh') ? 'zh' : 'en'), false);

setColor(state.color, false);
setOpacity(1);
setTool('brush');
setGrid(true);
setSymmetry(false);
drawHueStrip();

loadSaved();

sizeSelect.value = String(state.texSize);
setAnnotations(state.annotations);
updateZoomLabel();

// 先恢复状态，再按恢复后的状态构建界面
buildPartsList();
for (const id of Object.keys(LAYOUT)) {
  for (const layer of ['base', 'overlay']) {
    skinModel.setPartVisible(id, layer, state.visible[id][layer]);
  }
}
renderRecent();
updateHistoryButtons();
setViewMode(state.viewMode);

const ro = new ResizeObserver(() => resize());
ro.observe(stage);
resize();
animate();

window.addEventListener('beforeunload', save);
