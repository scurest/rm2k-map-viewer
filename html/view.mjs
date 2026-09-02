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

// Formats eg 130 seconds => 2m 10s
function formatMinsSecs(totalSeconds) {
  totalSeconds = Math.round(totalSeconds);
  const mins = (totalSeconds / 60)|0;
  const secs = totalSeconds % 60;

  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`
}

/**
 * Manager for UI/DOM updates. Receives notifications from
 * App and synchronously updates the DOM.
 */
class View {
  constructor(app) {
    this.app = app;
    this._handlers = Object.create(null);

    this.addHandlers(this.handlersForGameFilesPanel());
    this.addHandlers(this.handlersForRTPFilesPanel());
    this.addHandlers(this.handlersForMapListPanel());
    this.addHandlers(this.handlersForMapViewerPanel());
    this.addHandlers(this.handlersForOptionsPanel());
    this.addHandlers(this.handlersForExportZipPanel());
  }

  addHandlers(newHandlers) {
    for (const msgType in newHandlers) {
      (this._handlers[msgType] ??= []).push(newHandlers[msgType]);
    }
  }

  notify(msg, ...args) {
    //console.debug('View:', msg);

    if (this._handlers[msg])
      for (const handler of this._handlers[msg])
        handler(...args);
  }

  // --- Game File Upload Panel ---

  handlersForGameFilesPanel() {
    const area = document.getElementById('a-game-info');
    const textEncodingButton = document.getElementById('btn-change-text-encoding');

    return {
      'init': () => {
        const gameFileInput = document.querySelector('#p-game-file-upload input[type="file"]');
        gameFileInput.addEventListener('change', () => {
          this.app.send('uploadGameFiles', gameFileInput.files);
        });

        // Click handlers for the "Change Text Encoding" buttons
        document.querySelector('#menu-text-encoding').addEventListener('click', (event) => {
          const e = event.target.closest('[data-encoding]');
          if (!e) return;
          this.app.send('changeTextEncoding', e.getAttribute('data-encoding'));
        });
      },

      'project-cleared': () => {
        area.replaceChildren(el('<p class="info">', 'Upload a game folder to begin.'));
        textEncodingButton.disabled = true;
      },

      'project-loading': () => {
        area.replaceChildren(el('<p class="info">', 'Loading...'));
        textEncodingButton.disabled = true;
      },

      'project-load-failed': (errMsg) => {
        area.replaceChildren(el('<p class="info">', errMsg));
        textEncodingButton.disabled = true;
      },

      'project-loaded': () => {
        textEncodingButton.disabled = false;
        this.showGameInfo();
      },

      'text-encoding-changed': () => {
        this.showGameInfo();
      },
    };
  }

  showGameInfo() {
    const area = document.getElementById('a-game-info');
    area.replaceChildren(
      el('dl',
        el('dt', 'Name'),
        el('dd', this.app.project.gameTitle()),
        el('dt', 'Requires RTP?'),
        el('dd', this.app.project.needsRtp() ? "Yes" : "No"),
        el('dt', 'Map Count'),
        el('dd', this.app.project.numMaps()),
      )
    );
  }

  // --- RTP Upload Panel ---

  handlersForRTPFilesPanel() {
    const area = document.getElementById('a-rtp-info');

    return {
      'init': () => {
        const rtpInput = document.querySelector('#p-rtp-upload input[type="file"]');
        rtpInput.addEventListener('change', (event) => {
          this.app.send('uploadRTP', rtpInput.files);
        });
      },

      'rtp-cleared': () => {
        area.replaceChildren();
      },

      'rtp-changed': () => {
        area.replaceChildren(
          el('dl',
            el('dt', 'Language (detected)'),
            el('dd', this.app.project.detectRtpType()),
          )
        );
      },
    };
  }

  // --- Map List Panel ---

  handlersForMapListPanel() {
    const panel = document.getElementById('p-map-list');
    const area = document.getElementById('a-map-list');

    return {
      'init': () => {
        document.querySelectorAll('input[name="map-list-mode"]').forEach(radio => {
          radio.addEventListener('change', () => {
            this.redrawMapList();
          });
        });

        // Click handler for map links with [data-map-id]
        panel.addEventListener('click', (event) => {
          const e = event.target.closest('[data-map-id]');
          if (!e) return;

          // Prevent clicking a map name from also toggling
          // its child tree in the tree view
          event.preventDefault();

          this.app.send('changeMap', +e.getAttribute('data-map-id'));
        });
      },

      'project-cleared': () => {
        area.replaceChildren();
      },

      'project-load-failed': () => {
        area.replaceChildren();
      },

      'project-loading': () => {
        area.replaceChildren(el('<span class="info">', 'Loading...'));
      },

      'project-loaded': () => {
        this.redrawMapList();
      },

      'map-changed': () => {
        panel.querySelectorAll('.current-map').forEach((e) => {
          e.classList.remove('current-map');
        });
        panel.querySelectorAll(`[data-map-id="${this.app.currentMapId}"]`).forEach((e) => {
          e.classList.add('current-map');
        });
      },

      'text-encoding-changed': () => {
        // Update all map names
        panel.querySelectorAll('[data-map-id]').forEach(e => {
          const mapId = +e.getAttribute('data-map-id');
          const mapInfo = this.app.project.getMapInfo(mapId);
          e.textContent = mapInfo?.name ?? '';
        });
      },
    };
  }

  redrawMapList() {
    const area = document.getElementById('a-map-list');
    const mode = document.querySelector('input[name="map-list-mode"]:checked')?.value;
    if (mode === 'tree')
      this.buildTreeMapList(area);
    else
      this.buildFlatMapList(area);

    this.scrollMapListToCurrentMap();
  }

  makeMapLink(mapId) {
    const mapInfo = this.app.project.getMapInfo(mapId);

    const a = el('<a role="button">', mapInfo?.name ?? '');
    a.setAttribute('data-map-id', mapId);

    if (mapId === this.app.currentMapId)
      a.classList.add('current-map');

    return a;
  }

  buildFlatMapList(div) {
    const ol = el('<ol start="0">');

    const numMaps = this.app.project.numMaps();
    for (let mapId = 0; mapId <= numMaps; mapId++)
      ol.append(el('li', this.makeMapLink(mapId)));

    div.replaceChildren(ol);
  }

  buildTreeMapList(div) {
    // Build lists of children of each map
    const childLists = Object.create(null);
    for (const mapId of this.app.project.mapTree.treeOrder) {
      const mapInfo = this.app.project.getMapInfo(mapId);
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

    const ul = el('<ul class="tree-view">');
    ul.append(makeTreeListItem(0));
    div.replaceChildren(ul);

    // Expand the first level of maps
    const firstDetails = ul.querySelector('details');
    if (firstDetails)
      firstDetails.open = true;

    // Expand the tree down to the current map
    const e = ul.querySelector('.current-map');
    if (e) {
      let parent = e.parentElement;
      while (parent && parent !== ul) {
        if (parent.tagName === 'DETAILS')
          parent.open = true;
        parent = parent.parentElement;
      }
    }
  }

  scrollMapListToCurrentMap() {
    const area = document.getElementById('a-map-list');
    let e = area.querySelector('.current-map');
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

  // --- Map View Panel ---

  handlersForMapViewerPanel() {
    return {
      'init': () => {
        document.querySelectorAll('input[name="map-zoom-mode"]').forEach(radio => {
          radio.addEventListener('change', () => {
            this.updateMapZoom();
          });
        });
      },

      'project-loading': () => {
        this.clearMapCanvas();
        this.setMapOverlayMessage();
      },

      'no-file-for-map': () => {
        this.clearMapCanvas();
        this.setMapOverlayMessage(
          'No .lmu file for this map.'
        );
      },

      'error-loading-map-data': (errMsg) => {
        this.clearMapCanvas();
        this.setMapOverlayMessage(
          `Error loading map: ${errMsg}.`
        );
      },

      'map-ready-to-draw': () => {
        this.setMapOverlayMessage();
        this.redrawMapCanvas();
      },
    };
  }

  redrawMapCanvas() {
    if (!this.app.mapRenderer) {
      this.clearMapCanvas();
    } else {
      console.time('draw-map');
      try {
        const canvas = document.getElementById('a-map-canvas');
        this.app.mapRenderer.drawMap(canvas);
      } finally {
        console.timeEnd('draw-map');
      }
    }
  }

  clearMapCanvas() {
    const canvas = document.getElementById('a-map-canvas');
    canvas.width = 20 * 16;
    canvas.height = 15 * 16;
  }

  setMapOverlayMessage(msg) {
    const div = document.getElementById('a-map-info-overlay');
    const content = document.getElementById('a-map-info-overlay-content');
    if (!msg) {
      content.replaceChildren();
      div.classList.add('hide');
    } else {
      content.replaceChildren(msg);
      div.classList.remove('hide');
    }
  }

  updateMapZoom() {
    const canvas = document.getElementById('a-map-canvas');
    const mode = document.querySelector('input[name="map-zoom-mode"]:checked')?.value || 'zoom-100';
    canvas.setAttribute('data-zoom', mode);
  }

  // --- Options Panel ---

  handlersForOptionsPanel() {
    return {
      'init': () => {
        document.querySelectorAll('#p-options input').forEach(input => {
          input.addEventListener('change', () => {
            this.app.send('changeOptions', this.collectOptions());
          });
        });

        // Disable event options when the "No Events" option is on
        const noEventsToggle = document.querySelector('#p-options input[name="noEvents"]');
        noEventsToggle.addEventListener('change', (event) => {
          document.querySelectorAll('#p-options input[data-disable-if-no-events]').forEach(e => {
            e.disabled = noEventsToggle.checked;
          });
        })

        // Initialize App's options
        this.app.send('changeOptions', this.collectOptions());
      },
    };
  }

  collectOptions() {
    const options = Object.create(null);
    document.querySelectorAll('#p-options input[type="checkbox"]').forEach(e => {
      options[e.name] = e.checked;
    });
    return options;
  }

  // --- Export Zip Panel ---

  handlersForExportZipPanel() {
    const btn = document.getElementById('btn-export-zip');

    return {
      'init': () => {
        btn.addEventListener('click', () => {
          this.app.send('startZipExport');
        });
      },

      'project-loading': () => {
        this.resetExportButton('Export All Maps as ZIP');
        btn.disabled = true;
      },

      'project-cleared': () => {
        btn.disabled = true;
      },

      'project-loaded': () => {
        btn.disabled = false;
      },

      'export-started': () => {
        btn.classList.add('progress-button');
        this.setExportProgress(0);
      },

      'export-progressed': (numMapsProcessed) => {
        this.setExportProgress(numMapsProcessed);
      },

      'export-cancelled': () => {
        btn.classList.remove('progress-button');
        this.resetExportButton('Export All Maps as ZIP');
      },

      'export-finished': (zipBlob, elapsedTime) => {
        const url = URL.createObjectURL(zipBlob);
        try {
          const a = document.createElement('a');
          a.href = url;
          a.download = `${this.app.project.gameTitle()} - Maps.zip`;
          a.click();
        } finally {
          URL.revokeObjectURL(url);
        }

        btn.classList.remove('progress-button');
        this.resetExportButton(`Done in ${formatMinsSecs(elapsedTime)}`);
      },
    };
  }

  resetExportButton(label) {
    const btn = document.getElementById('btn-export-zip');
    btn.style.setProperty("--progress", "0%");
    btn.textContent = label;
  }

  setExportProgress(numMapsProcessed) {
    const btn = document.getElementById('btn-export-zip');
    const numMapsTotal = this.app.project.numMaps();
    const ratio = numMapsProcessed / numMapsTotal;
    btn.style.setProperty("--progress", `${100 * ratio}%`);
    btn.textContent = `${numMapsProcessed} / ${numMapsTotal}`;
  }
}

export default View;
