// Package the Vite build for local demos with no server or external assets.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const read = (path) => readFileSync("dist" + path, "utf8");
const assets = (path) => readFileSync("dist" + path).toString("base64");
const html = read("/index.html");
const script = read(html.match(/src="(\/assets\/[^"]+\.js)"/)[1]);
const css = read(html.match(/href="(\/assets\/[^"]+\.css)"/)[1]).replace(
  /\/assets\/[\w-]+\.(woff2?)/g,
  (file, type) => "data:font/" + type + ";base64," + assets(file),
);
const js = script
  // The Shopify page is a separate download, which a single file can't load. Link to the live one.
  .replace(/(["'`])\?shopify\1/g, '"https://catalog.samalbanese.com/?shopify"')
  .replace(/\/assets\/products-[\w-]+\.webp/g, (file) => "data:image/webp;base64," + assets(file))
  .replace(
    /new URL\([^)]*?(\/assets\/worker-[\w-]+\.js)[^)]*?import\.meta\.url\),\{type:.module.\}/,
    (_, path) =>
      'URL.createObjectURL(new Blob([Uint8Array.from(atob("' +
      Buffer.from('(()=>{"use strict";\n' + read(path) + "\n})();").toString("base64") +
      '"),c=>c.charCodeAt(0))],{type:"text/javascript"}))',
  );
if (!js.includes("URL.createObjectURL(new Blob([Uint8Array") || css.includes("/assets/"))
  throw Error("Vite asset layout changed. Check worker and font paths.");
const page = html
  .replace(
    /<script .*?<\/script>/,
    () => '<script type="module">' + js.replace(/<\/script/gi, "<\\/script") + "</script>",
  )
  .replace(/<link rel="stylesheet"[^>]*>/, () => "<style>" + css + "</style>");
mkdirSync("artifacts", { recursive: true });
writeFileSync("artifacts/Marketplace-Operations-Studio.html", page);
