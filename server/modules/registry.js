import compostF1Router, { getCompostRecordCount } from './compostF1/routes.js';
import wellMonitorRouter, { getWellMonitorRecordCount } from './wellMonitor/routes.js';
import dynamicExcelRouter, { getDynamicFormRecordCount } from './dynamicExcel/routes.js';

/**
 * Central Backend Form Module Registry.
 * To add a new form for any department (TC, LP, WH, QC, HR...):
 * 1. Create `server/modules/<newKey>/routes.js` (+ Excel exporter using its template).
 * 2. Register it in FORM_MODULES below — mount path `/api/forms/<slug>` is wired automatically.
 */
export const FORM_MODULES = [
  {
    key: 'compost_f1',
    slug: 'compost-f1',
    router: compostF1Router,
    // Legacy top-level `/api/batches` & `/api/export/xlsx` alias kept for zero-downtime compatibility
    legacyMountRoot: true,
    countRecords: getCompostRecordCount,
  },
  {
    key: 'well_monitor',
    slug: 'well-monitor',
    router: wellMonitorRouter,
    legacyMountRoot: false,
    countRecords: getWellMonitorRecordCount,
  },
  {
    key: 'dynamic_excel',
    slug: 'dynamic',
    router: dynamicExcelRouter,
    legacyMountRoot: false,
    countRecords: getDynamicFormRecordCount,
  },
];

export function mountFormModules(app) {
  for (const mod of FORM_MODULES) {
    app.use(`/api/forms/${mod.slug}`, mod.router);
    if (mod.legacyMountRoot) {
      app.use('/api', mod.router);
    }
  }
}

export async function getModuleRecordCount(moduleKey, formId = null) {
  const mod = FORM_MODULES.find((m) => m.key === moduleKey);
  if (!mod || typeof mod.countRecords !== 'function') return 0;
  try {
    return await mod.countRecords(formId);
  } catch {
    return 0;
  }
}
