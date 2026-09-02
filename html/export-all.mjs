import buildZip from './build-zip.mjs';
import MapRenderer from './map-renderer.mjs';

// Await periodically to not freeze the UI.
function yieldToUI() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

async function canvasToPNG(canvas) {
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(b => {
      if (b) resolve(b);
      else reject(new Error("canvas.toBlob() failed"));
    }, "image/png");
  });

  return await blob.bytes();
}

/**
 * Builds a ZIP of PNGs for all maps in a project. Runs
 * asynchronously in the background. Calls the onProgress
 * callback and yields to the UI after every map.
 *
 * @returns Blob containing the ZIP, or null if cancelled.
 */
async function buildExportZip(
  project,
  imgCache,
  options,
  onProgress,
  isCancelled,
) {
  const zipFiles = Object.create(null);
  const canvas = document.createElement('canvas');
  const numMaps = project.numMaps();

  for (let mapId = 1; mapId <= numMaps; mapId++) {
    try {
      const renderer = new MapRenderer(project);
      await renderer.init(mapId, imgCache, options);
      renderer.drawMap(canvas);

      const filename = `Map${String(mapId).padStart(4, '0')}.png`;
      const pngData = await canvasToPNG(canvas);
      zipFiles[filename] = pngData;
    } catch (err) {
      console.error(`Export ZIP: Map ${mapId}:`, err);
    }

    if (isCancelled && isCancelled())
      return null;

    if (onProgress)
      onProgress(mapId);

    await yieldToUI();
  }

  return buildZip(zipFiles);
}

export default buildExportZip;
