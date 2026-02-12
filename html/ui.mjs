import Dropdown from './dropdown.mjs';
import Cache from './cache.mjs';
import Project from './project.mjs';
import loadBitmap from './load-bitmap.mjs';
import MapRenderer from './map-renderer.mjs';
import buildExportZip from './export-all.mjs';

// DOM building helper
function el(e, ...children) {
  if (e.startsWith('<')) {
    const div = document.createElement('div');
    div.innerHTML = e;
    e = div.firstElementChild;
  } else {
    e = document.createElement(e);
  }
  e.append(...children);
  return e;
}

function createImageCache(project) {
  return new Cache(async (path) => await loadBitmap(project, path));
}

class UI {
  constructor() {
    this.project = new Project();
    this.currentMapId = 0;
    this.imgCache = createImageCache(this.project);
    this.exportInProgress = false;
    this.isProjectLocked = false;
    this.mapVersion = 0;
    this.mapListMode = 'tree';
  }

  isShowingMap() {
    return this.project.isLoaded() && this.currentMapId > 0;
  }

  attach(dom) {
    this.root = dom;
    this.contentArea = dom.querySelector('.content-area');

    dom.querySelector('.project-dir-input').addEventListener('change', ev =>
      this.onProjectDirChanged(ev)
    );
    dom.querySelector('.rtp-dir-input').addEventListener('change', ev =>
      this.onRtpDirChanged(ev)
    );

    dom.querySelectorAll('[data-dropdown]').forEach(d => new Dropdown(d));

    dom.querySelectorAll('[data-encoding]').forEach(btn => {
      btn.addEventListener('click', ev => {
        ev.preventDefault();
        this.changeTextEncoding(ev.target.getAttribute('data-encoding'));
      });
    });

    dom.querySelector('.export-all-btn').addEventListener('click', () => this.onExportAll());

    this.hydrateOptions();
    this.showInstructions();
  }

  // --- Options ---

  hydrateOptions() {
    // Disable event options when events disabled
    const noEventsCheckbox = this.root.querySelector('.options input[name="noEvents"]');
    const disableIfNoEventsEls = this.root.querySelectorAll('.options input[data-disable-if-no-events]');
    noEventsCheckbox.addEventListener('change', () => {
      disableIfNoEventsEls.forEach(e => e.disabled = noEventsCheckbox.checked);
    });

    this.root.querySelectorAll('.options input').forEach(e => {
      e.addEventListener('change', () => this.onOptionChanged());
    });
  }

  onOptionChanged() {
    if (this.isShowingMap())
      this.drawMap();
  }

  collectOptions() {
    const dom = this.root.querySelector('.options');
    const options = Object.create(null);
    dom.querySelectorAll('input[type="checkbox"]').forEach(e => {
      options[e.name] = e.checked;
    });
    return options;
  }

  // --- File inputs ---

  // Prevent project files from changing during certain
  // async operations.
  lockProject(lock = true) {
    this.isProjectLocked = lock;
    this.root.querySelectorAll('input[type="file"]').forEach(e => e.disabled = lock);
  }

  unlockProject() {
    this.lockProject(false);
  }

  async onProjectDirChanged(event) {
    this.currentMapId = 0;
    this.imgCache.clear();
    this.clearMapList();

    this.project.loadFiles(event.target.files);

    if (event.target.files.length === 0) {
      this.showInstructions();
      return;
    }

    for (const fn of ['RPG_RT.ini', 'RPG_RT.lmt', 'RPG_RT.ldb']) {
      if (!this.project.fileExists(fn)) {
        this.showMessage(`This folder is not a RPG Maker 2000 game. Missing ${fn}.`);
        return;
      }
    }

    this.lockProject();
    try {
      await this.project.refresh();
    } catch (err) {
      console.error(err);
      this.showMessage('Error loading RPG_RT database files.');
      return;
    } finally {
      this.unlockProject();
    }

    // Reveal the RTP upload if needed
    if (this.project.needsRtp())
      this.root.querySelector('.rtp-upload-area').classList.remove('hidden');

    this.updateMapList();
    this.updateContentArea();
  }

