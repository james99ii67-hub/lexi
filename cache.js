import fs from "node:fs";
const dir = process.env.LEXI_TEST_BUILD === "1" ? "cloud-dist" : "dist";
const cloud = process.env.VITE_SUPABASE_URL || "";
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
if (
  (cloud || key) &&
  (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(cloud) ||
    !/^sb_publishable_[\w-]+$/.test(key))
)
  throw Error("Invalid Supabase publishable configuration");
const policy =
  "default-src 'self'; connect-src 'self' https://api.github.com https://raw.githubusercontent.com " +
  cloud +
  "; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'";
const html = fs.readFileSync(dir + "/index.html", "utf8");
fs.writeFileSync(
  dir + "/index.html",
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
    .readdirSync(dir, { recursive: true })
    .filter((f) => fs.statSync(dir + "/" + f).isFile()),
];
fs.writeFileSync(
  dir + "/sw.js",
  `
const prefix='lexi-'+self.registration.scope, version=prefix+'${Date.now()}'
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>c.addAll(${JSON.stringify(urls)}.map(path=>new Request(new URL(path,self.registration.scope),{cache:"reload"})))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(Promise.all([clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k))))]))
self.onfetch=e=>{if(new URL(e.request.url).origin===location.origin&&e.request.method==='GET')e.respondWith(caches.open(version).then(async c=>await c.match(e.request)||fetch(e.request)))}
`,
);
