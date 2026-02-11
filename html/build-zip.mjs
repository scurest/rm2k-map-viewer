const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) {
    crc = crcTable[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/**
 * Builds an uncompressed ZIP file from a map of filename=>contents.
 * @returns Blob containing the ZIP
 */
function buildZip(files) {
  const encoder = new TextEncoder('ascii');
  const chunks = [];
  const centralDirectory = [];
  let offset = 0;

  function push(buf) {
    chunks.push(buf);
    offset += buf.length;
  }

  // --- Local files ---
  for (const [name, value] of Object.entries(files)) {
    const filename = encoder.encode(name);
    const data =
      value instanceof Uint8Array ? value : new Uint8Array(value);

    const crc = crc32(data);
    const localHeader = new Uint8Array(30 + filename.length);

    const view = new DataView(localHeader.buffer);
    view.setUint32(0, 0x04034b50, true); // Local file header sig
    view.setUint16(4, 20, true);        // Version needed
    view.setUint16(6, 0, true);         // Flags
    view.setUint16(8, 0, true);         // Compression: store
    view.setUint16(10, 0, true);        // Mod time
    view.setUint16(12, 0, true);        // Mod date
    view.setUint32(14, crc, true);
    view.setUint32(18, data.length, true);
    view.setUint32(22, data.length, true);
    view.setUint16(26, filename.length, true);
    view.setUint16(28, 0, true);         // Extra length

    localHeader.set(filename, 30);

    const localOffset = offset;
    push(localHeader);
    push(data);

    // --- Central directory entry ---
    const cd = new Uint8Array(46 + filename.length);
    const cdView = new DataView(cd.buffer);
    cdView.setUint32(0, 0x02014b50, true); // Central dir sig
    cdView.setUint16(4, 20, true);         // Version made by
    cdView.setUint16(6, 20, true);         // Version needed
    cdView.setUint16(8, 0, true);
    cdView.setUint16(10, 0, true);
    cdView.setUint16(12, 0, true);
    cdView.setUint16(14, 0, true);
    cdView.setUint32(16, crc, true);
    cdView.setUint32(20, data.length, true);
    cdView.setUint32(24, data.length, true);
    cdView.setUint16(28, filename.length, true);
    cdView.setUint16(30, 0, true);
    cdView.setUint16(32, 0, true);
    cdView.setUint16(34, 0, true);
    cdView.setUint16(36, 0, true);
    cdView.setUint32(38, 0, true);
    cdView.setUint32(42, localOffset, true);

    cd.set(filename, 46);
    centralDirectory.push(cd);
  }

  const centralStart = offset;
  for (const cd of centralDirectory) push(cd);
  const centralSize = offset - centralStart;

  // --- End of central directory ---
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, centralDirectory.length, true);
  eocdView.setUint16(10, centralDirectory.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, centralStart, true);
  eocdView.setUint16(20, 0, true);

  push(eocd);

  // --- Concatenate ---
  return new Blob(chunks, { type: 'application/zip' });
}

export default buildZip;
