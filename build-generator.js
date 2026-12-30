// Rebuild the standalone generator: node build-generator.js
const fs = require("node:fs");
const path = require("node:path");

const base = __dirname;
const read = name => fs.readFileSync(path.join(base, name), "utf8");
const b64 = name => fs.readFileSync(path.join(base, name)).toString("base64");
const target = path.join(base, "index.html");

const logo = read("template/index.html").match(/<svg class="brand-logo"[\s\S]*?<\/svg>/)[0];
const body = read("editor.html").replaceAll("<!--logo-->", logo);
const literal = value => JSON.stringify(value).replace(/</g, "\\u003c");
const constants = [
  "const TEMPLATE = " + literal(read("template/index.html").replace(/\r\n/g, "\n")) + ";",
  'const DEFAULT_PHOTO = "data:image/jpeg;base64,' + b64("template/portrait.jpg") + '";',
  'const FONT = "' + b64("template/montserrat-cyrillic.woff2") + '";',
  "const FONT_LICENSE = " + literal(read("template/Montserrat-OFL.txt").replace(/\r\n/g, "\n")) + ";"
].join("\n");

const decoder = "/* jsQR, minified for ONETAP. Apache 2.0\n" + read("jsQR-LICENSE.txt") + "\n*/\n" + read("jsQR.min.js");
const js = decoder + ";\n" + ["render.js","generator-runtime.js","publish.js"].map(read).join("\n").replace(/\r\n/g, "\n");
const html = body + "<script>\n" + constants + "\n" + js + "\n</script></body></html>\n";
fs.writeFileSync(target, html, "utf8");
console.log("Generator rebuilt:", target, "bytes:", Buffer.byteLength(html));
