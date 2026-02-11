import { build } from "esbuild";
import fs from "fs/promises";
import path from "path";

const ENTRY = "html/main.mjs";
const INPUT_HTML = "html/index.html";
const OUTPUT_HTML = "dist.html";

async function bundleJS() {
  const result = await build({
    entryPoints: [ENTRY],
    bundle: true,
    write: false,
    platform: "browser",
    //minify: true,
  });

  return result.outputFiles[0].text;
}

async function inlineIntoHTML(js) {
  const html = await fs.readFile(INPUT_HTML, "utf8");

  const scriptTag = '<script type="module" src="main.mjs"></script>';

  if (!html.includes(scriptTag))
    throw new Error(`Could not find ${scriptTag}`);

  const inlinedHTML = html.replace(
    scriptTag,
    `<script>\n${js}\n</script>`
  );

  await fs.writeFile(OUTPUT_HTML, inlinedHTML);
}

(async () => {
  const js = await bundleJS();
  await inlineIntoHTML(js);
  console.log(`✔ Built ${OUTPUT_HTML}`);
})();
