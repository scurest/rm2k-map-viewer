// All images in RM2000 are 8bpp index color. When
// transparency is enabled (eg for chipsets or charsets),
// the first palette index is always the transparent color.
// This requires special loading code for PNG/BMP images.

/**
 * Patches a PNG bytestream with a tRNS that makes the first
 * palette entry transparent. Replaces any existing tRNS.
 * Non-indexed color images are returned as-is.
 *
 * @param {Uint8Array} input
 * @returns {Uint8Array}
 */
function patchPNGTransparency(input) {
  let off = 0;
  let plteEnd = -1;
  let trnsStart = -1;
  let trnsLen = 0;
  let type, nextOff;

  const magic = String.fromCharCode(...input.subarray(0, 8));
  if (magic !== "\x89PNG\x0D\x0A\x1A\x0A")
    return input;
  off += 8;

  function grabPNGChunk(data, offset) {
    const len = (
      (data[offset] << 24) |
      (data[offset + 1] << 16) |
      (data[offset + 2] << 8) |
      data[offset + 3]
    ) >>> 0;
    const type = String.fromCharCode(...data.subarray(offset + 4, offset + 8));
    const nextOff = offset + 12 + len;
    return [type, nextOff];
  }

  [type, nextOff] = grabPNGChunk(input, off);
  if (type !== "IHDR")
    return input;
  const colorType = input[off + 17];
  const isIndexedColor = colorType === 3;
  if (!isIndexedColor)
    return input;
  off = nextOff;

  while (off < input.length) {
    [type, nextOff] = grabPNGChunk(input, off);
    if (type === "PLTE")
      plteEnd = nextOff;
    else if (type === "tRNS") {
      trnsStart = off;
      trnsLen = nextOff - off;
    } else if (type === "IDAT")
      break;
    off = nextOff;
  }

  if (plteEnd === -1)
    return input;

  if (trnsStart === -1)
    trnsStart = plteEnd;

  const newTrns = [
    0x00, 0x00, 0x00, 0x01, // length = 1
    0x74, 0x52, 0x4E, 0x53, // type = "tRNS"
    0x00,                   // first palette alpha = 0
    0x40, 0xE6, 0xD8, 0x66, // crc
  ];

  const output = new Uint8Array(input.length + newTrns.length - trnsLen);
  output.set(input.subarray(0, trnsStart), 0);
  output.set(newTrns, trnsStart);
  output.set(input.subarray(trnsStart + trnsLen), trnsStart + newTrns.length);
  return output;
}

/**
 * Decodes an RPG Maker XYZ file to an OffscreenCanvas.
 */
async function decodeXYZ(bytes, isOpaque) {
  const magic = String.fromCharCode(...bytes.subarray(0, 4));
  if (magic !== 'XYZ1')
    throw new Error('XYZ: not an XYZ file, wrong magic');

  const w = bytes[4] | (bytes[5] << 8);
  const h = bytes[6] | (bytes[7] << 8);

  const compressed = bytes.subarray(8);
  const ds = new DecompressionStream("deflate");
  const stream = new Blob([compressed]).stream().pipeThrough(ds);
  const data = await new Response(stream).bytes();

  const paletteSize = 256 * 3;
  if (data.length !== paletteSize + w * h)
    throw new Error('XYZ: wrong decompressed size');

  const pal8 = new Uint8Array(4 * 256);
  const pal32 = new Uint32Array(pal8.buffer);
  for (let i = 0; i < 256; i++) {
    pal8[4*i] = data[3*i];
    pal8[4*i + 1] = data[3*i + 1];
    pal8[4*i + 2] = data[3*i + 2];
    pal8[4*i + 3] = 255;
  }

  if (!isOpaque)
    pal8[3] = 0;  // palette index 0 alpha = 0

  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d");
  const imgData = ctx.createImageData(w, h);
  const buf8 = imgData.data;
  const buf32 = new Uint32Array(buf8.buffer);

  for (let i = 0, j = paletteSize, n = w*h; i < n; i++, j++)
    buf32[i] = pal32[data[j]];

  ctx.putImageData(imgData, 0, 0);

  return canvas;
}

