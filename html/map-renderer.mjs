import TileRenderer from './tile-renderer.mjs';

/**
* Converts a tile ID to an index that can be used with the
* chipset.terrainData or chipset.passableDataLower arrays.
*/
function chipsetIndexLower(tileId) {
  if (0 <= tileId && tileId < 3000)    return 0 + ((tileId / 1000)|0);
  if (3000 <= tileId && tileId < 3150) return 3 + (( (tileId - 3000) / 50 )|0);
  if (4000 <= tileId && tileId < 4600) return 6 + (( (tileId - 4000) / 50 )|0);
  if (5000 <= tileId && tileId < 5144) return 18 + (tileId - 5000);
  return 161;
}

/**
* Converts a tile ID to an index that can be used with the
* chipset.passableDataUpper array.
*/
function chipsetIndexUpper(tileId) {
  if (10000 <= tileId && tileId < 10144) return tileId - 10000;
  return 143;
}

class MapRenderer {
  constructor(project) {
    this.project = project;
  }

  async init(mapId, imgCache, options) {
    this.mapId = mapId;
    this.imgCache = imgCache;
    this.options = options ?? {};

    this.map = await this.project.loadMap(mapId);
    this.chipset = this.project.db.chipsets[this.map.chipsetId];
    this.tileSize = 16;
    this.mapWidthPx = this.map.width * this.tileSize;
    this.mapHeightPx = this.map.height * this.tileSize;

    this.setupEvents();

    await this.initTileRenderer();
    await this.loadParallaxBg();
    await this.loadEventImages();
  }

  async loadParallaxBg() {
    this.parallaxBg = null;

    if (this.options.noParallaxBg)
      return;

    if (this.map.parallaxName) {
      // Panorama images do NOT use transparency
      const path = 'Panorama/' + this.map.parallaxName + "?opaque";
      this.parallaxBg = await this.imgCache.load(path);
    }
  }

  async initTileRenderer() {
    const path = 'ChipSet/' + this.chipset.chipsetName;
    const bitmap = await this.imgCache.load(path);
    this.tileRenderer = new TileRenderer(bitmap);
  }

  selectEventPage(event) {
    if (this.options.firstEventPage)
      return event.pages[1];

    // Find last unconditional page
    for (let i = event.pages.length - 1; i > 0; i--) {
      const page = event.pages[i];
      if (page.condition.flags === 0)
        return page;
    }
    return null;
  }

  setupEvents() {
    this.events = [];

    if (this.options.noEvents)
      return;

    for (let i = 1, n = this.map.events.length; i < n; i++) {
      const mapEvent = this.map.events[i];
      if (!mapEvent) continue;

      const page = this.selectEventPage(mapEvent);
      if (!page) continue;

      if (this.options.onlyTileEvents)
        if (page.characterName !== '')
          continue;

      this.events.push({
        x: mapEvent.x,
        y: mapEvent.y,
        page: page,
      });
    }

    // Sort, so we draw in increasing Y-order
    this.events.sort((a,b) => a.y - b.y);
  }

  async loadEventImages() {
    for (const ev of this.events) {
      const charsetName = ev.page.characterName;
      if (charsetName !== '')
        await this.imgCache.load('CharSet/' + charsetName);
    }
  }

  getBushDepth(x, y) {
    const tileId = this.map.lowerLayer[x + y * this.map.width];
    const terrainId = this.chipset.terrainData[chipsetIndexLower(tileId)];
    const terrain = this.project.db.terrains[terrainId];
    return terrain ? terrain.bushDepth : 0;
  }

  drawMap(canvas) {
    canvas.width = this.map.width * this.tileSize;
    canvas.height = this.map.height * this.tileSize;
    const ctx = canvas.getContext('2d');

    this.drawParallaxBg(ctx);

    this.drawTileLayer(ctx, 0);   // Lower tiles   (Passability = ○ or ✕)
    this.drawEventLayer(ctx, 0);  // Lower events  (Priority = Below characters)
    this.drawEventLayer(ctx, 1);  // Normal events (Priority = Same as characters)
    this.drawTileLayer(ctx, 2);   // Upper tiles   (Passability = ☆ or □)
    this.drawEventLayer(ctx, 2);  // Upper events  (Priority = Above characters)
  }

