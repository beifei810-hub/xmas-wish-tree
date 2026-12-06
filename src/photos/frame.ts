import * as THREE from 'three';

const MAX_EDGE_DESKTOP = 768;
const MAX_EDGE_PHONE = 480;
const MAX_PIXELS = 24_000_000;

async function headerSize(file: Blob): Promise<{ width: number; height: number } | null> {
  const head = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
  if (head.length > 24 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
    const width = ((head[16] << 24) | (head[17] << 16) | (head[18] << 8) | head[19]) >>> 0;
    const height = ((head[20] << 24) | (head[21] << 16) | (head[22] << 8) | head[23]) >>> 0;
    return width && height ? { width, height } : null;
  }
  if (head.length > 4 && head[0] === 0xff && head[1] === 0xd8) {
    let offset = 2;
    while (offset + 8 < head.length) {
      if (head[offset] !== 0xff) break;
      const marker = head[offset + 1];
      const length = (head[offset + 2] << 8) | head[offset + 3];
      if (marker >= 0xc0 && marker <= 0xc3) {
        const height = (head[offset + 5] << 8) | head[offset + 6];
        const width = (head[offset + 7] << 8) | head[offset + 8];
        return width && height ? { width, height } : null;
      }
      if (length < 2) break;
      offset += 2 + length;
    }
  }
  return null;
}

export async function preparePhoto(file: Blob, phone = false): Promise<Blob> {
  const named = file as Blob & { name?: string };
  const name = named.name ?? '';
  const typeOk = !file.type || file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(name);
  if (!typeOk) throw new Error('这张图片读不了，请换 jpg 或 png。');
  if (file.size > 12 * 1024 * 1024) throw new Error('图片请小于 12 MB。');
  const known = await headerSize(file);
  if (known && known.width * known.height > MAX_PIXELS) {
    throw new Error('这张图片太大，请换一张小一些的。');
  }
  const maxEdge = phone ? MAX_EDGE_PHONE : MAX_EDGE_DESKTOP;
  const scale = known ? Math.min(1, maxEdge / Math.max(known.width, known.height)) : 1;
  const targetW = known ? Math.max(1, Math.round(known.width * scale)) : undefined;
  const targetH = known ? Math.max(1, Math.round(known.height * scale)) : undefined;
  let bitmap: ImageBitmap;
  try {
    bitmap = targetW && targetH && targetW !== known?.width
      ? await createImageBitmap(file, { resizeWidth: targetW, resizeHeight: targetH, resizeQuality: 'medium' })
      : await createImageBitmap(file);
  } catch {
    throw new Error('这张图片读不了，请换 jpg 或 png。');
  }
  if (bitmap.width * bitmap.height > MAX_PIXELS) {
    bitmap.close();
    throw new Error('这张图片太大，请换一张小一些的。');
  }
  const fitted = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * fitted));
  const height = Math.max(1, Math.round(bitmap.height * fitted));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('这张图片处理失败。');
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.86);
  });
  if (!blob) throw new Error('这张图片处理失败。');
  return blob;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 薄薄一圈象牙色卡纸，不是拍立得。照片挂在树枝上时用。 */
export async function frameTexture(blob: Blob, phone = false): Promise<THREE.CanvasTexture> {
  const bitmap = await createImageBitmap(blob);
  const width = phone ? 320 : 480;
  const height = phone ? 372 : 560;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('无法制作相框');
  }
  ctx.clearRect(0, 0, width, height);
  roundRect(ctx, 1, 1, width - 2, height - 2, 18);
  ctx.fillStyle = '#f4efe4';
  ctx.fill();

  const pad = 16;
  const iw = width - pad * 2;
  const ih = height - pad * 2;
  const cover = Math.max(iw / bitmap.width, ih / bitmap.height);
  const dw = bitmap.width * cover;
  const dh = bitmap.height * cover;
  ctx.save();
  roundRect(ctx, pad, pad, iw, ih, 10);
  ctx.clip();
  ctx.drawImage(bitmap, pad + (iw - dw) / 2, pad + (ih - dh) / 2, dw, dh);
  ctx.restore();
  bitmap.close();

  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(217, 179, 112, 0.9)';
  roundRect(ctx, 1, 1, width - 2, height - 2, 18);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** White-border polaroid for album cards on the tree. */
export async function polaroidTextureFromUrl(url: string, phone = false): Promise<THREE.CanvasTexture> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('photo missing');
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  const width = phone ? 192 : 256;
  const height = phone ? 234 : 312;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('无法制作相框');
  }
  ctx.fillStyle = '#f6f1e6';
  ctx.fillRect(0, 0, width, height);
  const padX = Math.round(width * 0.07);
  const padTop = Math.round(width * 0.07);
  const padBottom = Math.round(height * 0.2);
  const iw = width - padX * 2;
  const ih = height - padTop - padBottom;
  const cover = Math.max(iw / bitmap.width, ih / bitmap.height);
  const dw = bitmap.width * cover;
  const dh = bitmap.height * cover;
  ctx.save();
  ctx.beginPath();
  ctx.rect(padX, padTop, iw, ih);
  ctx.clip();
  ctx.drawImage(bitmap, padX + (iw - dw) / 2, padTop + (ih - dh) / 2, dw, dh);
  ctx.restore();
  bitmap.close();
  ctx.strokeStyle = 'rgba(212, 168, 74, 0.85)';
  ctx.lineWidth = Math.max(2, Math.round(width * 0.012));
  ctx.strokeRect(padX + 1, padTop + 1, iw - 2, ih - 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
