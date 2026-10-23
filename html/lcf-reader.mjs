// Generated from liblcf's fields.csv

const IS_LITTLE_ENDIAN =
  new Uint8Array(new Uint16Array([0x1234]).buffer)[0] === 0x34;

/**
 * Reader for RM2k binary LCF data files.
 */
class LcfReader {
  constructor(data, textDecoder) {
    this.data = data instanceof Uint8Array ? data : new Uint8Array(data);
    this.off = 0;
    this.textDecoder = textDecoder;
  }

  skip(count) {
    this.off += count;
  }

  readBytes(len) {
    const bytes = this.data.subarray(this.off, this.off + len);
    this.off += len;
    return bytes;
  }

  readString(len) {
    if (len === 0) return "";
    const bytes = this.readBytes(len);
    return this.textDecoder.decode(bytes);
  }

  readBool() {
    const b = this.data[this.off++];
    return b !== 0;
  }

  readInt8() {
    const value = this.data[this.off++];
    return (value << 24) >> 24;  // uint8 -> int8
  }

  readUint16() {
    const value = this.data[this.off] | (this.data[this.off + 1] << 8);
    this.off += 2;
    return value;
  }

  readInt16() {
    const value = this.data[this.off] | (this.data[this.off + 1] << 8);
    this.off += 2;
    return (value << 16) >> 16;  // uint16 -> uint32
  }

  readUint32() {
    return this.readInt32() >>> 0;
  }

  readInt32() {
    const value =
    this.data[this.off] | (this.data[this.off + 1] << 8) |
    (this.data[this.off + 2] << 16) | (this.data[this.off + 3] << 24);
    this.off += 4;
    return value;
  }

  // LEB-like variable-width encoding for int32
  readInt() {
    let value = this.data[this.off++];
    if (value < 128) return value;    // fast path
    value &= 0x7F;
    for (let i = 0; i < 4; i++) {
      const c = this.data[this.off++];
      value = (value << 7) | (c & 0x7F);
      if (c < 128) return value;
    }
    return 0;                         // shouldn't happen
  }

  readDouble() {
    const view = new DataView(this.data.buffer, this.data.byteOffset, this.data.length);
    const value = view.getFloat64(this.off, true);
    this.off += 8;
    return value;
  }

  // Reads a potentially-sparse array. Often 1 based, ie.
  // arr[0] is <empty slot>.
  readArray(structName) {
    const arr = [];
    const n = this.readInt();

    for (let i = 0; i < n; i++) {
      const index = this.readInt();
      arr[index] = this["read" + structName]();
    }

    return arr;
  }

  readVector(elemType, length) {
    const vec = [];
    const endOff = this.off + length;

    const readFn = this["read" + elemType];
    while (this.off < endOff)
      vec.push(readFn.call(this));

    return vec;
  }

  readVectorInt16(length) {
    if (length % 2 !== 0)
      throw new Error("LCF: attempt to read VecInt16 with odd byte length");

    const bytes = this.readBytes(length);

    // Fast path: direct memcpy
    if (IS_LITTLE_ENDIAN)
      return new Int16Array(bytes.slice().buffer);

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const count = (length / 2)|0;
    const vec = new Int16Array(count);
    for (let i = 0; i < count; i++)
      vec[i] = view.getInt16(2 * i, true);
    return vec;
  }

  checkMagic(expectedMagic) {
    const len = expectedMagic.length;
    const actualMagic = String.fromCharCode(...this.readBytes(len));
    if (actualMagic !== expectedMagic)
      throw new Error(`LCF: expected magic "${expectedMagic}"`);
  }

  readLDB() {
    this.checkMagic("\x0BLcfDataBase");
    return this.readDatabase();
  }

  readLMT() {
    this.checkMagic("\x0ALcfMapTree");
    return this.readTreeMap();
  }

  readLMU() {
    this.checkMagic("\x0ALcfMapUnit");
    return this.readMap();
  }

