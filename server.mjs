/**
 * Standalone production Node server for Semantic Page Structure.
 * Serves the built static assets from ./dist and the API routes listed in src/lib/node-bridge.ts.
 *
 * Usage:
 *   npm run build
 *   npm start
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'tsx/esm/api';

register();

const { handleApiRequest } = await import('./src/lib/api-handler.ts');
const { bridgeToWebHandler, isApiRoute } = await import('./src/lib/node-bridge.ts');
const { SECURITY_HEADERS } = await import('./src/lib/security-headers.ts');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 8765);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }

  if (isApiRoute(urlPath)) {
    await bridgeToWebHandler(req, res, handleApiRequest, `http://localhost:${PORT}`);
    return;
  }

  // Resolve inside dist/ and refuse anything that escapes it. Comparing with a
  // trailing separator stops sibling folders such as dist-old/ from matching.
  let filePath = path.resolve(DIST_DIR, '.' + (urlPath === '/' ? '/index.html' : urlPath));
  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.statusCode = 404;
    res.end('Not found. Run `npm run build` first.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader(
    'Content-Type',
    MIME_TYPES[ext] || 'application/octet-stream'
  );
  if (ext === '.html') {
    res.setHeader('Cache-Control', 'no-store');
  }
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`Semantic Page Structure running at http://localhost:${PORT}`);
});
