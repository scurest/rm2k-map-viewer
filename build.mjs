import { build } from "esbuild";
import fs from "fs/promises";
import path from "path";

const JS_ENTRY = "html/main.mjs";
const CSS_FILE = "html/style.css";
const INPUT_HTML = "html/index.html";
const OUTPUT_HTML = "dist.html";

async function bundleJS() {
  const result = await build({
    entryPoints: [JS_ENTRY],
    bundle: true,
    write: false,
    platform: "browser",
    //minify: true,
  });

  return result.outputFiles[0].text;
}

async function buildHTML() {
  let html = await fs.readFile(INPUT_HTML, "utf8");

  // -- Inline JS --

  const js = await bundleJS();

  const scriptTag = '<script type="module" src="main.mjs"></script>';

  if (!html.includes(scriptTag))
    throw new Error(`Could not find ${scriptTag}`);

  html = html.replace(
    scriptTag,
    `<script>\n${js}\n</script>`
  );

  // -- Inline CSS --

  const css = await fs.readFile(CSS_FILE, "utf8");

  const styleTag = '<link href="style.css" rel="stylesheet" />';

  if (!html.includes(styleTag))
    throw new Error(`Could not find ${styleTag}`);

  html = html.replace(
    styleTag,
    `<style>\n${css}\n</style>`
  );

  return html;

}

(async () => {
  const html = await buildHTML();
  await fs.writeFile(OUTPUT_HTML, html);
  console.log(`✔ Built ${OUTPUT_HTML}`);
})();
