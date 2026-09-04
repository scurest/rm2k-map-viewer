const TileSize = 16;

class TileRenderer {
  constructor(bitmap) {
    this.chipset = bitmap;
  }

  drawTile(ctx, tileId, frameAB, frameC, dx, dy) {
    if (0 <= tileId && tileId < 3_000) {
      this.drawTileAB(ctx, tileId, frameAB, dx, dy);
    }

    else if (3_000 <= tileId && tileId < 3_150) {
      this.drawTileC(ctx, tileId, frameC, dx, dy);
    }

    else if (4_000 <= tileId && tileId < 4_600) {
      this.drawTileD(ctx, tileId, dx, dy);
    }

    else if (5_000 <= tileId && tileId < 5_144) {
      this.drawTileE(ctx, tileId, dx, dy);
    }

    else if (10_000 <= tileId && tileId < 10_144) {
      this.drawTileF(ctx, tileId, dx, dy);
    }
  }

  // Upper layer F
  // +----------+
  // |        22|
  // |        22|
  // |      1122|
  // |      1122|
  // +----------+
  drawTileF(ctx, tileId, dx, dy) {
    tileId -= 10_000;

    const w = TileSize;
    const sx = ((tileId % 6) + (tileId < 48 ? 18 : 24)) * w;
    const sy = (((tileId / 6)|0) + (tileId < 48 ? 8 : -8)) * w;

    ctx.drawImage(this.chipset, sx, sy, w, w, dx, dy, w, w);
  }

  // Lower layer E
  // +----------+
  // |    1122  |
  // |    1122  |
  // |    11    |
  // |    11    |
  // +----------+
  drawTileE(ctx, tileId, dx, dy) {
    tileId -= 5_000;

    const w = TileSize;
    const sx = ((tileId % 6) + (tileId < 96 ? 12 : 18)) * w;
    const sy = (((tileId / 6)|0) + (tileId < 96 ? 0 : -16)) * w;

    ctx.drawImage(this.chipset, sx, sy, w, w, dx, dy, w, w);
  }

  // Lower layer D - Autotiles
  // +----------+
  // |  56      |
  // |  78      |
  // |129A      |
  // |34BC      |
  // +----------+
  drawTileD(ctx, tileId, dx, dy) {
    tileId -= 4_000;

    const w = TileSize;
    const halfw = TileSize >> 1;

    // tileId / 50 selects the D block to use (D1-D12)
    // tileId % 50 selects a pattern of quarter-tiles
    const block = (tileId / 50)|0;
    const shape = TileRenderer.autotileDTable[tileId % 50];

    // Location of the D block in the chipset
    const bx = (3 * (block & 1) + (block < 4 ? 0 : 6)) * w;
    const by = (4 * (block >> 1) + (block < 4 ? 8 : -8)) * w;

    // Draw four quarters
    for (let i = 0; i < 4; i++) {
      // Offset of this quarter-tile
      const ox = (i & 1) * halfw;
      const oy = (i >> 1) * halfw;

      // Offset of chip relative to its D block
      const qi = (shape >> (4*i)) & 0xF;
      const qx = (qi >> 2) * w;
      const qy = (qi & 3) * w;

      ctx.drawImage(
        this.chipset,
        bx + qx + ox, by + qy + oy, halfw, halfw,
        dx + ox, dy + oy, halfw, halfw,
      );
    }
  }

  // Lower layer C - Animated
  // +----------+
  // |          |
  // | C        |
  // |          |
  // |          |
  // +----------+
  drawTileC(ctx, tileId, frame, dx, dy) {
    tileId -= 3_000;

    const w = TileSize;
    const sx = (3 + ((tileId / 50)|0)) * w;
    const sy = (4 + frame) * w;

    ctx.drawImage(this.chipset, sx, sy, w, w, dx, dy, w, w);
  }

  // Lower layer AB - Water
  // +----------+
  // |12        |
  // |B         |
  // |          |
  // |          |
  // +----------+
  drawTileAB(ctx, tileId, frame, dx, dy) {
    const type = (tileId / 1_000)|0;
    tileId %= 1_000;

    const w = TileSize;
    const halfw = TileSize >> 1;

    // tileID % 50 selects a pattern of quarter-tiles that
    // transition from land to water.
    //
    // tileID / 50 is a mask that overwrites some quarter-
    // tiles in the pattern with tiles that transition from
    // shallow to deep water.
    //
    // type selects which A block and which part of the B
    // block to use:
    //
    //   Type 0 = grassy shore (A1) + shallow water (B rows 0-1)
    //   Type 1 = snowy shore  (A2) + shallow water (B rows 0-1)
    //   Type 2 = grassy shore (A1) + deep water    (B rows 2-3)
    const mask = (tileId / 50)|0;
    const shape = TileRenderer.autotileABTable[tileId % 50];

    // Draw four quarters
    for (let i = 0; i < 4; i++) {
      // Offset of quarter-tile
      const ox = (i & 1) * halfw;
      const oy = (i >> 1) * halfw;

      const qi = (shape >> (4*i)) & 0xF;
      let sx = 0, sy = 0;
      if (mask & (1 << i)) {
        // Edge between shallow/deep water - B rows 1 & 2
        sy = (type === 2 ? 6 : 5) * w;
      } else if (qi === 4) {
        // Open water - B rows 0 & 3
        sy = (type === 2 ? 7 : 4) * w;
      } else {
        // Shoreline - A1/A2
        sx = (type === 1 ? 3 : 0) * w;
        sy = qi * w;
      }

      ctx.drawImage(
        this.chipset,
        sx + frame*w + ox, sy + oy, halfw, halfw,
        dx + ox, dy + oy, halfw, halfw,
      );
    }
  }

  static autotileDTable = [
    0x6666, 0x6668, 0x6686, 0x6688, 0x8666,
    0x8668, 0x8686, 0x8688, 0x6866, 0x6868,
    0x6886, 0x6888, 0x8866, 0x8868, 0x8886,
    0x8888, 0x2222, 0x2282, 0x8222, 0x8282,
    0x5555, 0x8555, 0x5855, 0x8855, 0xaaaa,
    0xa8aa, 0xaaa8, 0xa8a8, 0x7777, 0x7778,
    0x7787, 0x7788, 0xa2a2, 0x7755, 0x1111,
    0x8111, 0x9999, 0x9899, 0xbbbb, 0xbbb8,
    0x3333, 0x3383, 0x9191, 0x3311, 0xb3b3,
    0xbb99, 0xb391, 0x6666, 0x6666, 0x0000,
  ];

  static autotileABTable = [
    0x4444, 0x4443, 0x4434, 0x4433, 0x3444,
    0x3443, 0x3434, 0x3433, 0x4344, 0x4343,
    0x4334, 0x4333, 0x3344, 0x3343, 0x3334,
    0x3333, 0x4141, 0x4131, 0x3141, 0x3131,
    0x4422, 0x3422, 0x4322, 0x3322, 0x1414,
    0x1314, 0x1413, 0x1313, 0x2244, 0x2243,
    0x2234, 0x2233, 0x1111, 0x2222, 0x4120,
    0x3120, 0x1402, 0x1302, 0x0214, 0x0213,
    0x2041, 0x2031, 0x1100, 0x2020, 0x0011,
    0x0202, 0x0000, 0x4444, 0x4444, 0x0000,
  ];
}

export default TileRenderer;