  readRect() {
    const s = {};
    s.l = this.readUint32();
    s.t = this.readUint32();
    s.r = this.readUint32();
    s.b = this.readUint32();
    return s;
  }

  readTreeMap() {
    const s = {};

    s.maps = this.readArray("MapInfo");

    s.treeOrder = [];
    const n = this.readInt();
    for (let i = 0; i < n; ++i)
      s.treeOrder.push(this.readInt());

    s.activeNode = this.readInt();
    s.start = this.readStart();

    return s;
  }

  readChipset() {
    const s = {};
    s.name = "";
    s.chipsetName = "";
    s.terrainData = [];
    s.passableDataLower = [];
    s.passableDataUpper = [];
    s.animationType = 0;
    s.animationSpeed = 0;

    while (true) {
      const idx = this.readInt();
      if (idx === 0) break;
      const len = this.readInt();
      switch (idx) {
        case 0x01: s.name = this.readString(len); break;
        case 0x02: s.chipsetName = this.readString(len); break;
        case 0x03: s.terrainData = this.readVectorInt16(len); break;
        case 0x04: s.passableDataLower = Array.from(this.readBytes(len)); break;
        case 0x05: s.passableDataUpper = Array.from(this.readBytes(len)); break;
        case 0x0B: s.animationType = this.readInt(); break;
        case 0x0C: s.animationSpeed = this.readInt(); break;
        default:   this.skip(len);
      }
    }

    if (s.terrainData.length === 0)
      s.terrainData = Array(162).fill(1);

    if (s.passableDataLower.length === 0)
      s.passableDataLower = Array(162).fill(15);

    if (s.passableDataUpper.length === 0) {
      s.passableDataUpper = Array(144).fill(15);
      s.passableDataUpper[0] = 31;
    }

    return s;
  }

  readTerrain() {
    const s = {};
    s.bushDepth = 0;

    while (true) {
      const idx = this.readInt();
      if (idx === 0) break;
      const len = this.readInt();
      switch (idx) {
        case 0x0B: s.bushDepth = this.readInt(); break;
        default:   this.skip(len);
      }
    }

    return s;
  }

  readDatabase() {
    const s = {};
    s.terrains = [];
    s.chipsets = [];

    while (this.off < this.data.length) {
      const idx = this.readInt();
      if (idx === 0) break;
      const len = this.readInt();
      switch (idx) {
        case 0x10: s.terrains = this.readArray("Terrain"); break;
        case 0x14: s.chipsets = this.readArray("Chipset"); break;
        default:   this.skip(len);
      }
    }

    return s;
  }

  readMapInfo() {
    const s = {};
    s.name = "";
    s.parentMap = 0;
    s.indentation = 0;
    s.type = -1;
    s.backgroundType = 0;
    s.backgroundName = "";
    s.areaRect = null;

    while (true) {
      const idx = this.readInt();
      if (idx === 0) break;
      const len = this.readInt();
      switch (idx) {
        case 0x01: s.name = this.readString(len); break;
        case 0x02: s.parentMap = this.readInt(); break;
        case 0x03: s.indentation = this.readInt(); break;
        case 0x04: s.type = this.readInt(); break;
        case 0x15: s.backgroundType = this.readInt(); break;
        case 0x16: s.backgroundName = this.readString(len); break;
        case 0x33: s.areaRect = this.readRect(); break;
        default:   this.skip(len);
      }
    }

    return s;
  }

