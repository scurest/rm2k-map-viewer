/**
* Parses an INI config file. Returns a map of
* "section/key"=>"value" pairs.
*/
function parseIni(text) {
  const ini = Object.create(null);
  let section = "";

  for (let line of text.split("\n")) {
    line = line.trim();
    if (line.startsWith(";"))
      continue;
    if (line.startsWith("[") && line.endsWith("]")) {
      section = line.slice(1, -1).trim();
      continue;
    }
    const idx = line.indexOf("=");
    if (idx > 0) {
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      ini[`${section}/${key}`] = val;
    }
  }

  return ini;
}

export default parseIni;
