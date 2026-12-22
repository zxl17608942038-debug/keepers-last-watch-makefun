// Local preview server: `node serve.ts`, then visit the printed URL.
// Serves only the static files under game/; the game itself makes no
// network requests once loaded.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const gameDir = join(dirname(fileURLToPath(import.meta.url)), "game");
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
};

createServer(async (req, res) => {
  const wanted = normalize(decodeURIComponent((req.url || "/").split("?")[0]));
  const file = join(gameDir, wanted === "/" ? "index.html" : wanted);
  if (!file.startsWith(gameDir)) { res.writeHead(403).end("outside the cottage"); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("no such corner of the room");
  }
}).listen(8080, () => console.log("The Keeper's Last Watch is open at http://localhost:8080"));
