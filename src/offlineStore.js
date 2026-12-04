const STORAGE_KEYS = {
  TOKEN: 'lj_compost_token',
  USER: 'lj_compost_user',
  LANG: 'lj_compost_lang',
  WORKSPACE: 'lj_workspace_cache',
  BATCHES: 'lj_compost_batches_cache',
  QUEUE: 'lj_compost_offline_queue',
};

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function getAuthSession() {
  return {
    token: localStorage.getItem(STORAGE_KEYS.TOKEN) || '',
    user: safeJsonParse(localStorage.getItem(STORAGE_KEYS.USER), null),
  };
}

export function saveAuthSession(token, user) {
  const prevUser = safeJsonParse(localStorage.getItem(STORAGE_KEYS.USER), null);
  // Prevent data bleed if switching accounts on a shared device
  if (prevUser && user && prevUser.id !== user.id) {
    localStorage.removeItem(STORAGE_KEYS.WORKSPACE);
    localStorage.removeItem(STORAGE_KEYS.BATCHES);
  }
  localStorage.setItem(STORAGE_KEYS.TOKEN, token);
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
  if (user?.preferred_lang) {
    localStorage.setItem(STORAGE_KEYS.LANG, user.preferred_lang);
  }
}

export function clearAuthSession() {
  localStorage.removeItem(STORAGE_KEYS.TOKEN);
  localStorage.removeItem(STORAGE_KEYS.USER);
  localStorage.removeItem(STORAGE_KEYS.WORKSPACE);
  localStorage.removeItem(STORAGE_KEYS.BATCHES);
}

export function getSavedLang() {
  return localStorage.getItem(STORAGE_KEYS.LANG) || 'both';
}

export function saveLang(lang) {
  localStorage.setItem(STORAGE_KEYS.LANG, lang);
}

export function getCachedWorkspace() {
  return safeJsonParse(localStorage.getItem(STORAGE_KEYS.WORKSPACE), {
    departments: [],
    forms: [],
  });
}

export function setCachedWorkspace(ws) {
  localStorage.setItem(STORAGE_KEYS.WORKSPACE, JSON.stringify(ws));
}

export function getCachedBatches() {
  return safeJsonParse(localStorage.getItem(STORAGE_KEYS.BATCHES), []);
}

export function setCachedBatches(batches) {
  localStorage.setItem(STORAGE_KEYS.BATCHES, JSON.stringify(batches));
}

function getRawQueue() {
  return safeJsonParse(localStorage.getItem(STORAGE_KEYS.QUEUE), []);
}

export function getOfflineQueue(moduleKey = null) {
  const { user } = getAuthSession();
  const uid = user?.id || null;
  return getRawQueue().filter((item) => {
    const matchesUser = !item.userId || !uid || item.userId === uid;
    const matchesModule = !moduleKey || (item.moduleKey || 'compost_f1') === moduleKey;
    return matchesUser && matchesModule;
  });
}

function saveRawQueue(queue) {
  localStorage.setItem(STORAGE_KEYS.QUEUE, JSON.stringify(queue));
}

function generateId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}

export async function apiFetch(path, options = {}) {
  const { token } = getAuthSession();
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || 30000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      ...options,
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (res.status === 401) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data.error || 'Unauthorized');
      err.status = 401;
      throw err;
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res;
  } catch (err) {
    clearTimeout(timeout);
    if (err?.name === 'AbortError' || String(err?.message || '').includes('aborted')) {
      const timeoutErr = new Error(
        'Máy chủ phản hồi chậm hoặc đang khởi động lại. Vui lòng bấm thử lại sau vài giây! / ເຊີບເວີຕອບສະໜອງຊ້າ — ກະລຸນາລອງໃໝ່ອີກຄັ້ງ!'
      );
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    throw err;
  }
}

