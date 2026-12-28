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
  " " +
  cloud.replace("https://", "wss://") +
  "; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'";
const html = fs.readFileSync(dir + "/index.html", "utf8");
fs.writeFileSync(
  dir + "/index.html",
  html.replace(
    "<head>",
    '<head><meta http-equiv="Content-Security-Policy" content="' +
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

self.addEventListener('push',event=>{
 let data={}
 try{data=event.data.json()}catch{}
 const body=data.test?'測試成功！這台裝置可以收到 Lexi 提醒。':
  Number.isInteger(data.due)&&Number.isInteger(data.fresh)?'待複習 '+data.due+' 個 · 新單字 '+data.fresh+' 個':'今天還有單字可以複習。'
 event.waitUntil(self.registration.showNotification('Lexi · '+(data.test?'測試通知':'每日學習提醒'),{
 body,icon:new URL('icon.png',self.registration.scope).href,tag:data.test?'lexi-test':'lexi-daily-'+data.day
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 event.waitUntil((async()=>{
  const pages=await clients.matchAll({type:'window',includeUncontrolled:true})
  const page=pages.find(p=>p.url.startsWith(self.registration.scope))
  if(page)return page.focus()
  return clients.openWindow(self.registration.scope)
 })())
})
const prefix='lexi-'+self.registration.scope, version=prefix+'${Date.now()}'
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>c.addAll(${JSON.stringify(urls)}.map(path=>new Request(new URL(path,self.registration.scope),{cache:"reload"})))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(Promise.all([clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k))))]))
self.onfetch=e=>{if(new URL(e.request.url).origin===location.origin&&e.request.method==='GET')e.respondWith(caches.open(version).then(async c=>await c.match(e.request)||fetch(e.request)))}
`,
);
