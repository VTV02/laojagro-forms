import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { User, Camera } from 'lucide-react';
import PhotoProofModal from './PhotoProofModal';
import {
  formatShortDate,
  getPhaseTemps,
  tempColorClass,
  getFieldAuthor,
  shortAuthorName,
  formatMetaTime,
} from '../utils/compostWorkflow';
import { collectBatchTempPhotos } from '../utils/tempPhoto';

export default function FormSheetView({
  batches,
  year,
  formNo,
  moldFormat = 'both',
  padTo20 = true,
  onEditBatch,
}) {
  const [hoverInfo, setHoverInfo] = useState(null);
  const [photoViewer, setPhotoViewer] = useState({
    open: false,
    batch: null,
    photos: [],
    initialKey: null,
  });

  const { p0Days, p1Days, p2Days } = useMemo(() => {
    let d0 = 6;
    let d1 = 6;
    let d2 = 5;
    for (const b of batches) {
      d0 = Math.max(d0, getPhaseTemps(b, 0).length);
      d1 = Math.max(d1, getPhaseTemps(b, 1).length);
      d2 = Math.max(d2, getPhaseTemps(b, 2).length);
    }
    return { p0Days: d0, p1Days: d1, p2Days: d2 };
  }, [batches]);

  const totalRows = padTo20 ? Math.max(20, batches.length) : Math.max(1, batches.length);
  const rows = Array.from({ length: totalRows }, (_, i) => batches[i] || null);

  function renderMoldCell(val) {
    if (val !== 'yes') return '';
    if (moldFormat === 'lo') return 'ມີ';
    if (moldFormat === 'vi') return 'Có';
    return 'ມີ / Có';
  }

  function handleCellEnter(e, batch, fieldKey, label, displayValue) {
    if (!batch || displayValue === '' || displayValue === null || displayValue === undefined) return;
    const meta = getFieldAuthor(batch, fieldKey);
    if (!meta) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(130, Math.min(rect.left + rect.width / 2, window.innerWidth - 130));
    const y = rect.top > 96 ? rect.top - 8 : rect.bottom + 8;
    const placeAbove = rect.top > 96;
    setHoverInfo({
      x,
      y,
      placeAbove,
      pit: [batch.batch_code, batch.location].filter(Boolean).join(' · ') || 'Mẻ ủ',
      label,
      value: displayValue,
      by: shortAuthorName(meta.by || meta.username, 'both'),
      username: meta.username,
      at: formatMetaTime(meta.at),
      origBy: meta.origBy ? shortAuthorName(meta.origBy, 'both') : null,
      hasPhoto: Boolean(meta.photoId || meta.localPhoto),
    });
  }

  function handleTempCellClick(e, batch, fieldKey, phaseIdx) {
    if (!batch) return;
    e.stopPropagation();
    const meta = getFieldAuthor(batch, fieldKey);
    if (meta?.photoId || meta?.localPhoto) {
      setHoverInfo(null);
      const photos = collectBatchTempPhotos(batch);
      if (photos.length > 0) {
        setPhotoViewer({ open: true, batch, photos, initialKey: fieldKey });
        return;
      }
    }
    onEditBatch(batch, phaseIdx);
  }

  function handleCellLeave() {
    setHoverInfo(null);
  }

  return (
    <div className="print-only-sheet pin-card rounded-[22px] p-4 sm:p-7 overflow-x-auto animate-pin-up">
      <div className="min-w-[1280px] font-form-serif text-black">
        <div className="flex items-start justify-between mb-1">
          <div className="pl-8 pt-1">
            <img
              src="/assets/laojagro-logo.jpg"
              alt="Lao-Jagro"
              className="h-14 w-auto object-contain"
            />
          </div>

          <div className="border border-black px-3 py-1.5 text-[13px] leading-snug min-w-[230px] bg-white">
            <div>Effective date: 14/02/2024</div>
            <div>Form: G-LJ-TC-08-F1</div>
            <div>
              No.: {formNo ? <span className="font-semibold">{formNo}</span> : '...................................'}
            </div>
          </div>
        </div>

        <div className="text-center space-y-0.5 mb-3">
          <div className="text-[15px] font-bold tracking-wide">
            LAO-JAGRO DEVELOPMENT XIENGKHOUANG CO. LTD
          </div>
          <div className="text-[16px] font-bold">
            ບັນທຶກການໝັກຝຸ່ນ /NHẬT KÝ Ủ PHÂN
          </div>
          <div className="text-[14px]">
            (NĂM/ປີ: {year === 'all' ? new Date().getFullYear() : year})
          </div>
        </div>

        <table className="w-full border-collapse border border-black text-[12px] text-center">
          <thead>
            <tr className="font-bold bg-zinc-50/70">
              <th rowSpan={2} className="border border-black px-1.5 py-2 w-10">
                <div>ລດ.</div>
                <div>Stt</div>
              </th>
              <th rowSpan={2} className="border border-black px-1.5 py-2 w-24">
                <div>ວັນທີໝັກຝຸ່ນ</div>
                <div>Ngày ủ phân</div>
              </th>
              <th colSpan={p0Days} className="border border-black px-2 py-1.5">
                ອຸນຫະພູມອ່າງຝຸ່ນ/Nhiệt độ đống ủ (oC)
              </th>
              <th rowSpan={2} className="border border-black px-1.5 py-2 w-24">
                ມື້ຄົນເທື່ອທີ່1/Ngày đảo phân lần 1 (dd/mm/yy)
              </th>
              <th colSpan={p1Days} className="border border-black px-2 py-1.5">
                <div>ອຸນຫະພູມຝຸ່ນຫຼັງຈາກຄົນເທື່ອທີ່ 1 (oC)</div>
                <div>Nhiệt độ đống ủ sau khi đảo lần 1 (oC)</div>
              </th>
              <th rowSpan={2} className="border border-black px-1.5 py-2 w-28">
                <div>ກວດກາເປັນເຫັດຂາວ ຫຼື ບໍ່ (ກ່ອນຄົນເທື່ອທີ່ 2)</div>
                <div className="mt-0.5">Kiểm tra có mốc trắng hay không (Trước khi đảo lần 2)</div>
              </th>
              <th rowSpan={2} className="border border-black px-1.5 py-2 w-24">
                ມື້ຄົນເທື່ອທີ່ 2/Ngày đảo phân lần 2 (dd/mm/yy)
              </th>
              <th colSpan={p2Days} className="border border-black px-2 py-1.5">
                <div>ອຸນຫະພູມຝຸ່ນຫຼັງຈາກຄົນເທື່ອທີ່ 2 (oC)</div>
                <div>Nhiệt độ đống ủ sau khi đảo lần 2 (oC)</div>
              </th>
              <th rowSpan={2} className="border border-black px-1.5 py-2 w-24">
                <div>ວັນທີສຳເລັດ/</div>
                <div>Ngày hoàn thành (dd/mm/yy)</div>
              </th>
              <th rowSpan={2} className="border border-black px-2 py-2 w-36">
                <div>ປະລິມານຝຸ່ນສົດ</div>
                <div>Khối lượng phân tươi (tấn)</div>
              </th>
              <th rowSpan={2} className="border border-black px-2 py-2 w-40">
                <div>ຫມາຍເຫດ</div>
                <div>Ghi chú</div>
              </th>
            </tr>
            <tr className="font-bold bg-zinc-50/70">
              {Array.from({ length: p0Days }, (_, i) => i + 1).map((d) => (
                <th key={`h0-${d}`} className="border border-black px-1 py-1.5 w-12">
                  ມື້/Ngày {d}
                </th>
              ))}
              {Array.from({ length: p1Days }, (_, i) => i + 1).map((d) => (
                <th key={`h1-${d}`} className="border border-black px-1 py-1.5 w-12">
                  ມື້/Ngày {d}
                </th>
              ))}
              {Array.from({ length: p2Days }, (_, i) => i + 1).map((d) => (
                <th key={`h2-${d}`} className="border border-black px-1 py-1.5 w-12">
                  Ngày/ມື້ {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((b, idx) => {
              const t0 = b ? getPhaseTemps(b, 0) : [];
              const t1 = b ? getPhaseTemps(b, 1) : [];
              const t2 = b ? getPhaseTemps(b, 2) : [];

              return (
                <tr
                  key={b ? b.id : `empty-${idx}`}
                  onClick={() => b && onEditBatch(b)}
                  title={b ? `${b.batch_code || ''} ${b.location || ''}`.trim() : ''}
                  className={`h-9 transition ${
                    b ? 'hover:bg-zinc-100/90 cursor-pointer' : 'text-zinc-400'
                  }`}
                >
                  <td className="border border-black font-bold text-black">{idx + 1}</td>
                  <td
                    onMouseEnter={(e) => handleCellEnter(e, b, 'start_date', 'Ngày bắt đầu', formatShortDate(b?.start_date))}
                    onMouseLeave={handleCellLeave}
                    className="border border-black px-1 whitespace-nowrap"
                  >
                    {b ? formatShortDate(b.start_date) : ''}
                  </td>
                  {Array.from({ length: p0Days }, (_, i) => {
                    const key = `t0_d${i + 1}`;
                    const hasPhoto = b && Boolean(getFieldAuthor(b, key)?.photoId || getFieldAuthor(b, key)?.localPhoto);
                    return (
                      <td
                        key={`c0-${i}`}
                        onMouseEnter={(e) =>
                          handleCellEnter(
                            e,
                            b,
                            key,
                            `Ủ đầu · Ngày ${i + 1}`,
                            t0[i] !== null && t0[i] !== undefined ? `${t0[i]}°C` : ''
                          )
                        }
                        onMouseLeave={handleCellLeave}
                        onClick={(e) => handleTempCellClick(e, b, key, 0)}
                        className={`relative border border-black px-1 ${b ? tempColorClass(t0[i]) : ''}`}
                      >
                        {b && t0[i] !== null && t0[i] !== undefined ? t0[i] : ''}
                        {hasPhoto && (
                          <span className="no-print absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                      </td>
                    );
                  })}
                  <td
                    onMouseEnter={(e) => handleCellEnter(e, b, 'turn1_date', 'Ngày đảo lần 1', formatShortDate(b?.turn1_date))}
                    onMouseLeave={handleCellLeave}
                    onClick={(e) => {
                      if (b) {
                        e.stopPropagation();
                        onEditBatch(b, 1);
                      }
                    }}
                    className="border border-black px-1 whitespace-nowrap"
                  >
                    {b ? formatShortDate(b.turn1_date) : ''}
                  </td>
                  {Array.from({ length: p1Days }, (_, i) => {
                    const key = `t1_d${i + 1}`;
                    const hasPhoto = b && Boolean(getFieldAuthor(b, key)?.photoId || getFieldAuthor(b, key)?.localPhoto);
                    return (
                      <td
                        key={`c1-${i}`}
                        onMouseEnter={(e) =>
                          handleCellEnter(
                            e,
                            b,
                            key,
                            `Sau đảo 1 · Ngày ${i + 1}`,
                            t1[i] !== null && t1[i] !== undefined ? `${t1[i]}°C` : ''
                          )
                        }
                        onMouseLeave={handleCellLeave}
                        onClick={(e) => handleTempCellClick(e, b, key, 1)}
                        className={`relative border border-black px-1 ${b ? tempColorClass(t1[i]) : ''}`}
                      >
                        {b && t1[i] !== null && t1[i] !== undefined ? t1[i] : ''}
                        {hasPhoto && (
                          <span className="no-print absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                      </td>
                    );
                  })}
                  {(() => {
                    const hasMoldPhoto =
                      b &&
                      Boolean(
                        getFieldAuthor(b, 'white_mold')?.photoId ||
                          getFieldAuthor(b, 'white_mold')?.localPhoto
                      );
                    return (
                      <td
                        onMouseEnter={(e) =>
                          handleCellEnter(
                            e,
                            b,
                            'white_mold',
                            'Kiểm tra mốc trắng',
                            b?.white_mold === 'yes'
                              ? 'Có mốc trắng'
                              : b?.white_mold === 'no'
                              ? 'Không có'
                              : ''
                          )
                        }
                        onMouseLeave={handleCellLeave}
                        onClick={(e) => handleTempCellClick(e, b, 'white_mold', 2)}
                        className="relative border border-black px-1 font-semibold text-emerald-900"
                      >
                        {b ? renderMoldCell(b.white_mold) : ''}
                        {hasMoldPhoto && (
                          <span className="no-print absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                      </td>
                    );
                  })()}
                  <td
                    onMouseEnter={(e) => handleCellEnter(e, b, 'turn2_date', 'Ngày đảo lần 2', formatShortDate(b?.turn2_date))}
                    onMouseLeave={handleCellLeave}
                    onClick={(e) => {
                      if (b) {
                        e.stopPropagation();
                        onEditBatch(b, 2);
                      }
                    }}
                    className="border border-black px-1 whitespace-nowrap"
                  >
                    {b ? formatShortDate(b.turn2_date) : ''}
                  </td>
                  {Array.from({ length: p2Days }, (_, i) => {
                    const key = `t2_d${i + 1}`;
                    const hasPhoto = b && Boolean(getFieldAuthor(b, key)?.photoId || getFieldAuthor(b, key)?.localPhoto);
                    return (
                      <td
                        key={`c2-${i}`}
                        onMouseEnter={(e) =>
                          handleCellEnter(
                            e,
                            b,
                            key,
                            `Sau đảo 2 · Ngày ${i + 1}`,
                            t2[i] !== null && t2[i] !== undefined ? `${t2[i]}°C` : ''
                          )
                        }
                        onMouseLeave={handleCellLeave}
                        onClick={(e) => handleTempCellClick(e, b, key, 2)}
                        className={`relative border border-black px-1 ${b ? tempColorClass(t2[i]) : ''}`}
                      >
                        {b && t2[i] !== null && t2[i] !== undefined ? t2[i] : ''}
                        {hasPhoto && (
                          <span className="no-print absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                      </td>
                    );
                  })}
                  <td
                    onMouseEnter={(e) => handleCellEnter(e, b, 'turn3_date', 'Ngày hoàn thành', formatShortDate(b?.turn3_date))}
                    onMouseLeave={handleCellLeave}
                    onClick={(e) => {
                      if (b) {
                        e.stopPropagation();
                        onEditBatch(b, 3);
                      }
                    }}
                    className="border border-black px-1 whitespace-nowrap"
                  >
                    {b ? formatShortDate(b.turn3_date) : ''}
                  </td>
                  <td
                    onMouseEnter={(e) => handleCellEnter(e, b, 'estimated_output', 'Khối lượng phân tươi', b?.estimated_output)}
                    onMouseLeave={handleCellLeave}
                    onClick={(e) => {
                      if (b) {
                        e.stopPropagation();
                        onEditBatch(b, 0);
                      }
                    }}
                    className="border border-black px-1.5 font-medium"
                  >
                    {b ? b.estimated_output : ''}
                  </td>
                  <td
                    onClick={(e) => {
                      if (b) {
                        e.stopPropagation();
                        onEditBatch(b, 3);
                      }
                    }}
                    className="border border-black px-2 text-left"
                  >
                    {b ? b.notes : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-3 text-[12.5px] leading-relaxed whitespace-pre-line">
          {`ຫມາຍເຫດ: ກ່ອນການຄົນເທື່ອທີ່ 2 ແມ່ນກວດກາປະກົດມີເຫັດຂາວ ຫຼື ບໍ່ ແລະ ບັນທືກຜົນ
ຖ້າມີເຫັດຂາວແມ່ນຂຽນ: ມີ
ຖ້າບໍ່ມີເຫັດຂາວແມ່ນຂຽນ: ຈົ່ງວ່າງເປົ່າ
Chú thích : Trước khi đảo lần 02 thì kiểm tra xem có xuất hiện mốc trắng hay không và ghi nhận kết quả. 
Nếu có mốc trắng thì ghi: Có
Nếu không có mốc trắng thì ghi: Để trống`}
        </div>
      </div>

      {hoverInfo &&
        createPortal(
          <div
            style={{
              left: hoverInfo.x,
              top: hoverInfo.y,
              transform: hoverInfo.placeAbove ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
            }}
            className="no-print pointer-events-none fixed z-[95] bg-zinc-950 text-white rounded-xl px-3 py-2 shadow-xl border border-white/10 text-[11px] leading-snug max-w-[260px]"
          >
            <div className="text-zinc-400 text-[10px] font-medium truncate">
              {hoverInfo.pit} · {hoverInfo.label}
            </div>
            <div className="mt-1 flex items-center gap-1.5 font-medium text-white">
              <User className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="truncate">{hoverInfo.by}</span>
              {hoverInfo.username && (
                <span className="text-zinc-400 font-mono text-[10px]">@{hoverInfo.username}</span>
              )}
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-3 text-[10px] text-zinc-300">
              <span className="font-mono font-semibold text-emerald-300">{hoverInfo.value}</span>
              {hoverInfo.at && <span className="font-mono text-zinc-400">{hoverInfo.at}</span>}
            </div>
            {hoverInfo.hasPhoto && (
              <div className="mt-1 pt-1 border-t border-white/10 flex items-center gap-1 text-[10px] text-emerald-300 font-medium">
                <Camera className="w-3 h-3 shrink-0" />
                <span>Có ảnh minh chứng — bấm ô để xem</span>
              </div>
            )}
            {hoverInfo.origBy && (
              <div className="mt-1 pt-1 border-t border-white/10 text-[10px] text-amber-300">
                Nhập ban đầu: {hoverInfo.origBy}
              </div>
            )}
          </div>,
          document.body
        )}

      <PhotoProofModal
        open={photoViewer.open}
        batch={photoViewer.batch}
        photos={photoViewer.photos}
        initialKey={photoViewer.initialKey}
        onClose={() => setPhotoViewer((s) => ({ ...s, open: false }))}
        onOpenBatchDetail={onEditBatch}
      />
    </div>
  );
}
