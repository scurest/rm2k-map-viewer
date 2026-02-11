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

async function buildExportZip(project, imgCache, progressBar, options) {
  const zipFiles = Object.create(null);
  const canvas = document.createElement('canvas');
  const numMaps = project.numMaps();

  progressBar.value = 1;
  progressBar.max = numMaps;

  for (let mapId = 1; mapId <= numMaps; mapId++) {
    try {
      const renderer = new MapRenderer(project);
      await renderer.init(mapId, imgCache, options);
      renderer.drawMap(canvas);

      const filename = `Map${String(mapId).padStart(4, '0')}.png`;
      const pngData = await canvasToPNG(canvas);
      zipFiles[filename] = pngData;
    } catch (err) {
      console.error(`Export All: Map ${mapId}:`, err);
    }

    progressBar.value++;
    await yieldToUI();
  }

  return buildZip(zipFiles);
}

export default buildExportZip;
