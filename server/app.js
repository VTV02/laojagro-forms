import express from 'express';
import { initDbOnce } from './db.js';
import coreRoutes from './routes/core.js';
import { mountFormModules } from './modules/registry.js';

export function createApiApp({ lazyInit = false } = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  if (lazyInit) {
    app.use('/api', async (_req, _res, next) => {
      try {
        await initDbOnce();
        next();
      } catch (err) {
        next(err);
      }
    });
  }

  // 1. Platform Core Routes (Auth, Departments, Form Registry, Users, Audit Logs)
  app.use('/api', coreRoutes);

  // 2. Pluggable Department Form Modules (compost_f1, and future LP/WH/QC/TC forms)
  mountFormModules(app);

  // Global JSON error handler for async routes
  app.use((err, req, res, _next) => {
    console.error('Server error:', err);
    if (req.path.startsWith('/api/')) {
      return res.status(500).json({ error: err.message || 'Internal Server Error' });
    }
    res.status(500).send('Internal Server Error');
  });

  return app;
}
