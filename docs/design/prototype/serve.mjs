import { readFile, readdir } from 'node:fs/promises';
import http from 'node:http';
import { networkInterfaces } from 'node:os';

import { createReportCatalog, filterReportCatalog } from './public/catalog.js';
const root = new URL('./public/', import.meta.url);
const assets = new Map((await readdir(root)).map((name) => [name, new URL(name, root)]));
assets.set('mark.svg', new URL('../mark.svg', import.meta.url));
const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  svg: 'image/svg+xml',
  jpg: 'image/jpeg',
  png: 'image/png',
  webmanifest: 'application/manifest+json',
};
const server = http.createServer(async (req, res) => {
  try {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (pathname === '/api/reports' && req.method === 'GET') {
      const seed = searchParams.get('day') || '';
      const date = new Date(seed + 'T12:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(seed) || !Number.isFinite(+date)) {
        res.writeHead(400);
        res.end();
        return;
      }
      const result = filterReportCatalog(
        createReportCatalog(seed),
        Object.fromEntries(searchParams),
      );
      const offset = Math.max(0, Number.parseInt(searchParams.get('offset'), 10) || 0);
      const count = Math.min(50, Math.max(1, Number.parseInt(searchParams.get('count'), 10) || 8));
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(
        JSON.stringify({ items: result.slice(offset, offset + count), total: result.length }),
      );
      return;
    }
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!['GET', 'HEAD'].includes(req.method) || !assets.has(name)) {
      res.writeHead(404);
      res.end();
      return;
    }
    const data = await readFile(assets.get(name));
    const type = types[name.split('.').pop()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(400);
    res.end();
  }
});
let port = 5181;
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE' && port < 5200) {
    server.listen(++port, '0.0.0.0');
    return;
  }
  console.error(error.message);
  process.exitCode = 1;
});
server.on('listening', () => {
  console.log('Finevent（财事）已启动。电脑：http://localhost:' + port + '/');
  for (const nic of Object.values(networkInterfaces()).flat()) {
    if (nic && nic.family === 'IPv4' && !nic.internal)
      console.log('局域网：http://' + nic.address + ':' + port + '/');
  }
  console.log('保持此窗口开启。按 Ctrl+C 停止。');
});
server.listen(port, '0.0.0.0');
