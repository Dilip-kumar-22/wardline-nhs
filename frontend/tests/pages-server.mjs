/**
 * Serves a built site under a sub-path the way GitHub Pages serves a project site: files only, no rewrite of unknown
 * paths to index.html.   node tests/pages-server.mjs <dist> </base/> <port>
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const [dist, base, port] = process.argv.slice(2);
if (!dist || !base?.startsWith('/') || !base.endsWith('/') || !port) {
  console.error('usage: node tests/pages-server.mjs <dist> </base/> <port>');
  process.exit(2);
}
const root = path.resolve(dist);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2' };

await stat(path.join(root, 'index.html')); // fail at once if there is no build to serve
createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!url.pathname.startsWith(base)) return res.writeHead(404).end('outside the project site');
  let file = path.join(root, decodeURIComponent(url.pathname.slice(base.length)));
  if (file !== root && !file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(await readFile(file));
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(Number(port), () => {
  console.log(`serving ${root} at http://localhost:${port}${base}`);
});
