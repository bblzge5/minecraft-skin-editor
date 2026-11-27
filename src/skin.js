// 皮肤纹理与 UV 布局（Minecraft 1.8+ 64x64 格式）
export const SKIN_SIZE = 64;

// 每个部位在纹理中的“基准”原点与尺寸（单位：皮肤像素）
export const LAYOUT = {
  head: { x: 0, y: 0, w: 8, h: 8, d: 8 },
  torso: { x: 16, y: 16, w: 8, h: 12, d: 4 },
  rArm: { x: 40, y: 16, w: 4, h: 12, d: 4 },
  lArm: { x: 32, y: 48, w: 4, h: 12, d: 4 },
  rLeg: { x: 0, y: 16, w: 4, h: 12, d: 4 },
  lLeg: { x: 16, y: 48, w: 4, h: 12, d: 4 },
};

// 外层（帽子/衣服外层…）的原点
export const OVERLAY_ORIGIN = {
  head: { x: 32, y: 0 },
  torso: { x: 16, y: 32 },
  rArm: { x: 40, y: 32 },
  lArm: { x: 48, y: 48 },
  rLeg: { x: 0, y: 32 },
  lLeg: { x: 0, y: 48 },
};

export const PART_LABELS = {
  head: '头部',
  torso: '躯干',
  rArm: '右臂',
  lArm: '左臂',
  rLeg: '右腿',
  lLeg: '左腿',
};

/**
 * 计算一个立方体在皮肤纹理中的 6 个面矩形。
 * 返回顺序与几何体面顺序一致：[front, back, right, left, top, bottom]
 */
export function faceRects(p) {
  return [
    { x: p.x + p.d, y: p.y + p.d, w: p.w, h: p.h }, // front
    { x: p.x + p.d + p.w + p.d, y: p.y + p.d, w: p.w, h: p.h }, // back
    { x: p.x, y: p.y + p.d, w: p.d, h: p.h }, // right
    { x: p.x + p.d + p.w, y: p.y + p.d, w: p.d, h: p.h }, // left
    { x: p.x + p.d, y: p.y, w: p.w, h: p.d }, // top
    { x: p.x + p.d + p.w, y: p.y, w: p.w, h: p.d }, // bottom
  ];
}

/** 取得某个部位（内层/外层）的尺寸与原点 */
export function partBox(partId, model = 'classic', layer = 'base') {
  const base = LAYOUT[partId];
  const isSlimArm = model === 'slim' && (partId === 'rArm' || partId === 'lArm');
  const box = {
    x: base.x,
    y: base.y,
    w: isSlimArm ? 3 : base.w,
    h: base.h,
    d: base.d,
  };
  if (layer === 'overlay') {
    const o = OVERLAY_ORIGIN[partId];
    box.x = o.x;
    box.y = o.y;
  }
  return box;
}

