import React from 'react';
import { createPortal } from 'react-dom';
import { X, Smartphone, Share, PlusSquare, WifiOff } from 'lucide-react';
import { trPair } from '../i18n';

export default function PwaInstallModal({ open, lang, deferredPrompt, onInstallClick, onClose }) {
  if (!open) return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] bg-zinc-950/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl overflow-hidden animate-pin-in"
      >
        <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-zinc-900" />
            <h2 className="font-semibold text-base text-zinc-950">
              {trPair(lang, 'Cài App lên điện thoại', 'ຕິດຕັ້ງແອັບລົງມືຖື')}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-sm text-zinc-700">
          <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200/80 text-xs text-zinc-600 flex items-start gap-2.5">
            <WifiOff className="w-4 h-4 text-zinc-900 shrink-0 mt-0.5" />
            <span>
              {trPair(
                lang,
                'Cài ra màn hình chính để chạy toàn màn hình như ứng dụng gốc và ghi nhận dữ liệu ngay cả khi khu vực mất sóng Wi-Fi / 4G.',
                'ຕິດຕັ້ງໃສ່ໜ້າຈໍຫຼັກເພື່ອບັນທຶກຂໍ້ມູນໄດ້ແມ່ນແຕ່ຕອນບໍ່ມີສັນຍານອິນເຕີເນັດ.'
              )}
            </span>
          </div>

          {deferredPrompt && (
            <button
              type="button"
              onClick={onInstallClick}
              className="pin-btn-primary w-full py-2.5 rounded-xl font-medium text-sm cursor-pointer"
            >
              {trPair(lang, 'Cài đặt ứng dụng ngay', 'ຕິດຕັ້ງແອັບດຽວນີ້')}
            </button>
          )}

          <div className="space-y-2.5 text-xs">
            <div className="p-3.5 rounded-2xl bg-zinc-50/70 border border-zinc-200/70">
              <div className="font-semibold text-zinc-900 mb-1 flex items-center gap-1.5">
                <Share className="w-3.5 h-3.5 text-sky-600" />
                iPhone / iPad (Safari):
              </div>
              <p className="text-zinc-500 leading-relaxed">
                {trPair(
                  lang,
                  '1. Nhấn nút Chia sẻ (biểu tượng mũi tên lên ở thanh dưới Safari) → 2. Chọn "Thêm vào MH chính" (Add to Home Screen).',
                  '1. ກົດປຸ່ມ ແບ່ງປັນ (Share) ໃນ Safari → 2. ເລືອກ "ເພີ່ມໃສ່ໜ້າຈໍຫຼັກ".'
                )}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-zinc-50/70 border border-zinc-200/70">
              <div className="font-semibold text-zinc-900 mb-1 flex items-center gap-1.5">
                <PlusSquare className="w-3.5 h-3.5 text-emerald-600" />
                Android (Chrome):
              </div>
              <p className="text-zinc-500 leading-relaxed">
                {trPair(
                  lang,
                  '1. Nhấn dấu 3 chấm (⋮) góc trên phải Chrome → 2. Chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính".',
                  '1. ກົດປຸ່ມ (⋮) ໃນ Chrome → 2. ເລືອກ "ຕິດຕັ້ງແອັບ" (Install App).'
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
