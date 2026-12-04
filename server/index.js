import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDb, closeDb, isTursoMode } from './db.js';
import { createApiApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const app = createApiApp();

async function startServer() {
  await initDb();

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(ROOT_DIR, 'dist');
    const publicPath = path.join(ROOT_DIR, 'public');

    // Never cache Service Worker or Web App Manifest so phones get instant updates
    const noCacheFiles = new Set(['/sw.js', '/manifest.webmanifest', '/index.html']);
    const setCacheHeaders = (res, filePath) => {
      const rel = '/' + path.basename(filePath);
      if (noCacheFiles.has(rel)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else if (filePath.includes(`${path.sep}assets${path.sep}`) && !filePath.endsWith('.jpg')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    };

    if (fs.existsSync(publicPath)) {
      app.use(expressStatic(publicPath, setCacheHeaders));
    }
    app.use(expressStatic(distPath, setCacheHeaders));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    const mode = isTursoMode() ? 'Turso Cloud SQLite' : 'Local SQLite';
    console.log(`Lao-Jagro Multi-Department Form System (${mode}) running at http://localhost:${PORT}`);
  });

  const shutdown = (signal) => {
    console.log(`\nReceived ${signal}, shutting down cleanly...`);
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

import express from 'express';
function expressStatic(dir, setHeaders) {
  return express.static(dir, { setHeaders });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