  onRtpDirChanged(event) {
    this.project.loadRtpFiles(event.target.files);

    // Update RTP status icon
    const status = this.root.querySelector('.rtp-status');
    status.replaceChildren();
    if (event.target.files.length > 0) {
      const rtpType = this.project.detectRtpType();
      if (rtpType === '') {
        const icon = el('span', '⚠');
        icon.title = "Not a recognized RTP dir.";
        status.append(icon);
      } else {
        const icon = el('span', '✓');
        icon.title = `Detected RTP type: ${rtpType}`;
        status.append(icon);
      }
    }

    if (this.isShowingMap())
      this.drawMap();
  }

  async changeTextEncoding(encoding) {
    if (!this.project.isLoaded()) return;
    if (this.isProjectLocked) return;

    this.project.textDecoder = new TextDecoder(encoding);

    this.lockProject();
    try {
      await this.project.refresh();
    } finally {
      this.unlockProject();
    }

    this.updateMapNameAfterTextEncodingChanged();
    this.updateContentArea();
  }

  // --- Map List ---

  clearMapList() {
    this.root.querySelector('.map-list').replaceChildren();
  }

  makeMapLink(mapId) {
    const mapInfo = this.project.getMapInfo(mapId);

    const a = el('<a role="button">', mapInfo?.name ?? '');
    a.setAttribute('data-map-id', mapId);

    if (mapId === this.currentMapId)
      a.classList.add('current-map');

    a.onclick = (event) => {
      event.preventDefault();
      this.root.querySelectorAll('.map-list .current-map').forEach(e => {
        e.classList.remove('current-map')
      });
      a.classList.add('current-map');
      this.currentMapId = mapId;
      this.updateContentArea();
    };

    return a;
  }

  updateMapList() {
    const div = this.root.querySelector('.map-list');

    if (!this.project.isLoaded()) {
      div.replaceChildren();
      return;
    };

    if (this.mapListMode === 'tree')
      this.buildTreeMapList();
    else if (this.mapListMode === 'flat')
      this.buildFlatMapList();

    // Button for switching tree<->flat view
    const a = el('<a role="button" class="view-switcher">',
      this.mapListMode === 'tree' ? 'Flat View' : 'Tree View'
    );
    a.onclick = () => {
      this.mapListMode = this.mapListMode === 'tree' ? 'flat' : 'tree';
      this.updateMapList();
    }
    div.append(a);

    this.scrollMapListToCurrentMap();
  }

  scrollMapListToCurrentMap() {
    const div = this.root.querySelector('.map-list');
    let e = div.querySelector('.current-map');
    if (e) {
        if (e.parentElement.tagName === 'SUMMARY')
            e = e.parentElement;
        e.scrollIntoView({
            block: 'center',
            container: 'nearest',
            behavior: 'smooth',
        });
    }
  }

  buildTreeMapList() {
    const div = this.root.querySelector('.map-list');
    div.replaceChildren();

    // Build lists of children of each map
    const childLists = Object.create(null);
    for (const mapId of this.project.mapTree.treeOrder) {
      const mapInfo = this.project.getMapInfo(mapId);
      if (mapInfo.parentMap !== mapId)
        (childLists[mapInfo.parentMap] ??= []).push(mapId);
    }

    // Recursively create a tree of maps rooted at mapId
    const makeTreeListItem = (mapId) => {
      const children = childLists[mapId];

      if (!children)
        return el('li', this.makeMapLink(mapId));

      const ul = el('ul');
      for (const childMapId of children)
        ul.append(makeTreeListItem(childMapId));

      return el('li',
        el('details',
          el('summary', this.makeMapLink(mapId)),
          ul,
        ),
      );
    };

    const ul = el('ul');
    ul.classList.add('tree-view');
    ul.append(makeTreeListItem(0));
    div.append(ul);

    // Expand the first level of maps
    const firstDetails = ul.querySelector('details');
    if (firstDetails) firstDetails.open = true;

    // Expand the tree down to the current map
    const e = document.querySelector('.current-map');
    if (e) {
      let parent = e.parentElement;
      while (parent) {
        if (parent.tagName === 'DETAILS')
          parent.open = true;
        parent = parent.parentElement;
      }
    }
  }

