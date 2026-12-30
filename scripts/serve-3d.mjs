// Static server for the plan preview: node scripts/serve-3d.mjs
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../platform-ui/public/3d/", import.meta.url));
const port = Number(process.env.PORT) || 4190;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".bin": "application/octet-stream", ".jpg": "image/jpeg", ".webp": "image/webp" };
http
  .createServer(async (req, res) => {
    const path = normalize(join(root, new URL(req.url, "http://x").pathname.replace(/\/$/, "/index.html")));
    try {
      if (!path.startsWith(root.endsWith(sep) ? root : root + sep) || !types[extname(path)]) throw 0;
      const body = await readFile(path);
      res.writeHead(200, { "content-type": types[extname(path)] + "; charset=utf-8", "cache-control": "no-store" }).end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  })
  .listen(port, "127.0.0.1", () => console.log(`Plan preview: http://localhost:${port}`));
