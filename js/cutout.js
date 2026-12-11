// Cuts the background away from a motorcycle photo, all in the browser, and returns a trimmed PNG.
// Uses @imgly/background-removal (AGPL-3.0), loaded on demand from a CDN. The first use downloads
// the model (tens of MB); after that the browser has it cached.
const LIB = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm';
let libPromise = null;

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not an image the browser can read')); };
    img.src = url;
  });
}
function toCanvas(img, max) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
/** Crops the transparent margins so the wheels sit on the bottom edge of the image. */
function trim(c) {
  const ctx = c.getContext('2d'), { width: w, height: h } = c, d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  const o = document.createElement('canvas');
  o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}
/**
 * Levels the bike: finds where the rear and front tyres touch down (the lowest solid pixel in the outer
 * thirds of the outline, which skips a side stand hanging in the middle) and rotates the picture so both
 * sit on the same line. Photos taken at a slant otherwise leave one wheel floating above the bottom edge.
 */
export function level(c) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const solid = (x, y) => d[(y * w + x) * 4 + 3] > 128;
  let x0 = w, x1 = -1;
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (solid(x, y)) { if (x < x0) x0 = x; x1 = x; break; }
  if (x1 - x0 < 30) return c;
  const span = (x1 - x0) * 0.3;
  const lowest = (from, to) => { let best = null; for (let x = Math.round(from); x <= Math.round(to); x++) for (let y = h - 1; y >= 0; y--) if (solid(x, y)) { if (!best || y > best.y) best = { x, y }; break; } return best; };
  const rear = lowest(x0, x0 + span), front = lowest(x1 - span, x1);
  if (!rear || !front) return c;
  const angle = Math.atan2(front.y - rear.y, front.x - rear.x);
  if (Math.abs(angle) < 0.006 || Math.abs(angle) > 0.35) return c; // under a third of a degree: fine as is; over 20: not a ground line
  const o = document.createElement('canvas'), pad = Math.ceil(Math.abs(Math.sin(angle)) * Math.max(w, h)) + 2;
  o.width = w + pad * 2; o.height = h + pad * 2;
  const ctx = o.getContext('2d');
  ctx.translate(o.width / 2, o.height / 2); ctx.rotate(-angle); ctx.drawImage(c, -w / 2, -h / 2);
  return o;
}

/**
 * Clean-up after the model. It tends to keep background that shows through gaps (grass between spokes,
 * wall under the engine) and to leave a haze at the edges. Sizeable patches close to the removed
 * backdrop's average colour are cleared, and near-transparent edge pixels are snapped clear or solid.
 *   bgMatch 0-100: how close to the backdrop colour a patch must be to go. Higher clears more, and on a
 *                  dark backdrop starts eating black seats and frames. 0 turns this step off.
 *   edge 0-127:    how hard the edge is snapped. 0 leaves the model's soft edge.
 */
function refine(src, cut, bgMatch = 8, edge = 40) {
  const w = cut.width, h = cut.height, octx = cut.getContext('2d'), img = octx.getImageData(0, 0, w, h), d = img.data;
  const sc = document.createElement('canvas'); sc.width = w; sc.height = h;
  const sctx = sc.getContext('2d'); sctx.drawImage(src, 0, 0, w, h);
  const o = sctx.getImageData(0, 0, w, h).data, n = w * h;
  let r = 0, g = 0, b = 0, c = 0;
  if (bgMatch > 0) for (let i = 0; i < n; i++) if (d[i * 4 + 3] < 16) { r += o[i * 4]; g += o[i * 4 + 1]; b += o[i * 4 + 2]; c++; }
  if (c > n * 0.03) {
    r /= c; g /= c; b /= c;
    const tol = bgMatch * 2.2, like = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (d[i * 4 + 3] >= 16) {
      const dr = o[i * 4] - r, dg = o[i * 4 + 1] - g, db = o[i * 4 + 2] - b;
      if (Math.sqrt((dr * dr + dg * dg + db * db) / 3) < tol) like[i] = 1;
    }
    const seen = new Uint8Array(n), minArea = Math.max(40, n * 0.002), stack = [];
    for (let i = 0; i < n; i++) {
      if (!like[i] || seen[i]) continue;
      const comp = []; stack.push(i); seen[i] = 1;
      while (stack.length) {
        const j = stack.pop(); comp.push(j); const x = j % w, y = (j - x) / w;
        if (x > 0 && like[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; stack.push(j - 1); }
        if (x < w - 1 && like[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; stack.push(j + 1); }
        if (y > 0 && like[j - w] && !seen[j - w]) { seen[j - w] = 1; stack.push(j - w); }
        if (y < h - 1 && like[j + w] && !seen[j + w]) { seen[j + w] = 1; stack.push(j + w); }
      }
      if (comp.length >= minArea) for (const j of comp) d[j * 4 + 3] = 0;
    }
  }
  if (edge > 0) for (let i = 3; i < d.length; i += 4) { if (d[i] < edge) d[i] = 0; else if (d[i] > 255 - edge) d[i] = 255; }
  octx.putImageData(img, 0, 0);
  return cut;
}

/**
 * @param {Blob} blob a photo
 * @returns {Promise<{mime:string, data:string}>} a small transparent image as base64: WebP where the browser can
 * write it (about 50 KB), PNG otherwise. It only ever shows about 100 px tall, and the site loads every bike's at once.
 */
/** Trims, shrinks and encodes a finished cutout: WebP where the browser can write it, PNG otherwise. */
export function finish(c) {
  const done = toCanvas(trim(c), 560);
  if (done.width < 40 || done.height < 20) throw new Error('No motorcycle could be picked out of that photo.');
  let url = done.toDataURL('image/webp', 0.86);
  if (!url.startsWith('data:image/webp')) url = toCanvas(done, 440).toDataURL('image/png'); // Safari cannot write WebP
  return { mime: url.slice(5, url.indexOf(';')), data: url.split(',')[1] };
}

/** A cutout image (data: address) as a canvas the editor's eraser can paint on. */
export async function toEditable(src) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('The cutout could not be opened for erasing.')); i.src = src; });
  return toCanvas(img, 1400);
}

export async function cutOut(blob, onProgress = () => {}, { cleanup = 8, edge = 40 } = {}) {
  const small = toCanvas(await loadImage(blob), 1280);
  libPromise = libPromise || import(LIB);
  let lib;
  try { lib = await libPromise; } catch (e) { libPromise = null; throw new Error('The cutout tool could not be downloaded. Check the connection and try again.'); }
  const removeBackground = lib.removeBackground || lib.default;
  const src = await new Promise(res => small.toBlob(res, 'image/png'));
  const files = new Map();
  const progress = (key, cur, total) => { if (/^fetch/.test(key) && total) { files.set(key, cur / total); onProgress([...files.values()].reduce((a, b) => a + b, 0) / files.size); } };
  const run = async () => { try { return await removeBackground(src, { progress, model: 'isnet', proxyToWorker: true }); } catch { return removeBackground(src, { progress, model: 'isnet' }); } };
  const out = await Promise.race([run(), new Promise((_, rej) => setTimeout(() => rej(new Error('The cutout took too long. Try again, or try a smaller photo.')), 180000))]);
  const cut = toCanvas(await loadImage(out), 1280);
  return finish(level(refine(small, cut, cleanup, edge)));
}
