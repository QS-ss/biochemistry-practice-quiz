import http from "node:http";
import os from "node:os";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 4173);
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png"
};

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);
    const pathname = decodeURIComponent(url.pathname);
    const file = pathname.endsWith("/") ? pathname + "index.html" : pathname;
    if (!/^\/(?:docs\/)?(?:index\.html|sw\.js|manifest\.webmanifest|icon-(?:192|512)\.png|医学生物化学题库-优化版\.html)$/.test(file)) {
      response.writeHead(404).end("Not found");
      return;
    }
    const content = await readFile(path.join(root, file));
    const contentType = contentTypes[path.extname(file)];
    response.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store"
    });
    response.end(content);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`本地预览：http://localhost:${port}`);
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal) {
        console.log(`手机访问：http://${address.address}:${port}`);
      }
    }
  }
});
