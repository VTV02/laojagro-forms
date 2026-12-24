import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, RotateCcw } from 'lucide-react';
import { formatMetaTime, shortAuthorName } from '../../utils/compostWorkflow';
import {
  WELL_NUMBERS,
  collectDayPhotos,
  collectOpeningPhotos,
  collectWaterLevelPhotos,
  formatWellNum,
  wellCode,
} from './wellUtils';

export default function WellSheetView({
  ledger,
  lang = 'both',
  onEditDay,
  onEditOpening,
  onEditWaterLevels,
  onQuickEntryWell,
  onOpenPhotoGallery,
}) {
  const [tooltip, setTooltip] = useState(null);

  if (!ledger) return null;

  const monthStr = String(ledger.month).padStart(2, '0');
  const yearStr = String(ledger.year);
  const dayMap = new Map((ledger.days || []).map((d) => [d.day, d]));

  function formatUniqueOperators(raw) {
    const parts = String(raw || '')
      .split(/[,\r\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const p of parts) {
      const k = p.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(shortAuthorName(p, lang));
    }
    return out;
  }

  // Compute deduplicated Column V display:
  // - Deduplicate same account within a day (even if saved 9 wells one-by-one)
  // - Show operator name on the first day of each operator's run; repeat days by the same person stay blank
  const displayedOperatorByDay = new Map();
  let lastOpKey = '';
  for (let dayNum = 1; dayNum <= 31; dayNum++) {
    const d = dayMap.get(dayNum);
    const uniqueOps = formatUniqueOperators(d?.operator_name);
    if (uniqueOps.length === 0) continue;
    const key = uniqueOps.map((s) => s.toLowerCase()).join('|');
    if (key !== lastOpKey) {
      displayedOperatorByDay.set(dayNum, uniqueOps);
      lastOpKey = key;
    }
  }

  function showCellTooltip(e, title, value, meta, extra = '') {
    if (!meta?.by && !extra && !value) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({
      x: Math.min(Math.max(rect.left + rect.width / 2, 110), window.innerWidth - 110),
      y: rect.top - 8,
      title,
      value,
      by: meta?.by ? shortAuthorName(meta.by, lang) : '',
      at: meta?.at ? formatMetaTime(meta.at) : '',
      hasPhoto: Boolean(meta?.photoId),
      extra,
    });
  }

  return (
    <div className="pin-card rounded-[22px] p-3 sm:p-5 print-only-sheet overflow-hidden">
      {/* Scrollable full 22-column official company sheet */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[1380px] font-form-serif text-black bg-white">
          {/* Header Block matching Rows 1-3 */}
          <div className="mb-2">
            <div className="text-[12px] font-bold tracking-wide">
              TRANG TRẠI BÒ SỮA VINAMILK LÀO-JAGRO XIÊNG KHOẢNG
            </div>
            <div className="text-center mt-1.5 mb-2">
              <div className="text-[15px] font-bold uppercase leading-snug">
                PHIẾU THEO DÕI VẬN HÀNH HỆ GIẾNG KHOAN THÁNG {monthStr}/{yearStr}
              </div>
              <div className="text-[13.5px] font-bold leading-snug">
                ໃບຕິດຕາມໃຊ້ງານລະບົບນ້ຳບາດານປະຈຳເດືອນ {monthStr}/{yearStr}
              </div>
            </div>
            <div className="text-[12px] font-semibold leading-snug mb-1.5">
              <div>Bảng theo dõi chỉ số tiêu thụ giếng khoan (ghi vào 9h sáng hàng ngày)</div>
              <div className="font-normal">
                ຕາຕະລາງຕິດຕາມເລກດັດສະນີທີ່ໃຊ້ໄດ້ຂອງບາດານ ( ຈົດທຸກໆມື້9ໂມງເຊົ້າ )
              </div>
            </div>
          </div>

          {/* TABLE 1: Daily Meter & Consumption */}
          <table className="w-full border-collapse border border-black text-[11px] text-center table-fixed">
            <thead>
              <tr className="bg-zinc-50/70">
                <th rowSpan={2} className="border border-black px-1 py-1.5 w-[56px] sticky left-0 z-10 bg-zinc-50">
                  <div>Ngày</div>
                  <div className="font-normal text-[10px]">ວັນທີ່</div>
                </th>
                {WELL_NUMBERS.map((w) => (
                  <th key={w} colSpan={2} className="border border-black px-1 py-1.5 font-bold">
                    <div>Giếng số {w}</div>
                    <div className="font-normal text-[10px]">ອ່າງນ້ຳບາດານ{w}</div>
                  </th>
                ))}
                <th rowSpan={2} className="border border-black px-1 py-1.5 w-[74px] bg-[#D9E1F2]">
                  <div>Tổng tiêu thụ</div>
                  <div>(m3)</div>
                  <div className="font-normal text-[9.5px]">ລວມເລກທັງໝົດ</div>
                </th>
                <th rowSpan={2} className="border border-black px-1 py-1.5 w-[74px]">
                  <div>Lũy kế</div>
                  <div>(m3)</div>
                  <div className="font-normal text-[9.5px]">ສະສົມ (m3)</div>
                </th>
                <th rowSpan={2} className="border border-black px-1.5 py-1.5 w-[108px]">
                  <div>Nhân viên thực hiện</div>
                  <div className="font-normal text-[9.5px]">ພ/ງທີ່ປະຕິບັດ</div>
                </th>
              </tr>
              <tr className="bg-zinc-50/50 text-[9.5px] leading-tight">
                {WELL_NUMBERS.map((w) => (
                  <React.Fragment key={w}>
                    <th className="border border-black px-0.5 py-1.5 font-semibold w-[56px]">
                      <div>Chỉ số đồng hồ (m3)</div>
                      <div className="font-normal text-[8.5px]">ເລກໂມງ</div>
                    </th>
                    <th className="border border-black px-0.5 py-1.5 font-semibold w-[50px] bg-[#FFFF00]/75">
                      <div>Chỉ số tiêu thụ (m3)</div>
                      <div className="font-normal text-[8.5px]">ໃຊ້ໄດ້</div>
                    </th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>

            <tbody>
              {/* ROW 6: Opening Baseline (end of previous month) */}
              <tr
                onClick={onEditOpening}
                className="hover:bg-sky-50/70 transition cursor-pointer bg-zinc-50/40"
                title="Nhấn để nhập/chỉnh chỉ số đồng hồ đầu kỳ (Hàng 6)"
              >
                <td className="border border-black px-1 py-1.5 sticky left-0 z-10 bg-zinc-50 font-sans">
                  <span className="no-print text-[10px] font-medium text-zinc-500 leading-none">
                    Đầu kỳ
                  </span>
                </td>
                {WELL_NUMBERS.map((w) => {
                  const k = String(w);
                  const val = ledger.openingMeters?.[k];
                  const source = ledger.openingSources?.[k];
                  const meta = ledger.monthMeta?.opening_meta?.[k];
                  const hasPhoto = Boolean(meta?.photoId);

                  return (
                    <React.Fragment key={w}>
                      <td
                        onMouseEnter={(e) =>
                          showCellTooltip(
                            e,
                            `Đầu kỳ · ${wellCode(w)}`,
                            val != null ? `${formatWellNum(val)} m³` : '—',
                            meta,
                            source === 'carryover' ? 'Tự động kéo từ tháng trước' : ''
                          )
                        }
                        onMouseLeave={() => setTooltip(null)}
                        onClick={(e) => {
                          if (hasPhoto) {
                            e.stopPropagation();
                            onOpenPhotoGallery?.(collectOpeningPhotos(ledger), `opening_${k}`);
                          }
                        }}
                        className="border border-black px-1 py-1.5 relative font-mono text-[10.5px] font-semibold text-zinc-800"
                      >
                        {val !== null && val !== undefined ? formatWellNum(val) : ''}
                        {hasPhoto && (
                          <span className="no-print absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                      </td>
                      <td className="border border-black px-1 py-1.5 bg-[#FFFF00]/65" />
                    </React.Fragment>
                  );
                })}
                <td className="border border-black px-1 py-1.5 bg-[#D9E1F2]/75" />
                <td className="border border-black px-1 py-1.5" />
                <td className="border border-black px-1 py-1.5 text-[10px] text-zinc-500 font-sans">
                  <span className="no-print underline decoration-dotted underline-offset-2">
                    Sửa / Xóa đầu kỳ
                  </span>
                </td>
              </tr>

              {/* ROWS 7..37: Days 1..31 */}
              {Array.from({ length: 31 }, (_, idx) => idx + 1).map((dayNum) => {
                const isValidDay = dayNum <= ledger.daysInMonth;
                const d = dayMap.get(dayNum);

                return (
                  <tr
                    key={dayNum}
                    onClick={() => isValidDay && onEditDay?.(dayNum)}
                    className={`transition ${
                      isValidDay
                        ? 'hover:bg-zinc-100/75 cursor-pointer'
                        : 'bg-zinc-100/40 text-zinc-300 cursor-default'
                    }`}
                  >
                    <td className="border border-black px-1 py-1.5 font-semibold sticky left-0 z-10 bg-white">
                      {dayNum}
                    </td>

                    {WELL_NUMBERS.map((w) => {
                      const k = String(w);
                      const meterVal = d?.meters?.[k];
                      const consVal = d?.consumptions?.[k];
                      const meta = d?.field_meta?.[k];
                      const resetObj = d?.resets?.[k];
                      const hasPhoto = Boolean(meta?.photoId);

                      return (
                        <React.Fragment key={w}>
                          <td
                            onMouseEnter={(e) =>
                              showCellTooltip(
                                e,
                                `Ngày ${dayNum} · ${wellCode(w)}`,
                                meterVal != null ? `${formatWellNum(meterVal)} m³` : '',
                                meta,
                                resetObj?.enabled ? `Thay đồng hồ mới (${resetObj.reason || ''})` : ''
                              )
                            }
                            onMouseLeave={() => setTooltip(null)}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (hasPhoto) {
                                onOpenPhotoGallery?.(
                                  collectDayPhotos(d),
                                  `${d.log_date}_meter_${k}`
                                );
                              } else if (isValidDay) {
                                onQuickEntryWell?.('day', dayNum, w);
                              }
                            }}
                            className="border border-black px-1 py-1.5 relative font-mono text-[10.5px]"
                          >
                            {meterVal !== null && meterVal !== undefined ? formatWellNum(meterVal) : ''}
                            {hasPhoto && (
                              <span
                                title="Nhấn xem ảnh đồng hồ"
                                className="no-print absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500"
                              />
                            )}
                            {resetObj?.enabled && (
                              <span
                                title="Đã thay đồng hồ mới"
                                className="no-print absolute bottom-0.5 left-0.5 text-sky-600"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </td>
                          <td className="border border-black px-1 py-1.5 bg-[#FFFF00]/65 font-mono text-[10.5px] font-semibold">
                            {consVal !== null && consVal !== undefined ? formatWellNum(consVal) : ''}
                          </td>
                        </React.Fragment>
                      );
                    })}

                    <td className="border border-black px-1 py-1.5 bg-[#D9E1F2]/85 font-mono text-[10.5px] font-bold">
                      {d?.totalConsumption !== null && d?.totalConsumption !== undefined
                        ? formatWellNum(d.totalConsumption)
                        : ''}
                    </td>
                    <td className="border border-black px-1 py-1.5 font-mono text-[10.5px] font-semibold">
                      {d?.cumulative !== null && d?.cumulative !== undefined
                        ? formatWellNum(d.cumulative)
                        : ''}
                    </td>
                    <td
                      onMouseEnter={(e) => {
                        const ops = formatUniqueOperators(d?.operator_name);
                        if (ops.length > 0) {
                          showCellTooltip(
                            e,
                            `Ngày ${dayNum} · Nhân viên thực hiện`,
                            ops.join('\n'),
                            null,
                            displayedOperatorByDay.has(dayNum)
                              ? ''
                              : 'Cùng nhân viên với ngày trước (ẩn lặp)'
                          );
                        }
                      }}
                      onMouseLeave={() => setTooltip(null)}
                      className="border border-black px-1.5 py-1.5 text-[10.5px] text-left leading-tight"
                    >
                      {displayedOperatorByDay.has(dayNum)
                        ? displayedOperatorByDay.get(dayNum).map((name, i) => (
                            <div key={i} className="truncate">
                              {name}
                            </div>
                          ))
                        : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* TABLE 2: Monthly Day-01 Water Levels (Rows 39-41) */}
          <div className="mt-6">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="text-[12px] font-semibold leading-snug">
                <div>Bảng theo dõi mức nước giếng khoan (m), đo vào ngày 01 hàng tháng</div>
                <div className="font-normal">
                  ຕາຕະລາງຕິດຕາມອ່າງນ້ຳບາດານ (m), ແທກໃນວັນທີ 1 ທຸກໆເດືອນ
                </div>
              </div>
              <button
                type="button"
                onClick={onEditWaterLevels}
                className="no-print font-sans px-3 py-1.5 rounded-xl bg-white hover:bg-zinc-50 border border-zinc-200 hover:border-zinc-300 text-zinc-800 text-xs font-medium cursor-pointer transition"
              >
                Cập nhật mức nước ngày 01
              </button>
            </div>

            <table className="w-[82%] border-collapse border border-black text-[11px] text-center table-fixed">
              <thead>
                <tr className="bg-zinc-50/70">
                  {WELL_NUMBERS.map((w) => (
                    <th key={w} className="border border-black px-1 py-1.5 font-bold">
                      <div>Giếng số {w}</div>
                      <div className="font-normal text-[10px]">ອ່າງນ້ຳບາດານ{w}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr onClick={onEditWaterLevels} className="hover:bg-sky-50/60 cursor-pointer transition">
                  {WELL_NUMBERS.map((w) => {
                    const k = String(w);
                    const lvl = ledger.waterLevels?.[k];
                    const meta = ledger.monthMeta?.water_level_meta?.[k];
                    const hasPhoto = Boolean(meta?.photoId);

                    return (
                      <td
                        key={w}
                        onMouseEnter={(e) =>
                          showCellTooltip(
                            e,
                            `Mức nước 01/${monthStr} · ${wellCode(w)}`,
                            lvl != null ? `${formatWellNum(lvl)} m` : '—',
                            meta
                          )
                        }
                        onMouseLeave={() => setTooltip(null)}
                        onClick={(e) => {
                          if (hasPhoto) {
                            e.stopPropagation();
                            onOpenPhotoGallery?.(collectWaterLevelPhotos(ledger), `level_${k}`);
                          }
                        }}
                        className="border border-black px-1 py-3 relative font-mono text-[12px] font-semibold"
                      >
                        {lvl !== null && lvl !== undefined ? `${formatWellNum(lvl)} m` : ''}
                        {hasPhoto && (
                          <span className="no-print absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Signature & Notes (Rows 43-47) */}
          <div className="mt-6 flex items-start justify-between px-2">
            <div className="text-[11px] italic text-zinc-700 pt-10">
              Ghi chú: GK01/02/03/04/05/06/07/08/09……là giếng khoan số 01/02/03/04/05/06/07/08/09…
            </div>
            <div className="text-center pr-24">
              <div className="text-[12px] font-bold">Trưởng ban kỹ thuật</div>
              <div className="text-[11px] italic">(Ký ghi họ và tên)</div>
              <div className="h-14" />
            </div>
          </div>
        </div>
      </div>

      {/* Screen Legend */}
      <div className="no-print mt-3 pt-2.5 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
        <div className="flex items-center gap-4 flex-wrap">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Có ảnh đối chiếu (nhấn thẳng vào ô để xem ảnh)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#FFFF00]/75 border border-zinc-300" />
            Tự tính tiêu thụ (m³)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#D9E1F2] border border-zinc-300" />
            Tổng tiêu thụ ngày (m³)
          </span>
        </div>
        <span>Nhấn vào bất kỳ hàng ngày nào để nhập / xem chi tiết</span>
      </div>

      {/* Hover Tooltip Portal */}
      {tooltip &&
        createPortal(
          <div
            style={{
              left: `${tooltip.x}px`,
              top: `${tooltip.y}px`,
              transform: 'translate(-50%, -100%)',
            }}
            className="no-print fixed z-[60] pointer-events-none px-3 py-2 rounded-xl bg-zinc-950/95 text-white text-[11px] shadow-xl border border-white/10 max-w-[230px]"
          >
            <div className="font-semibold text-zinc-200">{tooltip.title}</div>
            {tooltip.value && (
              <div className="font-mono font-bold text-emerald-400 whitespace-pre-line">{tooltip.value}</div>
            )}
            {tooltip.by && (
              <div className="text-zinc-300 mt-0.5">
                {tooltip.by} {tooltip.at ? `· ${tooltip.at}` : ''}
              </div>
            )}
            {tooltip.extra && <div className="text-sky-300 mt-0.5">{tooltip.extra}</div>}
            {tooltip.hasPhoto && (
              <div className="mt-1 inline-flex items-center gap-1 text-emerald-300 text-[10px]">
                <Camera className="w-3 h-3" /> Nhấn vào ô để xem ảnh
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
