import CompostF1Module from './compostF1/CompostF1Module';
import WellMonitorModule from './wellMonitor/WellMonitorModule';
import DynamicExcelModule from './dynamicExcel/DynamicExcelModule';

/**
 * Central Frontend Form Module Registry.
 * To add a new form for any department (TC, LP, WH, QC, HR...):
 * 1. Build `src/modules/<newModule>/<NewModule>.jsx` following the standard module props.
 * 2. Register its `module_key` below — routing, RBAC, Hub cards, and Header breadcrumb wire automatically.
 */
export const FORM_MODULE_REGISTRY = {
  compost_f1: {
    key: 'compost_f1',
    component: CompostF1Module,
  },
  well_monitor: {
    key: 'well_monitor',
    component: WellMonitorModule,
  },
  dynamic_excel: {
    key: 'dynamic_excel',
    component: DynamicExcelModule,
  },
};

export function hasFormModule(moduleKey) {
  return Boolean(moduleKey && FORM_MODULE_REGISTRY[moduleKey]);
}

export function getFormModule(moduleKey) {
  return FORM_MODULE_REGISTRY[moduleKey] || null;
}