export async function loadWorkspaceWithOfflineSupport() {
  if (navigator.onLine) {
    try {
      const res = await apiFetch('/api/workspace');
      const data = await res.json();
      setCachedWorkspace(data);
      return data;
    } catch (err) {
      if (err.status && err.status >= 400 && err.status < 500) throw err;
    }
  }
  return getCachedWorkspace();
}

export async function loadBatchesWithOfflineSupport() {
  const queue = getOfflineQueue('compost_f1');
  if (navigator.onLine) {
    try {
      if (queue.length > 0) {
        await flushOfflineQueue('compost_f1');
      }
      const res = await apiFetch('/api/forms/compost-f1/batches?year=all');
      const data = await res.json();
      setCachedBatches(data.batches || []);
      return { batches: data.batches || [], years: data.years || [2026], fromCache: false };
    } catch (err) {
      if (err.status && err.status >= 400 && err.status < 500) throw err;
    }
  }
  const cached = getCachedBatches();
  const years = Array.from(
    new Set([new Date().getFullYear(), 2026, ...cached.map((b) => Number(b.year) || 2026)])
  ).sort((a, b) => b - a);
  return { batches: cached, years, fromCache: true };
}

export async function upsertBatchWithOfflineSupport(batchInput) {
  const { user } = getAuthSession();
  const startDate = batchInput.start_date || new Date().toISOString().slice(0, 10);
  const year = Number(batchInput.year) || Number(startDate.slice(0, 4)) || new Date().getFullYear();
  const status =
    batchInput.turn3_date && String(batchInput.estimated_output || '').trim() !== ''
      ? 'completed'
      : 'active';

  const record = {
    ...batchInput,
    id: batchInput.id || generateId(),
    year,
    start_date: startDate,
    status,
    is_pinned: batchInput.is_pinned ? 1 : 0,
    updated_at: new Date().toISOString(),
  };

  if (navigator.onLine) {
    try {
      const isExisting = getCachedBatches().some((b) => b.id === record.id);
      const res = await apiFetch(
        isExisting ? `/api/forms/compost-f1/batches/${record.id}` : '/api/forms/compost-f1/batches',
        {
          method: isExisting ? 'PUT' : 'POST',
          body: JSON.stringify(record),
        }
      );
      const { batch } = await res.json();
      const current = getCachedBatches();
      const next = current.some((b) => b.id === batch.id)
        ? current.map((b) => (b.id === batch.id ? batch : b))
        : [...current, batch];
      next.sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)));
      setCachedBatches(next);
      return { batch, queuedOffline: false };
    } catch (err) {
      if (err.status && err.status >= 400 && err.status < 500) throw err;
    }
  }

  const current = getCachedBatches();
  const prevExisting = current.find((b) => b.id === record.id) || null;
  const mergedRecord = prevExisting ? { ...prevExisting, ...record } : { ...record };

  // Optimistically stamp field_meta locally so offline entries show author & photo immediately
  if (user) {
    const nowIso = new Date().toISOString();
    const nextMeta = { ...(prevExisting?.field_meta || {}), ...(record.field_meta || {}) };
    const tempPhotos = record.temp_photos && typeof record.temp_photos === 'object' ? record.temp_photos : {};
    const stampIfChanged = (key, prevVal, nextVal) => {
      const p = prevVal === null || prevVal === undefined ? '' : String(prevVal).trim();
      const n = nextVal === null || nextVal === undefined ? '' : String(nextVal).trim();
      const localPhoto = tempPhotos[key] || null;
      if (p === n) {
        if (localPhoto && n) {
          nextMeta[key] = { ...(nextMeta[key] || { by: user.full_name || user.username, username: user.username, at: nowIso }), localPhoto };
        }
        return;
      }
      if (!n) delete nextMeta[key];
      else {
        nextMeta[key] = {
          by: user.full_name || user.username,
          username: user.username,
          at: nowIso,
          ...(localPhoto ? { localPhoto } : {}),
        };
      }
    };
    for (const k of ['start_date', 'turn1_date', 'white_mold', 'turn2_date', 'turn3_date', 'estimated_output']) {
      stampIfChanged(k, prevExisting?.[k], mergedRecord[k]);
    }
    for (const prefix of ['t0', 't1', 't2']) {
      const pArr = prevExisting?.[`${prefix}_temps`] || [];
      const nArr = mergedRecord[`${prefix}_temps`] || [];
      const maxLen = Math.max(pArr.length, nArr.length);
      for (let i = 0; i < maxLen; i++) {
        stampIfChanged(`${prefix}_d${i + 1}`, pArr[i], nArr[i]);
      }
    }
    mergedRecord.field_meta = nextMeta;
  }

  // Merge queued temp_photos if there was already an offline mutation for this batch
  const existingQueued = getRawQueue().find(
    (q) => (q.moduleKey || 'compost_f1') === 'compost_f1' && q.type === 'upsert' && q.data?.id === record.id
  );
  if (existingQueued?.data?.temp_photos || record.temp_photos) {
    mergedRecord.temp_photos = {
      ...(existingQueued?.data?.temp_photos || {}),
      ...(record.temp_photos || {}),
    };
  }

  const next = prevExisting
    ? current.map((b) => (b.id === record.id ? mergedRecord : b))
    : [...current, mergedRecord];
  next.sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)));
  // Strip raw temp_photos map from batch list cache (kept in offline queue + localPhoto preview)
  const cachedSafe = next.map(({ temp_photos: _tp, ...rest }) => rest);
  setCachedBatches(cachedSafe);

  const rawQueue = getRawQueue().filter(
    (q) => !((q.moduleKey || 'compost_f1') === 'compost_f1' && q.type === 'upsert' && q.data?.id === record.id)
  );
  rawQueue.push({
    moduleKey: 'compost_f1',
    userId: user?.id || null,
    type: 'upsert',
    data: mergedRecord,
    queuedAt: new Date().toISOString(),
  });
  saveRawQueue(rawQueue);

  return { batch: mergedRecord, queuedOffline: true };
}

