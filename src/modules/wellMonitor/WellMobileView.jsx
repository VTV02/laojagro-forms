import React, { useState } from 'react';
import {
  Camera,
  ChevronRight,
  Lock,
  RotateCcw,
  ArrowUpRight,
} from 'lucide-react';
import { trPair } from '../../i18n';
import { shortAuthorName } from '../../utils/compostWorkflow';
import { hasPermission } from '../../utils/permissions';
import {
  WELL_NUMBERS,
  collectDayPhotos,
  collectWaterLevelPhotos,
  formatShortDayDate,
  formatWellNum,
  wellCode,
  wellTitleLo,
  wellTitleVi,
} from './wellUtils';

export default function WellMobileView({
  ledger,
  selectedDay = 1,
  onChangeDay,
  user,
  lang = 'both',
  onQuickEntryWell,
  onEditDayBulk,
  onOpenPhotoGallery,
}) {
  const canEditLocked = hasPermission(user, 'edit_locked');
  const canViewAnalytics = hasPermission(user, 'view_analytics');
  const [filterTab, setFilterTab] = useState('all'); // 'pending' | 'all' | 'history'

  if (!ledger) return null;

  const dayRow = ledger.days?.find((d) => d.day === selectedDay) || ledger.days?.[0];
  const filledCount = dayRow?.filledCount || 0;
  const pendingCount = 9 - filledCount;

  const firstMissingOpening = WELL_NUMBERS.find((w) => ledger.openingMeters?.[String(w)] == null) || null;
  const missingOpeningCount = WELL_NUMBERS.filter((w) => ledger.openingMeters?.[String(w)] == null).length;

  const recordedDays = [...(ledger.days || [])]
    .filter((d) => d.exists && d.filledCount > 0)
    .reverse();

  const visibleWells =
    filterTab === 'pending'
      ? WELL_NUMBERS.filter((w) => dayRow?.meters?.[String(w)] == null)
      : WELL_NUMBERS;

  return (
    <div className="space-y-3.5 animate-pin-up">
      {/* Slim Segmented Filter Row (Exact match with CompostF1Module tabs) */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="inline-flex items-center bg-zinc-200/60 p-1 rounded-xl text-xs shrink-0">
          {[
            { id: 'all', label: trPair(lang, '9 Giếng', '9 ບາດານ'), count: `${filledCount}/9` },
            { id: 'pending', label: trPair(lang, 'Chưa ghi', 'ຍັງບໍ່ບັນທຶກ'), count: pendingCount },
            { id: 'history', label: trPair(lang, 'Lịch sử', 'ປະຫວັດ'), count: recordedDays.length },
          ].map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-medium transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  active ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`text-[11px] font-mono tabular-nums ${active ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Quiet inline link to Opening Baseline (Row 6) */}
        <button
          type="button"
          onClick={() => onQuickEntryWell?.('opening', 1, firstMissingOpening || 1)}
          className={`px-2.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition cursor-pointer shrink-0 ${
            missingOpeningCount > 0
              ? 'text-amber-800 bg-amber-50/90 border border-amber-200/80 hover:border-amber-300'
              : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100'
          }`}
        >
          {missingOpeningCount > 0
            ? trPair(lang, `Đầu kỳ thiếu ${missingOpeningCount}/9`, `ຕົ້ນເດືອນຂາດ ${missingOpeningCount}/9`)
            : trPair(lang, 'Đầu kỳ (Hàng 6)', 'ຕົ້ນເດືອນ')}
        </button>
      </div>

      {/* TAB: WELL CARDS (Identical calm typography & structure to MobileCardsView.jsx) */}
      {filterTab !== 'history' ? (
        visibleWells.length === 0 ? (
          <div className="pin-card rounded-[20px] p-10 text-center text-xs text-zinc-500">
            {trPair(lang, 'Đã ghi đủ 9/9 giếng cho ngày này.', 'ບັນທຶກຄົບ 9/9 ບາດານແລ້ວ.')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {visibleWells.map((w) => {
              const k = String(w);
              const meterVal = dayRow?.meters?.[k] ?? null;
              const prevVal = dayRow?.prevMeters?.[k] ?? null;
              const consVal = dayRow?.consumptions?.[k] ?? null;
              const resetObj = dayRow?.resets?.[k] || null;
              const meta = dayRow?.field_meta?.[k] || null;
              const hasPhoto = Boolean(meta?.photoId);
              const isFilled = meterVal !== null;
              const wellMonthTotal = ledger.summary?.wellTotals?.[k] ?? 0;
              const waterLevel = ledger.waterLevels?.[k] ?? null;
              const levelMeta = ledger.monthMeta?.water_level_meta?.[k] || null;
              const hasLevelPhoto = Boolean(levelMeta?.photoId);

              return (
                <div
                  key={w}
                  className="pin-card pin-card-hover rounded-[20px] p-4 sm:p-5 flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-3">
                    {/* Clean 2-Line Typographic Header (No chunky black badge boxes) */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="text-xs font-mono text-zinc-400">
                            {wellCode(w)}
                          </span>
                          <h3 className="text-[15px] font-semibold text-zinc-950 tracking-tight truncate">
                            {trPair(lang, wellTitleVi(w), wellTitleLo(w))}
                          </h3>
                        </div>

                        <div className="mt-1 flex items-center gap-2 text-xs">
                          <span
                            className={`font-medium ${
                              isFilled ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {isFilled
                              ? trPair(lang, 'Đã ghi 9h', 'ບັນທຶກແລ້ວ')
                              : trPair(lang, 'Chưa ghi', 'ຍັງບໍ່ໄດ້ບັນທຶກ')}
                          </span>
                          {canViewAnalytics && consVal !== null && (
                            <>
                              <span className="text-zinc-300">·</span>
                              <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                                +{formatWellNum(consVal)} m³
                              </span>
                            </>
                          )}
                          {canViewAnalytics && wellMonthTotal > 0 && (
                            <>
                              <span className="text-zinc-300">·</span>
                              <span className="font-mono text-zinc-400 tabular-nums">
                                {trPair(lang, 'tháng', 'ເດືອນ')} {formatWellNum(wellMonthTotal)}
                              </span>
                            </>
                          )}
                          {resetObj?.enabled && (
                            <span className="inline-flex items-center gap-0.5 text-zinc-500 text-[11px]">
                              <RotateCcw className="w-3 h-3" /> Reset
                            </span>
                          )}
                        </div>
                      </div>

                      {isFilled && !canEditLocked && (
                        <Lock className="w-3.5 h-3.5 text-zinc-300 mt-1 shrink-0" />
                      )}
                    </div>

                    {/* Quiet Hairline Ledger */}
                    <div className="divide-y divide-zinc-100 border-y border-zinc-100 text-xs">
                      <button
                        type="button"
                        onClick={() => onQuickEntryWell?.('day', selectedDay, w)}
                        className="w-full py-2.5 flex items-center justify-between gap-2 text-left active:bg-zinc-50 -mx-1 px-1 rounded-md transition cursor-pointer"
                      >
                        <span className="text-zinc-500">
                          {trPair(lang, 'Đồng hồ 9h', 'ເລກໂມງ 9 ໂມງ')}
                        </span>
                        <span className="font-mono tabular-nums text-zinc-900">
                          <span className="text-zinc-400">
                            {prevVal !== null ? formatWellNum(prevVal) : '—'}
                          </span>
                          <span className="mx-1.5 text-zinc-300">→</span>
                          <span className={isFilled ? 'font-semibold text-zinc-950' : 'text-zinc-300'}>
                            {isFilled ? `${formatWellNum(meterVal)} m³` : '—'}
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onQuickEntryWell?.('water_level', 1, w)}
                        className="w-full py-2.5 flex items-center justify-between gap-2 text-left active:bg-zinc-50 -mx-1 px-1 rounded-md transition cursor-pointer"
                      >
                        <span className="text-zinc-500">
                          {trPair(lang, 'Mức nước ngày 01', 'ລະດັບນ້ຳວັນທີ 1')}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                          <span className={waterLevel !== null ? 'font-medium text-zinc-900' : 'text-zinc-400'}>
                            {waterLevel !== null ? `${formatWellNum(waterLevel)} m` : '—'}
                          </span>
                          {hasLevelPhoto && (
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenPhotoGallery?.(collectWaterLevelPhotos(ledger), `level_${k}`);
                              }}
                              className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                            />
                          )}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Calm Bottom Action Row (Exact MobileCardsView rhythm) */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-2">
                      {!isFilled ? (
                        <button
                          type="button"
                          onClick={() => onQuickEntryWell?.('day', selectedDay, w)}
                          className="pin-btn-primary h-10 sm:h-9 px-3.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap"
                        >
                          {trPair(lang, 'Ghi chỉ số 9h', 'ຈົດເລກໂມງ')}
                        </button>
                      ) : hasPhoto ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPhotoGallery?.(
                              collectDayPhotos(dayRow),
                              `${dayRow.log_date}_meter_${k}`
                            )
                          }
                          className="h-10 sm:h-9 px-3 rounded-xl bg-white border border-zinc-200 hover:border-zinc-400 text-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                        >
                          <Camera className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{trPair(lang, 'Xem ảnh', 'ເບິ່ງຮູບ')}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-zinc-400">
                          {trPair(lang, 'Đã ghi nhận', 'ບັນທຶກແລ້ວ')}
                        </span>
                      )}
                    </div>

                    {isFilled && canEditLocked ? (
                      <button
                        type="button"
                        onClick={() => onQuickEntryWell?.('day', selectedDay, w)}
                        className="h-9 px-2 -mr-1 inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-950 transition cursor-pointer whitespace-nowrap"
                      >
                        <span>{trPair(lang, 'Chỉnh sửa', 'ແກ້ໄຂ')}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onQuickEntryWell?.('water_level', 1, w)}
                        className="h-9 px-2 -mr-1 inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-950 transition cursor-pointer whitespace-nowrap"
                      >
                        <span>{trPair(lang, 'Mức nước', 'ລະດັບນ້ຳ')}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* TAB: HISTORY & MONTHLY SETUP */
        <div className="space-y-3">
          {/* Clean 2-Row Setup List */}
          <div className="pin-card rounded-[20px] divide-y divide-zinc-100 overflow-hidden">
            <button
              type="button"
              onClick={() => onQuickEntryWell?.('opening', 1, firstMissingOpening || 1)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 transition cursor-pointer"
            >
              <div>
                <div className="text-sm font-medium text-zinc-950">
                  {trPair(lang, 'Chỉ số đầu kỳ (Hàng 6)', 'ເລກໂມງຕົ້ນເດືອນ (ແຖວ 6)')}
                </div>
                <div className="text-xs text-zinc-500 mt-0.5 font-mono tabular-nums">
                  {9 - missingOpeningCount}/9 {trPair(lang, 'giếng đã có mốc', 'ບາດານ')}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onQuickEntryWell?.('water_level', 1, 1)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 transition cursor-pointer"
            >
              <div>
                <div className="text-sm font-medium text-zinc-950">
                  {trPair(lang, 'Mức nước ngày 01 (m)', 'ລະດັບນ້ຳວັນທີ 1 (m)')}
                </div>
                <div className="text-xs text-zinc-500 mt-0.5 font-mono tabular-nums">
                  {ledger.summary.waterLevelCount}/9 {trPair(lang, 'giếng đã đo', 'ບາດານ')}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>
          </div>

          {recordedDays.length === 0 ? (
            <div className="pin-card rounded-[20px] p-10 text-center text-xs text-zinc-400">
              {trPair(lang, 'Chưa có ngày nào được ghi trong tháng này.', 'ຍັງບໍ່ມີຂໍ້ມູນໃນເດືອນນີ້.')}
            </div>
          ) : (
            <div className="pin-card rounded-[20px] divide-y divide-zinc-100 overflow-hidden">
              {recordedDays.map((d) => {
                const photos = collectDayPhotos(d);
                return (
                  <div
                    key={d.log_date}
                    onClick={() => {
                      onChangeDay?.(d.day);
                      setFilterTab('all');
                    }}
                    className="px-4 py-3.5 hover:bg-zinc-50 transition cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-mono font-semibold text-zinc-950 tabular-nums">
                          {formatShortDayDate(d.log_date)}
                        </span>
                        <span className="text-xs text-zinc-400 font-mono tabular-nums">
                          {d.filledCount}/9
                        </span>
                        {canViewAnalytics && d.totalConsumption !== null && (
                          <span className="text-xs font-mono font-semibold text-zinc-800 tabular-nums">
                            · +{formatWellNum(d.totalConsumption)} m³
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-zinc-500 mt-0.5 truncate">
                        {d.operator_name ? shortAuthorName(d.operator_name, lang) : '—'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canEditLocked && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditDayBulk?.(d.day);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-medium cursor-pointer"
                        >
                          {trPair(lang, 'Sửa', 'ແກ້')}
                        </button>
                      )}
                      {photos.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenPhotoGallery?.(photos, photos[0].key);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-zinc-200 text-zinc-700 text-xs font-mono cursor-pointer"
                        >
                          <Camera className="w-3 h-3 text-emerald-600" />
                          <span>{photos.length}</span>
                        </button>
                      )}
                      <ChevronRight className="w-4 h-4 text-zinc-300" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
