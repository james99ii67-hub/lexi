import fs from "node:fs";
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
