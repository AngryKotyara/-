import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, realpath } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { categories, getCatalog, getPatent, listPatents, openCatalog, root } from './catalog.mjs';

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8' };
const json = (res, code, value, method) => {
  const body = JSON.stringify(value);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' });
  res.end(method === 'HEAD' ? undefined : body);
};
export function createApp({ db, frontendDir = resolve(root, 'dist'), serveFrontend = true, allowedOrigins = [] }) {
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        res.setHeader('Vary', 'Origin');
        if (req.headers.origin && allowedOrigins.includes(req.headers.origin)) {
          res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
          res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        }
        if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
        if (!['GET', 'HEAD'].includes(req.method)) {
          res.setHeader('Allow', 'GET, HEAD, OPTIONS');
          json(res, 405, { error: 'Метод не поддерживается' }, req.method); return;
        }
        if (url.pathname === '/api/health') { json(res, 200, { status: 'ok', publications: db.prepare('SELECT count(*) AS total FROM patents').get().total }, req.method); return; }
        if (url.pathname === '/api/catalog') { json(res, 200, getCatalog(db), req.method); return; }
        if (url.pathname === '/api/categories') {
          const counts = new Map(db.prepare('SELECT category, count(*) AS total FROM patents GROUP BY category').all().map(x => [x.category, x.total]));
          json(res, 200, { items: categories.map(x => ({ ...x, count: counts.get(x.id) || 0 })) }, req.method); return;
        }
        if (url.pathname === '/api/patents') {
          const params = Object.fromEntries(url.searchParams);
          if (url.search.length > 3000 || (params.q || '').length > 500) { json(res, 400, { error: 'Слишком длинный запрос' }, req.method); return; }
          for (const [key, fallback, max] of [['limit', 24, 100], ['offset', 0, 1000000]]) {
            if (params[key] !== undefined && !/^\d+$/.test(params[key])) { json(res, 400, { error: `Некорректный ${key}` }, req.method); return; }
            params[key] = params[key] === undefined ? fallback : Number(params[key]);
            if (params[key] > max || (key === 'limit' && params[key] < 1)) { json(res, 400, { error: `Некорректный ${key}` }, req.method); return; }
          }
          if (params.category && !categories.some(x => x.id === params.category)) { json(res, 400, { error: 'Неизвестный раздел' }, req.method); return; }
          json(res, 200, listPatents(db, params), req.method); return;
        }
        if (url.pathname.startsWith('/api/patents/')) {
          const doc = getPatent(db, decodeURIComponent(url.pathname.slice('/api/patents/'.length)));
          json(res, doc ? 200 : 404, doc || { error: 'Публикация не найдена' }, req.method); return;
        }
        json(res, 404, { error: 'Маршрут не найден' }, req.method); return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) { res.setHeader('Allow', 'GET, HEAD'); json(res, 405, { error: 'Метод не поддерживается' }, req.method); return; }
      if (!serveFrontend) { json(res, 404, { error: 'Фронтенд размещён отдельно' }, req.method); return; }
      // Only the built frontend is reachable. Resolve symlinks before serving files.
      const pathname = decodeURIComponent(url.pathname);
      if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').some(x => x.startsWith('.'))) { json(res, 404, { error: 'Файл не найден' }, req.method); return; }
      const base = await realpath(frontendDir);
      const target = await realpath(resolve(base, '.' + (pathname === '/' ? '/index.html' : pathname)));
      if (!target.startsWith(base + sep)) { json(res, 404, { error: 'Файл не найден' }, req.method); return; }
      const info = await stat(target);
      if (!info.isFile()) { json(res, 404, { error: 'Файл не найден' }, req.method); return; }
      res.writeHead(200, { 'Content-Type': mime[extname(target)] || 'application/octet-stream', 'Content-Length': info.size, 'Cache-Control': 'no-cache' });
      if (req.method === 'HEAD') res.end();
      else createReadStream(target).on('error', () => res.destroy()).pipe(res);
    } catch (error) {
      if (res.headersSent) { res.destroy(); return; }
      const code = ['ENOENT', 'ENOTDIR'].includes(error.code) ? 404 : error instanceof URIError ? 400 : 500;
      if (code === 500) console.error('Request failed:', error.message);
      json(res, code, { error: code === 500 ? 'Ошибка сервера' : 'Файл или запрос не найден' }, req.method);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const db = openCatalog();
  const app = createApp({ db, serveFrontend: process.env.SERVE_FRONTEND !== 'false', allowedOrigins: (process.env.FRONTEND_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean) });
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => console.log(`Строительный радар: http://${host}:${port}`));
  const shutdown = () => app.close(() => { db.close(); process.exit(0); });
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
