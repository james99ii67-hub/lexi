import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
let old = true;
const server = http.createServer((req, res) => {
  const file = req.url === "/" ? "index.html" : req.url.slice(1);
  if (
    !/^[\w./-]+$/.test(file) ||
    file.includes("..") ||
    !fs.existsSync("dist/" + file)
  )
    return res.writeHead(404).end();
  res.setHeader(
    "Content-Type",
    { js: "application/javascript", css: "text/css", html: "text/html" }[
      file.split(".").pop()
    ] || "application/octet-stream",
  );
  res.setHeader("Cache-Control", "no-cache");
  if (old && file === "sw.js")
    return res.end(
      "self.oninstall=e=>e.waitUntil(caches.open('lexi-'+self.registration.scope+'1').then(c=>c.add('./')));self.onactivate=e=>e.waitUntil(clients.claim());self.onfetch=e=>e.respondWith(caches.match(e.request).then(x=>x||fetch(e.request)))",
    );
  if (old && file === "index.html")
    return res.end(
      '<script>navigator.serviceWorker.register("./sw.js")</script>old app',
    );
  res.end(fs.readFileSync("dist/" + file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const b = await chromium.launch({
  executablePath: process.env.LEXI_CHROMIUM ?? "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 320, height: 650 } });
  p.setDefaultTimeout(10000);
  await p.goto("http://127.0.0.1:" + server.address().port + "/");
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
  old = false;
  await p.evaluate(async () => {
    const changed = new Promise((resolve) =>
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => resolve(true),
        { once: true },
      ),
    );
    await (await navigator.serviceWorker.ready).update();
    return changed;
  });
  await p.context().setOffline(true);
  await p.reload();
  await p.locator("input[type=password]").waitFor();
  await p.getByText("開始學習", { exact: true }).click();
  await p.locator(".hero").waitFor();
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.getByRole("button", { name: "登入", exact: true }).click();
  await p.locator("input[type=password]").waitFor();
  console.log(
    "PASS upgrade from cached old app while still open, offline launch and login navigation",
  );
} finally {
  await b.close();
  server.close();
}