  drawParallaxBg(ctx) {
    const bg = this.parallaxBg;

    if (!bg)
      return;

    // Tile the background across the map
    const xRepeat = Math.ceil(this.mapWidthPx / bg.width);
    const yRepeat = Math.ceil(this.mapHeightPx / bg.height);
    for (let y = 0; y < yRepeat; ++y) {
      for (let x = 0; x < xRepeat; ++x) {
        ctx.drawImage(bg, x * bg.width, y * bg.height);
      }
    }
  }

  drawTileLayer(ctx, layerIdx) {
    const passageDataLower = this.chipset.passableDataLower;
    const passageDataUpper = this.chipset.passableDataUpper;
    const tr = this.tileRenderer;

    let i = 0;
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const dx = x * this.tileSize;
        const dy = y * this.tileSize;

        // map.lowerLayer and map.upperLayer are misnomers.
        // Whether each tile is drawn above or below the
        // player character is actually determined by the
        // passability data set in the database's Tileset
        // editor.
        //
        // ○ or ✕ = Below player
        // ☆ or □ = Above player

        const lowerTileId = this.map.lowerLayer[i];
        const lowerPassage = passageDataLower[chipsetIndexLower(lowerTileId)];
        const lowerLayer = lowerPassage & 0x30 ? 2 : 0;  // Marked ☆ or □?
        if (lowerLayer === layerIdx)
          tr.drawTile(ctx, lowerTileId, 0, 0, dx, dy);

        const upperTileId = this.map.upperLayer[i];
        const upperPassage = passageDataUpper[chipsetIndexUpper(upperTileId)];
        const upperLayer = upperPassage & 0x10 ? 2 : 0;  // Marked ☆?
        if (upperLayer === layerIdx)
          tr.drawTile(ctx, upperTileId, 0, 0, dx, dy);

        i++;
      }
    }
  }

  drawEventLayer(ctx, layerIdx) {
    for (const ev of this.events) {
      if (ev.page.layer !== layerIdx)
        continue;

      let dx = ev.x * this.tileSize;
      let dy = ev.y * this.tileSize;
      const page = ev.page;

      // Tile graphic
      if (page.characterName === '') {
        if (page.translucent) ctx.globalAlpha = 0.647;
        this.tileRenderer.drawTileF(ctx, 10000 + page.characterIndex, dx, dy);
        if (page.translucent) ctx.globalAlpha = 1;
        continue;
      }

      // Charset graphic

      const charset = this.imgCache.get('CharSet/' + page.characterName);
      if (!charset)
        continue;

      // Charset = 12x8 chars
      const charWidth = (charset.width / 12)|0;
      const charHeight = (charset.height / 8)|0;

      const sx = ( 3*(page.characterIndex & 3) + page.characterPattern) * charWidth;
      const sy = ( 4*(page.characterIndex >> 2) + page.characterDirection) * charHeight;

      // Align the bottom-center of the sprite with the bottom-center of the tile.
      //  +--------+
      //  |  char  |
      //  | +----+ |
      //  | |tile| |
      //  | |    | |
      //  +-+----+-+
      dx = dx - (((charWidth - this.tileSize) / 2)|0);
      dy = dy + this.tileSize - charHeight;

      this.drawCharSprite(
        ctx, charset,
        sx, sy, charWidth, charHeight,
        this.getBushDepth(ev.x, ev.y),
        page.translucent,
        dx, dy,
      );
    }
  }

  /**
  * Draws a CharSet sprite, handling bush depth (where the
  * lower part of the sprite is transparent over certain
  * terrain, like a forest on the world map) and
  * transparency (flag set in the event editor). Both
  * effects can combine.
  */
  drawCharSprite(ctx, charset, sx, sy, w, h, bushDepth, transparent, dx, dy) {
    // Height of the part above the bush
    let h1 = h;
    switch (bushDepth) {
      case 1: h1 = h - ((h/3)|0); break;  // lower third transparet
      case 2: h1 = (h/2)|0; break;        // lower half transparent
      case 3: h1 = 0; break;              // entirely transparent
    }

    // Draw above bush part
    if (h1 > 0) {
      if (transparent) ctx.globalAlpha = 0.647;
      ctx.drawImage(charset, sx, sy, w, h1, dx, dy, w, h1)
    }

    // Draw below bush part
    if (h1 < h) {
      ctx.globalAlpha = transparent ? 0.322 : 0.482;
      ctx.drawImage(charset, sx, sy + h1, w, h - h1, dx, dy + h1, w, h - h1);
    }

    // Reset global alpha
    if (transparent || bushDepth > 0)
      ctx.globalAlpha = 1;
  }
}

export default MapRenderer;
