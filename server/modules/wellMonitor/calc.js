/**
 * Pure calculation engine for Well Monitoring (Phiếu theo dõi vận hành hệ giếng khoan).
 * Shared by backend API routes and Excel exporter so computed values are 100% consistent.
 */

export const DEFAULT_WELL_COUNT = 9;

export function round2(n) {
  return Math.round(n * 100) / 100;
}

export function toNullableNum(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(String(val).replace(',', '.').trim());
  if (!Number.isFinite(n)) return null;
  return round2(n);
}

export function getDaysInMonth(year, month) {
  return new Date(Number(year), Number(month), 0).getDate();
}

export function parseYm(ym) {
  const m = String(ym || '').trim().match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  return { year, month, ym: `${year}-${String(month).padStart(2, '0')}` };
}

export function getPrevYm(year, month) {
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  return {
    year: prevYear,
    month: prevMonth,
    ym: `${prevYear}-${String(prevMonth).padStart(2, '0')}`,
  };
}

export function formatIsoDate(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function safeJsonParse(raw, fallback) {
  if (raw && typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw || '');
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Computes the complete monthly ledger for well_monitor:
 * - Effective Row 6 opening baseline (manual override > previous month's latest reading)
 * - Per-day, per-well consumption (handling skipped days & mid-month meter resets)
 * - Daily total consumption (Col T) & running monthly cumulative (Col U)
 * - Summary KPIs & per-well totals
 */
export function computeWellMonthLedger({
  year,
  month,
  wellCount = DEFAULT_WELL_COUNT,
  manualOpeningMeters = {},
  carryoverOpeningMeters = {},
  carryoverDates = {},
  dailyLogsByDay = {},
  waterLevels = {},
  prevWaterLevels = {},
}) {
  const daysInMonth = getDaysInMonth(year, month);
  const ym = `${year}-${String(month).padStart(2, '0')}`;

  // 1. Resolve Row 6 opening baseline for each well
  const openingMeters = {};
  const openingSources = {}; // 'manual' | 'carryover' | 'none'
  const openingCarryoverDates = {};

  for (let w = 1; w <= wellCount; w++) {
    const k = String(w);
    const manualVal = toNullableNum(manualOpeningMeters?.[k]);
    const carryVal = toNullableNum(carryoverOpeningMeters?.[k]);
    if (manualVal !== null) {
      openingMeters[k] = manualVal;
      openingSources[k] = 'manual';
    } else if (carryVal !== null) {
      openingMeters[k] = carryVal;
      openingSources[k] = 'carryover';
      openingCarryoverDates[k] = carryoverDates?.[k] || '';
    } else {
      openingMeters[k] = null;
      openingSources[k] = 'none';
    }
  }

  // Track last known meter & row index (row 6 = opening, row 6 + d = day d)
  const lastMeter = {};
  const lastRowNum = {};
  for (let w = 1; w <= wellCount; w++) {
    const k = String(w);
    lastMeter[k] = openingMeters[k];
    lastRowNum[k] = openingMeters[k] !== null ? 6 : null;
  }

  const days = [];
  let runningCumulative = 0;
  let recordedDayCount = 0;
  const wellTotals = {};
  for (let w = 1; w <= wellCount; w++) wellTotals[String(w)] = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const log = dailyLogsByDay[d] || dailyLogsByDay[String(d)] || null;
    const logDate = formatIsoDate(year, month, d);
    const meters = {};
    const prevMeters = {};
    const prevRows = {};
    const consumptions = {};
    const resets = {};
    const anomalies = {};
    let dayFilledCount = 0;
    let dayHasConsumption = false;
    let dayTotal = 0;

    for (let w = 1; w <= wellCount; w++) {
      const k = String(w);
      const cur = toNullableNum(log?.meters?.[k]);
      const prev = lastMeter[k];
      const prevRow = lastRowNum[k];
      const resetObj = log?.resets?.[k] || null;

      meters[k] = cur;
      prevMeters[k] = prev;
      prevRows[k] = prevRow;
      resets[k] = resetObj;
      consumptions[k] = null;
      anomalies[k] = null;

      if (cur !== null) {
        dayFilledCount++;
        if (resetObj && resetObj.enabled !== false) {
          const oldFinal = toNullableNum(resetObj.old_final);
          let cons = cur;
          if (oldFinal !== null && prev !== null && oldFinal >= prev) {
            cons = round2((oldFinal - prev) + cur);
          } else {
            cons = round2(cur);
          }
          consumptions[k] = cons;
          dayTotal = round2(dayTotal + cons);
          wellTotals[k] = round2(wellTotals[k] + cons);
          dayHasConsumption = true;
        } else if (prev !== null) {
          const diff = round2(cur - prev);
          if (diff < 0) {
            anomalies[k] = 'decrease';
          } else {
            consumptions[k] = diff;
            dayTotal = round2(dayTotal + diff);
            wellTotals[k] = round2(wellTotals[k] + diff);
            dayHasConsumption = true;
          }
        } else {
          anomalies[k] = 'missing_opening';
        }
        lastMeter[k] = cur;
        lastRowNum[k] = 6 + d;
      }
    }

    if (dayFilledCount > 0) recordedDayCount++;

    const totalConsumption = dayHasConsumption ? dayTotal : null;
    if (totalConsumption !== null) {
      runningCumulative = round2(runningCumulative + totalConsumption);
    }

    days.push({
      day: d,
      rowNum: 6 + d,
      log_date: logDate,
      exists: Boolean(log),
      meters,
      prevMeters,
      prevRows,
      consumptions,
      resets,
      anomalies,
      filledCount: dayFilledCount,
      totalConsumption,
      cumulative: totalConsumption !== null ? runningCumulative : null,
      operator_name: log?.operator_name || '',
      notes: log?.notes || '',
      field_meta: log?.field_meta || {},
      updated_at: log?.updated_at || '',
      updated_by: log?.updated_by || '',
    });
  }

  // Water levels normalized
  const normalizedLevels = {};
  const normalizedPrevLevels = {};
  let waterLevelCount = 0;
  for (let w = 1; w <= wellCount; w++) {
    const k = String(w);
    const val = toNullableNum(waterLevels?.[k]);
    normalizedLevels[k] = val;
    if (val !== null) waterLevelCount++;
    normalizedPrevLevels[k] = toNullableNum(prevWaterLevels?.[k]);
  }

  // Top consuming well
  let topWell = null;
  for (let w = 1; w <= wellCount; w++) {
    const k = String(w);
    if (wellTotals[k] > 0 && (!topWell || wellTotals[k] > topWell.total)) {
      topWell = { well: w, code: `GK${String(w).padStart(2, '0')}`, total: wellTotals[k] };
    }
  }

  const daysWithTotal = days.filter((d) => d.totalConsumption !== null);
  const avgDaily = daysWithTotal.length > 0 ? round2(runningCumulative / daysWithTotal.length) : 0;

  return {
    ym,
    year,
    month,
    daysInMonth,
    wellCount,
    openingMeters,
    openingSources,
    openingCarryoverDates,
    days,
    waterLevels: normalizedLevels,
    prevWaterLevels: normalizedPrevLevels,
    summary: {
      totalMonthlyConsumption: runningCumulative,
      avgDailyConsumption: avgDaily,
      recordedDayCount,
      daysWithConsumptionCount: daysWithTotal.length,
      waterLevelCount,
      wellTotals,
      topWell,
      latestMeterByWell: lastMeter,
    },
  };
}
