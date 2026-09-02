import Cache from './cache.mjs';
import Project from './project.mjs';
import loadBitmap from './load-bitmap.mjs';
import MapRenderer from './map-renderer.mjs';
import buildExportZip from './export-all.mjs';
import View from './view.mjs';

function createImageCache(project) {
  return new Cache((path) => loadBitmap(project, path));
}

/**
 * High-level manager for app state and updates. Sends
 * messages to the View that updates the DOM.
 *
 * Because the state updates asynchronously, update requests
 * are placed in a queue and executed sequentially. This
 * prevents dealing with races, interruption, etc.
 */
class App {
  constructor() {
    this.view = new View(this);

    // -- State --
    this.project = new Project();
    this.imgCache = createImageCache(this.project);
    this.mapRenderer = null;
    this.currentMapId = 0;
    this.options = {};
    this.exportToken = null;

    this._msgQueue = [];
    this._busy = false;
  }

  start() {
    this.view.notify('init');
    this.view.notify('project-cleared');
  }

  send(method, ...args) {
    this._msgQueue.push([method, args]);
    this.pumpMessageQueue();
  }

  pumpMessageQueue() {
    if (this._busy)
      return;

    if (this._msgQueue.length === 0)
      return;

    this._busy = true;
    const [method, args] = this._msgQueue.shift();

    //console.debug('App:', method)

    Promise.try(() => this['_' + method](...args))
      .catch((err) => {
        console.error('App: unhandled error:', err);
      })
      .finally(() => {
        this._busy = false;
        this.pumpMessageQueue();
      });
  }

  isMapSelected() {
    return this.project.isLoaded() && this.currentMapId > 0;
  }

  // --- Actions ---

  async _uploadGameFiles(files) {
    this.currentMapId = 0;
    this.imgCache.clear();
    this._cancelZipExport();
    this.mapRenderer = null;

    this.view.notify('project-loading');

    this.project.loadFiles(files);

    if (!files || files.length === 0) {
      this.view.notify('game-files-cleared');
      return;
    }

    // Is this an RM2k game folder?
    for (const fn of ['RPG_RT.ini', 'RPG_RT.lmt', 'RPG_RT.ldb']) {
      if (!this.project.fileExists(fn)) {
        const reason = `This folder is not a RPG Maker 2000 game. Missing file ${fn}.`;
        this.view.notify('project-load-failed', reason);
        return;
      }
    }

    try {
      await this.project.refresh();
    } catch (err) {
      console.error(err);
      this.view.notify('project-load-failed', 'Error loading RPG_RT database files.');
      return;
    }

    this.view.notify('project-loaded');
  }

  async _uploadRTP(files) {
    this.project.loadRtpFiles(files);

    this.imgCache.clear();  // cache invalidated

    this.view.notify('rtp-changed');

    await this._redrawMap();
  }

  async _changeTextEncoding(encoding) {
    if (!this.project.isLoaded()) return;

    this.project.textDecoder = new TextDecoder(encoding);
    await this.project.refresh();  // shouldn't fail

    this.view.notify('text-encoding-changed');

    await this._redrawMap();
  }

  async _changeMap(mapId) {
    if (!this.project.isLoaded()) return;
    if (mapId === this.currentMapId) return;

    this.currentMapId = mapId;
    this.view.notify('map-changed', mapId);

    await this._redrawMap();
  }

  async _redrawMap() {
    this.mapRenderer = null;

    if (!this.project.isLoaded())
      return;

    if (this.currentMapId !== 0) {

      const mapId = this.currentMapId;

      const mapFilename = `Map${String(mapId).padStart(4, '0')}.lmu`;
      if (!this.project.fileExists(mapFilename)) {
        this.view.notify('no-file-for-map', mapFilename);
        return;
      }

      const renderer = new MapRenderer(this.project);
      try {
        await renderer.init(mapId, this.imgCache, this.options);
      } catch (err) {
        this.view.notify('error-loading-map-data', String(err));
        return;
      }

      this.mapRenderer = renderer;
    }

    this.view.notify('map-ready-to-draw');
  }

  async _changeOptions(options) {
    this.options = options;
    await this._redrawMap();
  }

  _startZipExport() {
    if (!this.project.isLoaded())
      return;

    // Already in progress?
    if (this.exportToken !== null)
      return;

    this.view.notify('export-started');

    const startTime = performance.now();

    const exportToken = {};
    this.exportToken = exportToken;
    const isCancelled = () => exportToken !== this.exportToken;

    const imgCache = createImageCache(this.project);

    const onProgress = (numMapsProcessed) => {
      this.view.notify('export-progressed', numMapsProcessed);
    };

    // Do not await this, allowing the export to continue in
    // the background.
    buildExportZip(
      this.project,
      imgCache,
      this.options,
      onProgress,
      isCancelled,
    ).then((zip) => {
      if (!isCancelled() && zip) {
        const elapsedTime = (performance.now() - startTime) / 1000;
        this.view.notify('export-finished', zip, elapsedTime);
      }
    }).finally(() => {
      if (!isCancelled())
        this.exportToken = null;
    });
  }

  _cancelZipExport() {
    if (this.exportToken === null)
      return;
    this.exportToken = null;
    this.view.notify('export-cancelled');
  }
}

export default App;