export async function deleteBatchWithOfflineSupport(id) {
  const { user } = getAuthSession();
  if (navigator.onLine) {
    try {
      await apiFetch(`/api/forms/compost-f1/batches/${id}`, { method: 'DELETE' });
      setCachedBatches(getCachedBatches().filter((b) => b.id !== id));
      return { queuedOffline: false };
    } catch (err) {
      if (err.status && err.status >= 400 && err.status < 500) throw err;
    }
  }

  setCachedBatches(getCachedBatches().filter((b) => b.id !== id));
  const rawQueue = getRawQueue().filter((q) => q.data?.id !== id && q.id !== id);
  rawQueue.push({
    moduleKey: 'compost_f1',
    userId: user?.id || null,
    type: 'delete',
    id,
    queuedAt: new Date().toISOString(),
  });
  saveRawQueue(rawQueue);
  return { queuedOffline: true };
}

export async function flushOfflineQueue(moduleKey = 'compost_f1') {
  const pending = getOfflineQueue(moduleKey);
  if (pending.length === 0) return { synced: 0 };

  if (moduleKey === 'compost_f1') {
    const res = await apiFetch('/api/forms/compost-f1/batches/sync', {
      method: 'POST',
      body: JSON.stringify({ mutations: pending }),
    });
    const data = await res.json();

    const { user } = getAuthSession();
    const uid = user?.id || null;
    const remaining = getRawQueue().filter((item) => {
      const sameUser = !item.userId || !uid || item.userId === uid;
      const sameMod = (item.moduleKey || 'compost_f1') === 'compost_f1';
      return !(sameUser && sameMod);
    });
    saveRawQueue(remaining);

    if (data.batches) {
      setCachedBatches(data.batches);
    }
    return { synced: data.applied || pending.length, batches: data.batches };
  }

  return { synced: 0 };
}
