import React, { useState, useMemo } from "react";
import { ArrowUpRight, Pin, Camera, CheckCircle2 } from "lucide-react";
import { tr, trPair } from "../i18n";
import QuickEntrySheet from "./QuickEntrySheet";
import PhotoProofModal from "./PhotoProofModal";
import {
  analyzeBatch,
  getPhaseTemps,
  formatShortDate,
  tempColorClass,
  getFieldAuthor,
  shortAuthorName,
  formatMetaTime,
} from "../utils/compostWorkflow";
import { collectBatchTempPhotos } from "../utils/tempPhoto";

export default function MobileCardsView({
  batches,
  lang,
  user = null,
  onEditBatch,
  onQuickSaveBatch,
}) {
  const [sheetState, setSheetState] = useState({
    open: false,
    batch: null,
    action: null,
    latestTemp: null,
  });
  const [photoViewer, setPhotoViewer] = useState({
    open: false,
    batch: null,
    photos: [],
    initialKey: null,
  });

  const orderedWithStt = useMemo(() => {
    const indexed = batches.map((b, idx) => ({ batch: b, stt: idx + 1 }));
    return indexed.sort(
      (a, b) =>
        Number(b.batch.is_pinned || 0) - Number(a.batch.is_pinned || 0) ||
        a.stt - b.stt,
    );
  }, [batches]);

  function openQuickSheet(batch, action, latestTemp) {
    setSheetState({ open: true, batch, action, latestTemp });
  }

  async function togglePin(e, batch) {
    e.stopPropagation();
    await onQuickSaveBatch({
      ...batch,
      is_pinned: batch.is_pinned ? 0 : 1,
    });
  }

  function renderLedgerTemps(batch, phaseIdx, temps, minSlots) {
    const totalSlots = Math.max(minSlots, temps.length);
    const buildTitle = (idx) => {
      const val = temps[idx];
      if (val === null || val === undefined) return "";
      const meta = getFieldAuthor(batch, `t${phaseIdx}_d${idx + 1}`);
      if (!meta) return `N${idx + 1}: ${val}°C`;
      const name = shortAuthorName(meta.by || meta.username, lang);
      const t = formatMetaTime(meta.at);
      return `N${idx + 1}: ${val}°C · ${name}${t ? ` (${t})` : ""}`;
    };

    if (totalSlots <= 6) {
      return (
        <div className="flex-1 grid grid-cols-6 text-right font-mono text-[12px]">
          {Array.from({ length: totalSlots }, (_, idx) => (
            <span
              key={idx}
              title={buildTitle(idx)}
              className={tempColorClass(temps[idx])}
            >
              {temps[idx] ?? "–"}
            </span>
          ))}
          {totalSlots === 5 && <span />}
        </div>
      );
    }
    return (
      <div className="flex-1 flex flex-wrap justify-end gap-x-2.5 gap-y-0.5 font-mono text-[12px]">
        {Array.from({ length: totalSlots }, (_, idx) => (
          <span
            key={idx}
            title={buildTitle(idx)}
            className={tempColorClass(temps[idx])}
          >
            {temps[idx] ?? "–"}
          </span>
        ))}
      </div>
    );
  }

  if (batches.length === 0) {
    return (
      <div className="pin-card rounded-2xl p-10 text-center text-sm text-zinc-500">
        {trPair(lang, "Chưa có mẻ ủ phân nào.", "ຍັງບໍ່ມີຂໍ້ມູນກອງຝຸ່ນ.")}
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 animate-pin-up">
        {orderedWithStt.map(({ batch, stt }) => {
          const info = analyzeBatch(batch);
          const isDone = batch.status === "completed" || !info.nextField;
          const t0 = getPhaseTemps(batch, 0);
          const t1 = getPhaseTemps(batch, 1);
          const t2 = getPhaseTemps(batch, 2);

          return (
            <div
              key={batch.id}
              className={`pin-card pin-card-hover rounded-[20px] p-4 sm:p-5 flex flex-col justify-between gap-3.5 ${
                batch.is_pinned ? "ring-1 ring-zinc-900/15" : ""
              }`}
            >
              <div className="space-y-3">
                {/* Clean 2-Line Typographic Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="text-xs font-mono text-zinc-400">
                        #{stt}
                      </span>
                      <h3 className="text-[15px] font-semibold text-zinc-950 tracking-tight truncate">
                        {batch.batch_code ||
                          `${trPair(lang, "Mẻ", "ກອງທີ")} ${stt}`}
                      </h3>
                      {batch.location && (
                        <span className="text-xs text-zinc-500 truncate">
                          · {batch.location.split("/")[0].trim()}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex items-center gap-2 text-xs">
                      <span className="text-zinc-400 font-mono">
                        {formatShortDate(batch.start_date)}
                      </span>
                      <span className="text-zinc-300">·</span>
                      <span
                        className={`font-medium ${isDone ? "text-emerald-700" : "text-amber-700"}`}
                      >
                        {trPair(lang, info.phaseVi, info.phaseLo)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => togglePin(e, batch)}
                    title={trPair(lang, "Ghim lên đầu", "ປັກໝຸດ")}
                    className={`p-2 -mr-1.5 -mt-1 rounded-xl transition cursor-pointer shrink-0 ${
                      batch.is_pinned
                        ? "text-zinc-950 bg-zinc-100"
                        : "text-zinc-300 hover:text-zinc-600 active:bg-zinc-100"
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                </div>

                {/* Dynamic 3-Row Temperature Ledger */}
                <div className="divide-y divide-zinc-100 border-y border-zinc-100 text-xs">
                  <button
                    type="button"
                    onClick={() => onEditBatch(batch, 0)}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left active:bg-zinc-50 -mx-1 px-1 rounded-md transition cursor-pointer"
                  >
                    <div className="w-[88px] sm:w-28 shrink-0 leading-tight">
                      <div className="text-[11.5px] text-zinc-600 font-medium truncate">
                        {trPair(lang, "Ủ đầu", "ໝັກທຳອິດ")}
                      </div>
                    </div>
                    {renderLedgerTemps(batch, 0, t0, 6)}
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditBatch(batch, 1)}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left active:bg-zinc-50 -mx-1 px-1 rounded-md transition cursor-pointer"
                  >
                    <div className="w-[88px] sm:w-28 shrink-0 leading-tight">
                      <div className="text-[11.5px] text-zinc-600 font-medium truncate">
                        {trPair(lang, "Đảo 1", "ຄົນ 1")}
                      </div>
                      {batch.turn1_date && (
                        <div className="text-[10.5px] text-zinc-400 font-mono mt-0.5">
                          {formatShortDate(batch.turn1_date).slice(0, 5)}
                        </div>
                      )}
                    </div>
                    {renderLedgerTemps(batch, 1, t1, 6)}
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditBatch(batch, 2)}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left active:bg-zinc-50 -mx-1 px-1 rounded-md transition cursor-pointer"
                  >
                    <div className="w-[88px] sm:w-28 shrink-0 leading-tight">
                      <div className="text-[11.5px] text-zinc-600 font-medium truncate">
                        {trPair(lang, "Đảo 2", "ຄົນ 2")}
                      </div>
                      {batch.turn2_date && (
                        <div className="text-[10.5px] text-zinc-400 font-mono mt-0.5">
                          {formatShortDate(batch.turn2_date).slice(0, 5)}
                        </div>
                      )}
                    </div>
                    {renderLedgerTemps(batch, 2, t2, 5)}
                  </button>
                </div>

                {/* Minimal Metadata Line */}
                {(batch.white_mold ||
                  batch.turn3_date ||
                  batch.estimated_output) && (() => {
                  const moldMeta = getFieldAuthor(batch, "white_mold");
                  const hasMoldPhoto = Boolean(moldMeta?.photoId || moldMeta?.localPhoto);
                  return (
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 flex-wrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span>
                          {trPair(lang, "Mốc trắng", "ເຫັດຂາວ")}:{" "}
                          <span className="text-zinc-800 font-medium">
                            {batch.white_mold === "yes"
                              ? "ມີ / Có"
                              : batch.white_mold === "no"
                                ? trPair(lang, "Không", "ບໍ່ມີ")
                                : "–"}
                          </span>
                        </span>
                        {hasMoldPhoto && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const photos = collectBatchTempPhotos(batch);
                              if (photos.length > 0) {
                                setPhotoViewer({
                                  open: true,
                                  batch,
                                  photos,
                                  initialKey: "white_mold",
                                });
                              }
                            }}
                            title={trPair(lang, "Xem ảnh mốc trắng", "ເບິ່ງຮູບເຫັດຂາວ")}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10.5px] font-medium cursor-pointer"
                          >
                            <Camera className="w-3 h-3" />
                            <span>{trPair(lang, "Ảnh", "ຮູບ")}</span>
                          </button>
                        )}
                      </span>

                      {(batch.estimated_output || batch.turn3_date) && (
                        <span className="text-zinc-800 font-medium font-mono text-[11px]">
                          {batch.estimated_output || ""}
                          {batch.estimated_output && batch.turn3_date ? " · " : ""}
                          {batch.turn3_date
                            ? `${trPair(lang, "Xong", "ສຳເລັດ")} ${formatShortDate(batch.turn3_date).slice(0, 5)}`
                            : ""}
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Thumb-Sized Bottom Action Row (wraps cleanly on narrow bilingual screens) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  {info.nextField ? (
                    <button
                      type="button"
                      onClick={() =>
                        openQuickSheet(batch, info.nextField, info.latestTemp)
                      }
                      className="pin-btn-primary h-10 sm:h-9 px-3.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {trPair(
                        lang,
                        info.nextField.shortVi,
                        info.nextField.shortLo,
                      )}
                    </button>
                  ) : (
                    <span className="text-xs text-zinc-400">
                      {trPair(lang, "Hoàn tất quy trình", "ສຳເລັດແລ້ວ")}
                    </span>
                  )}

                  {info.altTurnAction && (
                    <button
                      type="button"
                      onClick={() =>
                        openQuickSheet(
                          batch,
                          info.altTurnAction,
                          info.latestTemp,
                        )
                      }
                      className={`h-10 sm:h-9 px-3 rounded-xl text-xs font-medium border transition cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                        info.altTurnAction.type === "complete_batch"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:border-emerald-400 active:bg-emerald-100"
                          : "bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400 active:bg-zinc-50"
                      }`}
                    >
                      {info.altTurnAction.type === "complete_batch" && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                      <span>
                        {trPair(
                          lang,
                          info.altTurnAction.shortVi,
                          info.altTurnAction.shortLo,
                        )}
                      </span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onEditBatch(batch)}
                  className="h-9 px-2 -mr-1 ml-auto inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-950 active:text-zinc-950 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>{tr(lang, "editFull")}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* 1-Thumb Pin UI Bottom Sheet */}
      <QuickEntrySheet
        open={sheetState.open}
        batch={sheetState.batch}
        action={sheetState.action}
        latestTemp={sheetState.latestTemp}
        lang={lang}
        user={user}
        requirePhoto={true}
        onClose={() => setSheetState((s) => ({ ...s, open: false }))}
        onSaveBatch={onQuickSaveBatch}
      />

      <PhotoProofModal
        open={photoViewer.open}
        batch={photoViewer.batch}
        photos={photoViewer.photos}
        initialKey={photoViewer.initialKey}
        lang={lang}
        onClose={() => setPhotoViewer((s) => ({ ...s, open: false }))}
        onOpenBatchDetail={onEditBatch}
      />
    </>
  );
}