  buildFlatMapList() {
    const div = this.root.querySelector('.map-list');
    div.replaceChildren();

    const ol = el('<ol start="0">');
    const numMaps = this.project.numMaps();
    for (let mapId = 0; mapId <= numMaps; mapId++)
      ol.append(el('li', this.makeMapLink(mapId)));

    div.append(ol);
  }

  updateMapNameAfterTextEncodingChanged() {
    this.root.querySelectorAll('.map-list [data-map-id]').forEach(e => {
      const mapId = e.getAttribute('data-map-id');
      const mapInfo = this.project.getMapInfo(mapId);
      if (mapInfo) e.textContent = mapInfo.name;
    });
  }

  // --- Content Area ---

  showMessage(text) {
    this.contentArea.replaceChildren(text);
  }

  showInstructions() {
    this.showMessage('Upload an RPG Maker 2000 game directory to begin.')
  }

  clearContentArea() {
    this.contentArea.replaceChildren();
  }

  updateContentArea() {
    if (!this.project.isLoaded()) return;

    if (this.currentMapId <= 0) {
      this.showGameInfo();
    } else {
      this.drawMap();
    }
  }

  showGameInfo() {
    this.showMessage(el('span',
      `Game: ${this.project.gameTitle()}`,
      el('br'),
      this.project.needsRtp() ?
      el('<span><a href="https://www.rpgmakerweb.com/run-time-package">RTP</a> may be required.</span>') :
      'RTP not required.'
    ));
  }

  async drawMap() {
    if (!this.project.isLoaded()) return;

    const mapId = this.currentMapId;
    const myMapVersion = ++this.mapVersion;

    const mapFilename = `Map${String(mapId).padStart(4, '0')}.lmu`;
    if (!this.project.fileExists(mapFilename)) {
      this.showMessage(`No file for this map: ${mapFilename}.`)
      return;
    }

    const renderer = new MapRenderer(this.project);
    const options = this.collectOptions();

    this.lockProject();
    try {
      await renderer.init(mapId, this.imgCache, options);
    } catch (err) {
      console.error(err);

      const msg = el('span', 'Error loading data for map (missing image file?).');
      if (this.project.needsRtp())
        msg.append(el('br'), 'You may need to upload the RTP.');
      this.showMessage(msg);

      return;
    } finally {
      this.unlockProject();
    }

    if (this.mapVersion !== myMapVersion) {
      // A more recent drawMap call was triggered during the last await.
      // Stop, and the let that one complete.
      return;
    }

    const canvas = el('<canvas class="map-canvas">');
    this.contentArea.replaceChildren(canvas);

    console.time('draw-map');
    try {
      renderer.drawMap(canvas);
    } finally {
      console.timeEnd('draw-map');
    }
  }

  // --- Export ---

  async onExportAll() {
    if (!this.project.isLoaded()) return;
    if (this.exportInProgress) return;

    this.exportInProgress = true;
    let url = null;

    this.lockProject();
    console.time('export-all');
    try {
      const progressBar = this.root.querySelector('.export-progress');
      const imgCache = createImageCache(this.project);
      const options = this.collectOptions();
      const zipBlob = await buildExportZip(
        this.project,
        imgCache,
        progressBar,
        options,
      );

      url = URL.createObjectURL(zipBlob);

      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.project.gameTitle()} - Maps.zip`;
      a.click();
    } finally {
      console.timeEnd('export-all');
      this.unlockProject();
      this.exportInProgress = false;
      if (url) URL.revokeObjectURL(url);
    }
  }
}

export default UI;