  readStart() {
    const s = {};
    s.partyMapId = 0;
    s.partyX = 0;
    s.partyY = 0;
    s.boatMapId = 0;
    s.boatX = 0;
    s.boatY = 0;
    s.shipMapId = 0;
    s.shipX = 0;
    s.shipY = 0;
    s.airshipMapId = 0;
    s.airshipX = 0;
    s.airshipY = 0;

    while (true) {
      const idx = this.readInt();
      if (idx === 0) break;
      const len = this.readInt();
      switch (idx) {
        case 0x01: s.partyMapId = this.readInt(); break;
        case 0x02: s.partyX = this.readInt(); break;
        case 0x03: s.partyY = this.readInt(); break;
        case 0x0B: s.boatMapId = this.readInt(); break;
        case 0x0C: s.boatX = this.readInt(); break;
        case 0x0D: s.boatY = this.readInt(); break;
        case 0x15: s.shipMapId = this.readInt(); break;
        case 0x16: s.shipX = this.readInt(); break;
        case 0x17: s.shipY = this.readInt(); break;
        case 0x1F: s.airshipMapId = this.readInt(); break;
        case 0x20: s.airshipX = this.readInt(); break;
        case 0x21: s.airshipY = this.readInt(); break;
        default:   this.skip(len);
      }
    }

    return s;
  }

  readEventPageCondition() {
    const s = {};
    s.flags = 0;

    while (true) {
      const idx = this.readInt();
      if (idx === 0) break;
      const len = this.readInt();
      switch (idx) {
        case 0x01: s.flags = this.readInt(); break;
        default:   this.skip(len);
      }
    }

    return s;
  }

  readEventPage() {
    const s = {};
    s.condition = null;
    s.characterName = "";
    s.characterIndex = 0;
    s.characterDirection = 2;
    s.characterPattern = 1;
    s.translucent = false;
    s.moveType = 1;
    s.moveFrequency = 3;
    s.trigger = 0;
    s.layer = 0;
    s.overlapForbidden = false;
    s.animationType = 0;
    s.moveSpeed = 3;

    while (true) {
      const idx = this.readInt();
      if (idx === 0) break;
      const len = this.readInt();
      switch (idx) {
        case 0x02: s.condition = this.readEventPageCondition(); break;
        case 0x15: s.characterName = this.readString(len); break;
        case 0x16: s.characterIndex = this.readInt(); break;
        case 0x17: s.characterDirection = this.readInt(); break;
        case 0x18: s.characterPattern = this.readInt(); break;
        case 0x19: s.translucent = this.readBool(); break;
        case 0x1F: s.moveType = this.readInt(); break;
        case 0x20: s.moveFrequency = this.readInt(); break;
        case 0x21: s.trigger = this.readInt(); break;
        case 0x22: s.layer = this.readInt(); break;
        case 0x23: s.overlapForbidden = this.readBool(); break;
        case 0x24: s.animationType = this.readInt(); break;
        case 0x25: s.moveSpeed = this.readInt(); break;
        default:   this.skip(len);
      }
    }

    return s;
  }

  readEvent() {
    const s = {};
    s.name = "";
    s.x = 0;
    s.y = 0;
    s.pages = [];

    while (true) {
      const idx = this.readInt();
      if (idx === 0) break;
      const len = this.readInt();
      switch (idx) {
        case 0x01: s.name = this.readString(len); break;
        case 0x02: s.x = this.readInt(); break;
        case 0x03: s.y = this.readInt(); break;
        case 0x05: s.pages = this.readArray("EventPage"); break;
        default:   this.skip(len);
      }
    }

    return s;
  }

  readMap() {
    const s = {};
    s.chipsetId = 1;
    s.width = 20;
    s.height = 15;
    s.parallaxName = "";
    s.lowerLayer = [];
    s.upperLayer = [];
    s.events = [];

    while (true) {
      const idx = this.readInt();
      if (idx === 0) break;
      const len = this.readInt();
      switch (idx) {
        case 0x01: s.chipsetId = this.readInt(); break;
        case 0x02: s.width = this.readInt(); break;
        case 0x03: s.height = this.readInt(); break;
        case 0x20: s.parallaxName = this.readString(len); break;
        case 0x47: s.lowerLayer = this.readVectorInt16(len); break;
        case 0x48: s.upperLayer = this.readVectorInt16(len); break;
        case 0x51: s.events = this.readArray("Event"); break;
        default:   this.skip(len);
      }
    }

    return s;
  }
}

export default LcfReader;