export function createCanvas(w = SKIN_SIZE, h = SKIN_SIZE) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { r: 0, g: 0, b: 0 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

/** RGB -> HSV（h: 0-360, s/v: 0-1） */
export function rgbToHsv(r, g, b) {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

/** HSV -> RGB（返回 0-255 整数） */
export function hsvToRgb(h, s, v) {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

/** 与黑/白混合，amount 0-1 */
export function mixToward(rgb, target, amount) {
  return {
    r: Math.round(rgb.r + (target.r - rgb.r) * amount),
    g: Math.round(rgb.g + (target.g - rgb.g) * amount),
    b: Math.round(rgb.b + (target.b - rgb.b) * amount),
  };
}


function shade(hex, factor) {
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${Math.round(r * factor)},${Math.round(g * factor)},${Math.round(b * factor)})`;
}

/** 在指定面矩形内填充颜色 */
function fillFace(ctx, rect, color) {
  ctx.fillStyle = color;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
}

/**
 * 生成一张默认皮肤（程序化绘制，避免使用受版权保护的官方皮肤）
 */
export function createDefaultSkin() {
  const canvas = createCanvas();
  const ctx = canvas.getContext('2d');

  const skin = '#d8a07a';
  const shirt = '#3a9d99';
  const sleeve = '#2f8480';
  const pants = '#3b5590';
  const shoe = '#39302a';

  // ---- 头部 ----
  const head = partBox('head');
  const hf = faceRects(head);
  const [hfFront, hfBack, hfRight, hfLeft, hfTop, hfBottom] = hf;
  fillFace(ctx, hfFront, skin);
  fillFace(ctx, hfBack, shade(skin, 0.9));
  fillFace(ctx, hfRight, shade(skin, 0.86));
  fillFace(ctx, hfLeft, shade(skin, 0.86));
  fillFace(ctx, hfTop, '#553f2d');
  fillFace(ctx, hfBottom, shade(skin, 0.78));
  // 头发（前额与两侧）
  ctx.fillStyle = '#4a3626';
  ctx.fillRect(hfFront.x, hfFront.y, hfFront.w, 2);
  ctx.fillRect(hfFront.x, hfFront.y, 1, 4);
  ctx.fillRect(hfFront.x + hfFront.w - 1, hfFront.y, 1, 5);
  // 五官
  ctx.fillStyle = '#f4f4f4';
  ctx.fillRect(hfFront.x + 1, hfFront.y + 4, 2, 1);
  ctx.fillRect(hfFront.x + 5, hfFront.y + 4, 2, 1);
  ctx.fillStyle = '#2f5f9e';
  ctx.fillRect(hfFront.x + 2, hfFront.y + 4, 1, 1);
  ctx.fillRect(hfFront.x + 5, hfFront.y + 4, 1, 1);
  ctx.fillStyle = '#7a4a36';
  ctx.fillRect(hfFront.x + 3, hfFront.y + 6, 2, 1);

  // ---- 躯干 ----
  const torso = partBox('torso');
  const tf = faceRects(torso);
  fillFace(ctx, tf[0], shirt);
  fillFace(ctx, tf[1], shade(shirt, 0.88));
  fillFace(ctx, tf[2], shade(shirt, 0.8));
  fillFace(ctx, tf[3], shade(shirt, 0.8));
  fillFace(ctx, tf[4], shade(shirt, 1.1));
  fillFace(ctx, tf[5], shade(shirt, 0.7));
  // 衣领
  ctx.fillStyle = shade(skin, 1.02);
  ctx.fillRect(tf[0].x + 2, tf[0].y, 4, 1);

  // ---- 手臂 ----
  for (const id of ['rArm', 'lArm']) {
    const b = partBox(id);
    const f = faceRects(b);
    fillFace(ctx, f[0], shirt);
    fillFace(ctx, f[1], shade(shirt, 0.88));
    fillFace(ctx, f[2], shade(shirt, 0.8));
    fillFace(ctx, f[3], shade(shirt, 0.8));
    fillFace(ctx, f[4], shade(shirt, 1.1));
    fillFace(ctx, f[5], shade(shirt, 0.7));
    // 袖子以下露出手臂
    const sleeveLen = 4;
    for (const rect of f) {
      if (rect.h === b.h) {
        ctx.fillStyle = skin;
        ctx.fillRect(rect.x, rect.y + sleeveLen, rect.w, rect.h - sleeveLen - 1);
        ctx.fillStyle = shade(skin, 0.9);
        ctx.fillRect(rect.x, rect.y + rect.h - 1, rect.w, 1);
      }
    }
  }

  // ---- 腿 ----
  for (const id of ['rLeg', 'lLeg']) {
    const b = partBox(id);
    const f = faceRects(b);
    fillFace(ctx, f[0], pants);
    fillFace(ctx, f[1], shade(pants, 0.86));
    fillFace(ctx, f[2], shade(pants, 0.78));
    fillFace(ctx, f[3], shade(pants, 0.78));
    fillFace(ctx, f[4], shade(pants, 1.1));
    fillFace(ctx, f[5], shoe);
    for (const rect of f) {
      if (rect.h === b.h) {
        ctx.fillStyle = shoe;
        ctx.fillRect(rect.x, rect.y + rect.h - 3, rect.w, 3);
      }
    }
  }

  return canvas;
}

/**
 * 64x32 老格式 -> 64x64 新格式
 */
export function convertLegacySkin(src) {
  const out = createCanvas();
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);

  const mirrorBlock = (sx, sy) => {
    const tmp = createCanvas(16, 16);
    const tctx = tmp.getContext('2d');
    tctx.imageSmoothingEnabled = false;
    tctx.drawImage(src, sx, sy, 16, 16, 0, 0, 16, 16);
    const flipped = createCanvas(16, 16);
    const fctx = flipped.getContext('2d');
    fctx.imageSmoothingEnabled = false;
    fctx.translate(16, 0);
    fctx.scale(-1, 1);
    fctx.drawImage(tmp, 0, 0);
    return flipped;
  };

  // 左腿 <- 右腿镜像
  ctx.clearRect(16, 48, 16, 16);
  ctx.drawImage(mirrorBlock(0, 16), 16, 48);
  // 左臂 <- 右臂镜像
  ctx.clearRect(32, 48, 16, 16);
  ctx.drawImage(mirrorBlock(40, 16), 32, 48);

  return out;
}

/** 缩放画布（像素风，最近邻） */
export function scaleCanvas(src, size) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, size, size);
  return c;
}

/**
 * 把任意图片规整成皮肤画布，返回 { canvas, size }
 * - 64×64 -> 原样
 * - 128×128 -> 原样（HD 皮肤）
 * - 64×32 -> 老格式转换
 * - 其他 -> 缩放到 targetSize
 */
export function normalizeSkinImage(img, targetSize = SKIN_SIZE) {
  if (img.width === 64 && img.height === 32) {
    const c = convertLegacySkin(img);
    return { canvas: targetSize === SKIN_SIZE ? c : scaleCanvas(c, targetSize), size: targetSize };
  }
  const square = img.width === img.height;
  const detected = square && (img.width === 64 || img.width === 128) ? img.width : targetSize;
  const out = createCanvas(detected, detected);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = img.width > detected;
  ctx.drawImage(img, 0, 0, detected, detected);
  return { canvas: out, size: detected };
}

/**
 * 皮肤纹理对象：负责像素读写、笔刷、填充、撤销快照
 * size 可以是 64（原版）或 128（HD）
 */
export class SkinTexture {
  constructor(size = SKIN_SIZE) {
    this.size = size;
    this.canvas = createCanvas(size, size);
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.ctx.imageSmoothingEnabled = false;
  }

  /** 改变画布尺寸，原有内容按最近邻缩放保留 */
  resize(size) {
    if (size === this.size) return;
    const snapshot = createCanvas(this.size, this.size);
    snapshot.getContext('2d').drawImage(this.canvas, 0, 0);
    this.canvas.width = size;
    this.canvas.height = size;
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(snapshot, 0, 0, this.size, this.size, 0, 0, size, size);
    this.ctx = ctx;
    this.size = size;
  }

  /** 新建空白皮肤 */
  clear() {
    this.ctx.clearRect(0, 0, this.size, this.size);
  }

  loadFromCanvas(src) {
    this.ctx.clearRect(0, 0, this.size, this.size);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, this.size, this.size);
  }

  snapshot() {
    return this.ctx.getImageData(0, 0, this.size, this.size);
  }

  restore(imageData) {
    this.ctx.putImageData(imageData, 0, 0);
  }

  getPixel(x, y) {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return [0, 0, 0, 0];
    return Array.from(this.ctx.getImageData(x, y, 1, 1).data);
  }

  /** 透明画布上取色（用于吸管） */
  pick(x, y) {
    const [r, g, b, a] = this.getPixel(x, y);
    return { hex: rgbToHex(r, g, b), alpha: a / 255 };
  }

  /**
   * 绘制方块像素块（一次一笔的“去重”由调用方负责）
   */
  stampPixels(pixels, rgb, alpha, erase = false) {
    if (!pixels.length) return;
    if (erase) {
      for (const [x, y] of pixels) {
        this.ctx.clearRect(x, y, 1, 1);
      }
      return;
    }
    this.ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`;
    for (const [x, y] of pixels) {
      this.ctx.fillRect(x, y, 1, 1);
    }
  }

  /** 取得某个矩形范围内的 ImageData 拷贝（用于填充） */
  fillAt(x, y, bounds, rgb, alpha) {
    const size = this.size;
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const b = bounds || { x: 0, y: 0, w: size, h: size };
    const x0 = Math.max(0, Math.floor(b.x));
    const y0 = Math.max(0, Math.floor(b.y));
    const x1 = Math.min(size, Math.floor(b.x + b.w));
    const y1 = Math.min(size, Math.floor(b.y + b.h));
    if (x < x0 || x >= x1 || y < y0 || y >= y1) return;

    const img = this.ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
    const data = img.data;
    const w = img.width;
    const idx = (px, py) => ((py - y0) * w + (px - x0)) * 4;
    const start = idx(x, y);
    const target = [data[start], data[start + 1], data[start + 2], data[start + 3]];
    const fill = [rgb.r, rgb.g, rgb.b, Math.round(alpha * 255)];
    const tol = 12;

    const match = (i) =>
      Math.abs(data[i] - target[0]) <= tol &&
      Math.abs(data[i + 1] - target[1]) <= tol &&
      Math.abs(data[i + 2] - target[2]) <= tol &&
      Math.abs(data[i + 3] - target[3]) <= tol;

    if (match(start) && target[0] === fill[0] && target[1] === fill[1] && target[2] === fill[2] && target[3] === fill[3]) {
      return;
    }

    const stack = [[x, y]];
    const seen = new Uint8Array(w * (y1 - y0));
    while (stack.length) {
      const [px, py] = stack.pop();
      if (px < x0 || px >= x1 || py < y0 || py >= y1) continue;
      const si = (py - y0) * w + (px - x0);
      if (seen[si]) continue;
      const i = si * 4;
      if (!match(i)) continue;
      seen[si] = 1;
      data[i] = fill[0];
      data[i + 1] = fill[1];
      data[i + 2] = fill[2];
      data[i + 3] = fill[3];
      stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
    this.ctx.putImageData(img, x0, y0);
  }

  toDataURL() {
    return this.canvas.toDataURL('image/png');
  }
}
