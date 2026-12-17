import { getAuthSession } from '../offlineStore';
import { getPhaseTemps } from './compostWorkflow';

function formatStampNow(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function loadFileToImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err || new Error('Failed to load captured photo'));
    };
    img.src = url;
  });
}

/**
 * Compresses a captured camera image to <= 960px JPEG (~50-80 KB)
 * and burns an anti-fraud watermark strip (batch, day, temp, timestamp, worker) at the bottom.
 */
export async function compressAndWatermarkTempPhoto(
  file,
  { batchCode = '', location = '', dayLabel = '', tempVal = '', valueLabel = '', authorName = '' } = {}
) {
  if (!file) throw new Error('No image selected');

  let source = null;
  let width = 0;
  let height = 0;
  let shouldCloseBitmap = false;

  if (typeof createImageBitmap === 'function') {
    try {
      source = await createImageBitmap(file, { imageOrientation: 'from-image' });
      width = source.width;
      height = source.height;
      shouldCloseBitmap = true;
    } catch {
      source = await loadFileToImage(file);
      width = source.naturalWidth || source.width;
      height = source.naturalHeight || source.height;
    }
  } else {
    source = await loadFileToImage(file);
    width = source.naturalWidth || source.width;
    height = source.naturalHeight || source.height;
  }

  const MAX_DIM = 960;
  const scale = Math.min(1, MAX_DIM / Math.max(width || 1, height || 1));
  const outW = Math.max(320, Math.round(width * scale));
  const outH = Math.max(240, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, outW, outH);

  if (shouldCloseBitmap && typeof source.close === 'function') {
    source.close();
  }

  // Burn crisp anti-fraud bottom bar (never covers the center temperature gauge)
  const barH = Math.max(34, Math.round(outH * 0.068));
  ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
  ctx.fillRect(0, outH - barH, outW, barH);

  const fontSize = Math.max(12, Math.round(barH * 0.4));
  ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';

  const padX = Math.max(10, Math.round(outW * 0.018));
  const yMid = outH - barH / 2;

  const leftParts = [
    'Lao-Jagro',
    batchCode || '',
    location ? location.split('/')[0].trim() : '',
    dayLabel || '',
    valueLabel
      ? valueLabel
      : tempVal !== '' && tempVal !== null && tempVal !== undefined
      ? `${tempVal}°C`
      : '',
  ].filter(Boolean);

  const rightParts = [formatStampNow(), authorName || ''].filter(Boolean);
  const leftText = leftParts.join(' · ');
  const rightText = rightParts.join(' · ');

  ctx.textAlign = 'left';
  ctx.fillText(leftText, padX, yMid, outW * 0.56);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#e4e4e7';
  ctx.fillText(rightText, outW - padX, yMid, outW * 0.4);

  let dataUrl = canvas.toDataURL('image/jpeg', 0.74);
  if (dataUrl.length > 320_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.58);
  }
  return dataUrl;
}

export function getTempPhotoSrc(photoId, localDataUrl = null) {
  if (localDataUrl) return localDataUrl;
  if (!photoId) return '';
  const { token } = getAuthSession();
  const qs = token ? `?token=${encodeURIComponent(token)}` : '';
  return `/api/forms/compost-f1/photos/${encodeURIComponent(photoId)}${qs}`;
}

export function phaseShortLabel(phaseIdx, dayNum, lang = 'both') {
  if (phaseIdx === 0) return lang === 'lo' ? `ໝັກທຳອິດ · ມື້ ${dayNum}` : `Ủ đầu · N${dayNum}`;
  if (phaseIdx === 1) return lang === 'lo' ? `ຫຼັງຄົນ 1 · ມື້ ${dayNum}` : `Sau đảo 1 · N${dayNum}`;
  return lang === 'lo' ? `ຫຼັງຄົນ 2 · ມື້ ${dayNum}` : `Sau đảo 2 · N${dayNum}`;
}

export function proofPhotoShortLabel(photo, lang = 'both') {
  if (!photo) return '';
  if (photo.kind === 'white_mold' || photo.key === 'white_mold') {
    const valStr =
      photo.moldVal === 'yes'
        ? lang === 'lo'
          ? 'ມີ'
          : 'Có'
        : photo.moldVal === 'no'
        ? lang === 'lo'
          ? 'ບໍ່ມີ'
          : 'Không'
        : '';
    const base = lang === 'lo' ? 'ເຫັດຂາວ' : 'Mốc trắng';
    return valStr ? `${base} · ${valStr}` : base;
  }
  return phaseShortLabel(photo.phaseIdx, photo.dayNum, lang);
}

export function collectBatchTempPhotos(batch, pendingPhotos = {}) {
  if (!batch) return [];
  const meta = batch.field_meta && typeof batch.field_meta === 'object' ? batch.field_meta : {};
  const list = [];

  for (let phaseIdx = 0; phaseIdx < 3; phaseIdx++) {
    // Place white mold inspection proof right before phase 2 (Turn 2) in SOP order
    if (phaseIdx === 2) {
      const m = meta.white_mold || {};
      const localDataUrl = pendingPhotos.white_mold || m.localPhoto || null;
      const photoId = m.photoId || null;
      if (photoId || localDataUrl) {
        list.push({
          key: 'white_mold',
          kind: 'white_mold',
          phaseIdx: 2,
          dayNum: null,
          tempVal: null,
          moldVal: batch.white_mold || null,
          photoId,
          localDataUrl,
          by: m.by || m.username || '',
          username: m.username || '',
          at: m.at || '',
        });
      }
    }

    const temps = getPhaseTemps(batch, phaseIdx);
    const maxDays = Math.max(temps.length, phaseIdx === 2 ? 5 : 6);
    for (let dayNum = 1; dayNum <= maxDays; dayNum++) {
      const key = `t${phaseIdx}_d${dayNum}`;
      const m = meta[key] || {};
      const localDataUrl = pendingPhotos[key] || m.localPhoto || null;
      const photoId = m.photoId || null;
      if (!photoId && !localDataUrl) continue;
      list.push({
        key,
        kind: 'temp',
        phaseIdx,
        dayNum,
        tempVal: temps[dayNum - 1] ?? null,
        moldVal: null,
        photoId,
        localDataUrl,
        by: m.by || m.username || '',
        username: m.username || '',
        at: m.at || '',
      });
    }
  }
  return list;
}
