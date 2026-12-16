import fs from "node:fs";
// Limit the deployed PWA to its static assets and the two GitHub feed origins.
const policy =
  "default-src 'self'; connect-src 'self' https://api.github.com https://raw.githubusercontent.com; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'";
const html = fs.readFileSync("dist/index.html", "utf8");
fs.writeFileSync(
  "dist/index.html",
  html.replace(
    '<html lang="zh-Hant-TW">',
    '<html lang="zh-Hant-TW"><meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '">',
  ),
);
const urls = [
  "./",
  ...fs
    .readdirSync("dist", { recursive: true })
    .filter((f) => fs.statSync("dist/" + f).isFile()),
];
fs.writeFileSync(
  "dist/sw.js",
  `
const prefix='lexi-'+self.registration.scope, version=prefix+'${Date.now()}'
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>c.addAll(${JSON.stringify(urls)})))
self.onactivate=e=>e.waitUntil(Promise.all([clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k))))]))
self.onfetch=e=>{if(new URL(e.request.url).origin===location.origin&&e.request.method==='GET')e.respondWith(caches.open(version).then(async c=>await c.match(e.request)||fetch(e.request)))}
`,
);