/**
 * Decodes an 8bpp indexed color BMP to an OffscreenCanvas.
 * Returns null for unsupported BMPs.
 */
// TODO: purely vibe coded, test this
function decode8bppBMP(bytes, isOpaque) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // --- BITMAPFILEHEADER (14 bytes) ---
  if (view.getUint16(0, true) !== 0x4D42) return null; // "BM"

  const pixelOffset = view.getUint32(10, true);

  // --- BITMAPINFOHEADER ---
  const infoHeaderSize = view.getUint32(14, true);
  if (infoHeaderSize < 40) return null;

  const width = view.getInt32(18, true);
  const height = view.getInt32(22, true);
  const planes = view.getUint16(26, true);
  const bpp = view.getUint16(28, true);
  const compression = view.getUint32(30, true);
  const colorsUsed = view.getUint32(46, true);

  if (planes !== 1 || bpp !== 8 || compression !== 0) return null;

  const absHeight = Math.abs(height);
  const topDown = height < 0;

  // --- Palette ---
  const paletteStart = 14 + infoHeaderSize;
  const paletteSize = colorsUsed || 256;

  const pal8 = new Uint8Array(4 * 256);
  const pal32 = new Uint32Array(pal8.buffer);
  for (let i = 0; i < paletteSize; i++) {
    const p = paletteStart + i * 4;
    pal8[4 * i + 3] = 255;
    pal8[4 * i + 2] = view.getUint8(p);      // blue
    pal8[4 * i + 1] = view.getUint8(p + 1);  // green
    pal8[4 * i + 0] = view.getUint8(p + 2);  // red
  }

  if (!isOpaque)
    pal8[3] = 0;  // palette index 0 alpha = 0

  // --- Pixels ---
  const rowSize = ((width + 3) & ~3); // rows padded to 4 bytes

  const canvas = new OffscreenCanvas(width, absHeight);
  const ctx = canvas.getContext("2d");
  const imgData = ctx.createImageData(width, absHeight);
  const buf8 = imgData.data;
  const buf32 = new Uint32Array(buf8.buffer);

  let i = 0;
  for (let y = 0; y < absHeight; y++) {
    const srcY = topDown ? y : absHeight - 1 - y;
    const rowStart = pixelOffset + srcY * rowSize;

    for (let x = 0; x < width; x++)
      buf32[i++] = pal32[view.getUint8(rowStart + x)];
  }

  ctx.putImageData(imgData, 0, 0);

  return canvas;
}

async function loadBitmap(project, path) {
  // A '?opaque' path suffix requests a non-transparent
  // image, ie. palette entry 0 is opaque.
  const isOpaque = path.endsWith('?opaque');
  if (isOpaque) {
    path = path.replace(/\?opaque$/g, '');
  }

  const bytes = await project.loadImage(path);
  const magic2 = String.fromCharCode(...bytes.subarray(0, 2));
  const magic4 = String.fromCharCode(...bytes.subarray(0, 4));

  if (magic4 === '\x89PNG') {
    if (isOpaque) {
      // Assume the PNG can be used as-is, although this is
      // not strictly accurate...
      return await createImageBitmap(new Blob([bytes]));
    } else {
      const patched = patchPNGTransparency(bytes);
      return await createImageBitmap(new Blob([patched]));
    }
  }

  if (magic4 === 'XYZ1') {
    const canvas = await decodeXYZ(bytes, isOpaque);
    return await createImageBitmap(canvas);
  }

  if (magic2 === 'BM') {
    const canvas = decode8bppBMP(bytes, isOpaque);
    if (canvas)
      return await createImageBitmap(canvas);
  }

  return await createImageBitmap(new Blob([bytes]));
}

export default loadBitmap;
