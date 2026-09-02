import parseIni from './parse-ini.mjs';
import LcfReader from './lcf-reader.mjs';
import cpToEncodingLabel from './codepages.mjs';

function normPath(path) {
  // Case folding to mimic case-insensitive Windows file system
  path = path.normalize('NFKC');
  path = path.toLocaleLowerCase('en-US');

  // Normalize path separators
  path = path.replace('\\', '/');
  path = path.replace('¥', '/');

  return path;
}

function indexFiles(files, index) {
  for (const file of files) {
    let path = file.webkitRelativePath;
    path = path.slice(path.indexOf('/') + 1);  // remove base directory
    path = normPath(path);

    index[path] = file;
  }
}

/**
 * An RM2000 project.
 */
class Project {
  constructor() {
    this.fileIndex = Object.create(null);
    this.rtpIndex = Object.create(null);
    this.ini = null;
    this.db = null;
    this.mapTree = null;
    this.textDecoder = null;
  }

  loadFiles(files) {
    this.fileIndex = Object.create(null);
    this.ini = null;
    this.db = null;
    this.mapTree = null;
    this.textDecoder = null;
    indexFiles(files, this.fileIndex);
  }

  loadRtpFiles(files) {
    this.rtpIndex = Object.create(null);
    indexFiles(files, this.rtpIndex);
  }

  detectRtpType() {
    // See EasyRPG's RTP2k.csv/RTP2k3.csv
    if (this.rtpIndex['chipset/迷宮.png'])  // ダンジョン in jp
      return 'Chinese';
    if (this.rtpIndex['chipset/基本.png'])
      return 'Japanese';
    if (this.rtpIndex['chipset/기본.png'])
      return 'Korean';
    if (this.rtpIndex['chipset/world.png'])
      return 'English (Official)';
    if (this.rtpIndex['chipset/basis.png'])
      return "English (Don Miguel's)";
    if (this.rtpIndex['chipset/main.png'])
      return "English (RPG Advocate's)"
    if (this.rtpIndex['chipset/basic.png'])
      return 'English (Maker Universe)';
    if (this.rtpIndex['chipset/internal1.png'])
      return 'Russian';
    return '???';
  }

  fileExists(path) {
    return this.fileIndex[normPath(path)] !== undefined;
  }

  async loadFile(path) {
    path = normPath(path);
    const file = this.fileIndex[path];
    if (file) return await file.bytes();
    throw new Error(`File not found: ${path}`);
  }

  numMaps() {
    // maps[0] is a "fake" map to be the root of the map tree.
    // maps[1] is the first real map, Map0001.lmu.
    return this.mapTree.maps.length - 1;
  }

  getMapInfo(mapId) {
    return this.mapTree.maps[mapId];
  }

  isLoaded() {
    return this.ini && this.db && this.mapTree;
  }

  needsRtp() {
    return this.ini && this.ini['RPG_RT/FullPackageFlag'] !== '1';
  }

  gameTitle() {
    if (this.ini && this.ini['RPG_RT/GameTitle'])
      return this.ini['RPG_RT/GameTitle'];
    if (this.mapTree && this.mapTree.maps[1] && this.mapTree.maps[1].name)
      return this.mapTree.maps[1].name;
    return 'Untitled';
  }

  async refresh() {
    await this.loadIni();
    await this.loadMapTree();
    await this.loadDatabase();
  }

  async loadIni() {
    const bytes = await this.loadFile('RPG_RT.ini');
    const decoder = this.textDecoder || new TextDecoder('latin1');

    let ini = parseIni(decoder.decode(bytes));

    if (!this.textDecoder) {
      const enc = ini['EasyRPG/Encoding'];
      if (enc && cpToEncodingLabel[enc]) {
        this.textDecoder = new TextDecoder(cpToEncodingLabel[enc]);
        ini = parseIni(this.textDecoder.decode(bytes));
      } else {
        this.textDecoder = decoder;
      }
    }

    this.ini = ini;
  }

  async loadDatabase() {
    const bytes = await this.loadFile('RPG_RT.ldb');
    const rdr = new LcfReader(bytes, this.textDecoder);
    this.db = rdr.readLDB();
  }

  async loadMapTree() {
    const bytes = await this.loadFile('RPG_RT.lmt');
    const rdr = new LcfReader(bytes, this.textDecoder);
    this.mapTree = rdr.readLMT();
  }

  async loadMap(mapId) {
    const filename = `Map${String(mapId).padStart(4, '0')}.lmu`;
    const bytes = await this.loadFile(filename);
    const rdr = new LcfReader(bytes, this.textDecoder);
    return rdr.readLMU();
  }

  async loadImage(path) {
    path = normPath(path);

    for (const index of [this.fileIndex, this.rtpIndex]) {
      for (const ext of ['.png', '.bmp', '.xyz']) {
        const file = index[path + ext];
        if (file) return await file.bytes();
      }
    }

    throw new Error(`Image not found: ${path}`);
  }
}

export default Project;
