import React, { useState, useEffect, useMemo } from 'react';
import {
  RefreshCw,
  Search,
  LogOut,
  Users,
  SlidersHorizontal,
  EyeOff,
  Smartphone,
  CheckCircle2,
  ChevronRight,
  Building2,
} from 'lucide-react';
import { tr, trPair } from './i18n';
import {
  getAuthSession,
  saveAuthSession,
  clearAuthSession,
  getSavedLang,
  saveLang,
  loadWorkspaceWithOfflineSupport,
  flushOfflineQueue,
  getOfflineQueue,
  getCachedWorkspace,
} from './offlineStore';
import { getFormModule, hasFormModule } from './modules/registry';
import LoginView from './components/LoginView';
import DepartmentHubView from './components/DepartmentHubView';
import UsersModal from './components/UsersModal';
import FormSettingsModal from './components/FormSettingsModal';
import PwaInstallModal from './components/PwaInstallModal';
import CommandMenu from './components/CommandMenu';

const ROUTE_STORAGE_KEY = 'laojagro_active_form_v1';

function readStoredRoute() {
  if (typeof window === 'undefined') return { mode: 'auto', formId: null };
  try {
    const params = new URLSearchParams(window.location.search);
    const qForm = params.get('form');
    if (qForm === 'hub') return { mode: 'hub', formId: null };
    if (qForm) return { mode: 'form', formId: qForm };

    const saved = localStorage.getItem(ROUTE_STORAGE_KEY);
    if (saved === '__hub__') return { mode: 'hub', formId: null };
    if (saved) return { mode: 'form', formId: saved };
  } catch {
    // ignore storage/URL read errors
  }
  return { mode: 'auto', formId: null };
}

function writeStoredRoute(formId, { push = false } = {}) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ROUTE_STORAGE_KEY, formId ? formId : '__hub__');
    const url = new URL(window.location.href);
    url.searchParams.set('form', formId ? formId : 'hub');
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      if (push) window.history.pushState({ formId }, '', nextUrl);
      else window.history.replaceState({ formId }, '', nextUrl);
    }
  } catch {
    // ignore storage/history errors
  }
}

function clearStoredRoute() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ROUTE_STORAGE_KEY);
    const url = new URL(window.location.href);
    url.searchParams.delete('form');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // ignore
  }
}

/**
 * Multi-Department Form Platform Shell.
 * Contains ZERO form-specific business logic — every form plugs in via `src/modules/registry.js`.
 */
export default function App() {
  const [session, setSession] = useState(() => getAuthSession());
  const [lang, setLang] = useState(() => getSavedLang());
  const [workspace, setWorkspace] = useState(() => getCachedWorkspace());
  // null = Department Hub; otherwise form `id` (e.g. 'form-tc-08-f1', 'form-tc-well-01')
  const [activeFormId, setActiveFormId] = useState(() => readStoredRoute().formId);
  const [hasAutoRouted, setHasAutoRouted] = useState(false);

  function navigateToForm(formId, { push = true } = {}) {
    setActiveFormId(formId || null);
    writeStoredRoute(formId || null, { push });
  }

  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [pendingCount, setPendingCount] = useState(() => getOfflineQueue().length);
  const [syncing, setSyncing] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const [toast, setToast] = useState('');

  // Shared platform modals + Command Palette bridge
  const [cmdOpen, setCmdOpen] = useState(false);
  const [usersOpen, setUsersOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pwaOpen, setPwaOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [cmdBatches, setCmdBatches] = useState([]);
  const [moduleTrigger, setModuleTrigger] = useState(null);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? '' : curr));
    }, 3000);
  }

  function handleChangeLang(nextLang) {
    setLang(nextLang);
    saveLang(nextLang);
  }

  function handleAuthExpired() {
    clearAuthSession();
    clearStoredRoute();
    setSession({ token: '', user: null });
    setActiveFormId(null);
    setHasAutoRouted(false);
  }

  // Sync browser Back / Forward with active form or Hub
  useEffect(() => {
    const onPopState = () => {
      const route = readStoredRoute();
      setActiveFormId(route.mode === 'form' ? route.formId : null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const handleChange = (e) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  async function refreshWorkspace(autoRouteIfNeeded = false) {
    if (!session.token) return;
    try {
      const ws = await loadWorkspaceWithOfflineSupport();
      setWorkspace(ws);
      setPendingCount(getOfflineQueue().length);

      if (autoRouteIfNeeded || !hasAutoRouted) {
        const runnableForms = (ws.forms || []).filter((f) => hasFormModule(f.module_key));
        const route = readStoredRoute();

        if (route.mode === 'hub') {
          setActiveFormId(null);
          writeStoredRoute(null, { push: false });
        } else if (route.mode === 'form' && runnableForms.some((f) => f.id === route.formId)) {
          setActiveFormId(route.formId);
          writeStoredRoute(route.formId, { push: false });
        } else if (runnableForms.length > 0) {
          const targetId = runnableForms[0].id;
          setActiveFormId(targetId);
          writeStoredRoute(targetId, { push: false });
        } else {
          setActiveFormId(null);
          writeStoredRoute(null, { push: false });
        }
        setHasAutoRouted(true);
      }
    } catch (err) {
      if (err.status === 401) {
        handleAuthExpired();
      }
    }
  }

  useEffect(() => {
    refreshWorkspace(true);
  }, [session.token]);

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      if (getOfflineQueue().length > 0 && getAuthSession().token) {
        setSyncing(true);
        try {
          const { synced } = await flushOfflineQueue();
          setPendingCount(getOfflineQueue().length);
          setSyncVersion((v) => v + 1);
          if (synced > 0) {
            showToast(trPair(lang, `Đã đồng bộ ${synced} thay đổi`, `ຊິ້ງຂໍ້ມູນ ${synced} ລາຍການແລ້ວ`));
          }
        } catch {
          // Will retry on next connection
        } finally {
          setSyncing(false);
        }
      }
    };

    const handleOffline = () => setIsOnline(false);
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, [lang]);

  function handleLoginSuccess(token, user) {
    saveAuthSession(token, user);
    if (user?.preferred_lang) setLang(user.preferred_lang);
    clearStoredRoute();
    setHasAutoRouted(false);
    setActiveFormId(null);
    setCmdBatches([]);
    setSession({ token, user });
  }

  function handleLogout() {
    if (pendingCount > 0) {
      const ok = window.confirm(
        trPair(
          lang,
          `Bạn còn ${pendingCount} thay đổi offline chưa đồng bộ lên máy chủ. Vẫn đăng xuất?`,
          `ຍັງມີ ${pendingCount} ລາຍການອອບໄລນ໌ທີ່ຍັງບໍ່ໄດ້ຊິ້ງ. ຕ້ອງການອອກຈາກລະບົບບໍ່?`
        )
      );
      if (!ok) return;
    }
    clearAuthSession();
    clearStoredRoute();
    setSession({ token: '', user: null });
    setActiveFormId(null);
    setHasAutoRouted(false);
    setCmdBatches([]);
  }

  async function handleManualSync() {
    if (!navigator.onLine) {
      showToast(trPair(lang, 'Đang ngoại tuyến — đã lưu trên thiết bị', 'ກຳລັງອອບໄລນ໌'));
      return;
    }
    setSyncing(true);
    try {
      await flushOfflineQueue();
      await refreshWorkspace(false);
      setSyncVersion((v) => v + 1);
      showToast(trPair(lang, 'Đã đồng bộ', 'ຊິ້ງຂໍ້ມູນແລ້ວ'));
    } catch (err) {
      showToast(err.message);
    } finally {
      setSyncing(false);
    }
  }

  async function triggerPwaInstall() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setPwaOpen(false);
  }

  const activeForm = useMemo(() => {
    if (!activeFormId) return null;
    return (workspace.forms || []).find((f) => f.id === activeFormId && hasFormModule(f.module_key)) || null;
  }, [workspace.forms, activeFormId]);

  const activeModuleDef = activeForm ? getFormModule(activeForm.module_key) : null;
  const ActiveModuleComponent = activeModuleDef?.component || null;

  if (!session.token || !session.user) {
    return (
      <LoginView
        lang={lang}
        onChangeLang={handleChangeLang}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  const isAdmin = session.user.role === 'admin';
  const userDeptLabel = session.user.department
    ? `${session.user.department.code} · ${trPair(lang, session.user.department.name_vi, session.user.department.name_lo)}`
    : trPair(lang, 'Phòng ban', 'ພະແນກ');

  return (
    <div className="min-h-screen bg-[#FAFAFA] pb-24 lg:pb-12">
      {toast && (
        <div className="no-print fixed top-safe-toast left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-zinc-950 text-white text-xs font-medium shadow-xl border border-white/10 flex items-center gap-2 animate-pin-in">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Pin UI Translucent Glass Header — clears iPhone Dynamic Island & Status Bar */}
      <header className="no-print sticky top-0 z-30 bg-white/92 backdrop-blur-xl border-b border-zinc-200/80 pt-safe">
        <div className="bg-zinc-50/80 border-b border-zinc-200/60">
          <div className="max-w-[1600px] mx-auto px-3 sm:px-6 py-1 flex items-center justify-center sm:justify-between">
            <span className="text-[10.5px] sm:text-[11px] font-medium tracking-tight text-zinc-500">
              Phát triển bởi Ban Kỹ thuật VNM - Lao Jagro
            </span>
          </div>
        </div>
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 h-13 sm:h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigateToForm(null)}
              className="flex items-center rounded-xl hover:bg-zinc-100 transition cursor-pointer shrink-0"
            >
              <img
                src="/assets/laojagro-logo.jpg"
                alt="Lao-Jagro"
                className="h-6 sm:h-7 w-auto aspect-[231/81] shrink-0 rounded-md border border-zinc-200/70 p-0.5 bg-white object-contain"
              />
            </button>

            <span className="hidden sm:inline text-zinc-300 select-none shrink-0">/</span>

            <button
              type="button"
              onClick={() => navigateToForm(null)}
              title={userDeptLabel}
              className={`shrink-0 sm:shrink sm:min-w-0 inline-flex items-center justify-center sm:justify-start gap-1.5 h-8 px-2 sm:px-2.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                !activeForm
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden min-[400px]:inline sm:hidden font-mono text-[11px] whitespace-nowrap">
                {session.user.department?.code || 'Hub'}
              </span>
              <span className="hidden sm:inline truncate">{userDeptLabel}</span>
            </button>

            {activeForm && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-zinc-300 shrink-0 hidden sm:block" />
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-100/90 text-xs font-medium text-zinc-900 min-w-0">
                  <span className="font-mono text-[11px] text-zinc-500 shrink-0">{activeForm.form_code}</span>
                  <span className="truncate">{trPair(lang, activeForm.title_vi, activeForm.title_lo)}</span>
                </div>
                {isAdmin && Number(activeForm.is_visible ?? 1) === 0 && (
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    title={trPair(lang, 'Biểu mẫu đang ẩn (chỉ Admin) — bấm để cài đặt hiển thị', 'ສະເພາະແອັດມິນ — ກົດເພື່ອຕັ້ງຄ່າ')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-900 text-white text-[10.5px] font-medium cursor-pointer shrink-0 hover:bg-zinc-800 transition"
                  >
                    <EyeOff className="w-3 h-3 shrink-0" />
                    <span className="hidden md:inline">{trPair(lang, 'Chỉ Admin', 'ສະເພາະແອັດມິນ')}</span>
                  </button>
                )}
              </>
            )}
          </div>

          {/* Center: Compact ⌘K Search Trigger */}
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="hidden md:flex items-center justify-between gap-6 px-3.5 py-1.5 rounded-full bg-zinc-100/80 hover:bg-zinc-100 border border-zinc-200/80 text-xs text-zinc-400 hover:text-zinc-600 transition w-64 lg:w-72 cursor-pointer shrink-0"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="truncate">{trPair(lang, 'Tìm nhanh...', 'ຄົ້ນຫາ...')}</span>
            </span>
            <kbd className="px-1.5 py-0.5 rounded bg-white border border-zinc-200/90 text-[10px] font-mono text-zinc-500 shadow-2xs">
              ⌘K
            </kbd>
          </button>

          {/* Right Controls — fixed square tap targets on mobile so icons never collide or warp */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="md:hidden w-8 h-8 inline-flex items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 cursor-pointer shrink-0"
              title="Search"
            >
              <Search className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleManualSync}
              title={tr(lang, 'syncNow')}
              className={`h-8 min-w-8 inline-flex items-center justify-center gap-1.5 px-2 sm:px-2.5 rounded-full text-[11px] font-medium border transition cursor-pointer shrink-0 ${
                isOnline
                  ? pendingCount > 0
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-white text-zinc-600 border-zinc-200/80 hover:bg-zinc-50'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {syncing ? (
                <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
              ) : (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isOnline ? (pendingCount > 0 ? 'bg-amber-500' : 'bg-emerald-500') : 'bg-rose-500'
                  }`}
                />
              )}
              <span className="hidden xl:inline whitespace-nowrap">
                {isOnline ? tr(lang, 'online') : tr(lang, 'offline')}
              </span>
              {pendingCount > 0 && (
                <span className="px-1.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                  {pendingCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                const order = ['vi', 'lo', 'both'];
                handleChangeLang(order[(order.indexOf(lang) + 1) % order.length]);
              }}
              className="sm:hidden h-8 px-2 rounded-full bg-zinc-100 border border-zinc-200/80 text-[11px] font-semibold text-zinc-800 cursor-pointer shrink-0 whitespace-nowrap"
            >
              {lang === 'lo' ? 'ລາວ' : lang === 'vi' ? 'VI' : 'VI·LO'}
            </button>

            <div className="hidden sm:inline-flex items-center bg-zinc-100 p-0.5 rounded-full border border-zinc-200/70 text-[11px] shrink-0">
              {[
                { id: 'both', label: 'VI·LO' },
                { id: 'vi', label: 'VI' },
                { id: 'lo', label: 'LO' },
              ].map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => handleChangeLang(l.id)}
                  className={`px-2 py-0.5 rounded-full font-medium transition cursor-pointer ${
                    lang === l.id ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPwaOpen(true)}
              title={tr(lang, 'installApp')}
              className={`${isAdmin ? 'hidden min-[420px]:inline-flex' : 'inline-flex'} w-8 h-8 items-center justify-center rounded-xl text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer shrink-0`}
            >
              <Smartphone className="w-4 h-4 shrink-0" />
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  title={trPair(lang, 'Cài đặt hiển thị biểu mẫu', 'ຕັ້ງຄ່າການສະແດງແບບຟອມ')}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-xl text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer shrink-0"
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setUsersOpen(true)}
                  title={tr(lang, 'manageUsers')}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-xl text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer shrink-0"
                >
                  <Users className="w-4 h-4 shrink-0" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title={`${session.user.full_name} — ${tr(lang, 'signOut')}`}
              className="w-8 h-8 inline-flex items-center justify-center rounded-xl text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-3 sm:px-6 pt-4 space-y-4">
        {!ActiveModuleComponent ? (
          <DepartmentHubView
            lang={lang}
            user={session.user}
            departments={workspace.departments || []}
            forms={workspace.forms || []}
            onSelectForm={(form) => {
              if (hasFormModule(form.module_key)) {
                navigateToForm(form.id);
              }
            }}
            onRefreshWorkspace={() => refreshWorkspace(false)}
            onOpenFormSettings={() => setSettingsOpen(true)}
            showToast={showToast}
          />
        ) : (
          <ActiveModuleComponent
            form={activeForm}
            departments={workspace.departments || []}
            user={session.user}
            lang={lang}
            isMobileViewport={isMobileViewport}
            syncVersion={syncVersion}
            externalTrigger={moduleTrigger}
            onClearExternalTrigger={() => setModuleTrigger(null)}
            onOpenHub={() => navigateToForm(null)}
            onRefreshWorkspace={() => refreshWorkspace(false)}
            onPendingCountChange={setPendingCount}
            onBatchesLoaded={setCmdBatches}
            showToast={showToast}
            onAuthExpired={handleAuthExpired}
          />
        )}
      </main>

      <CommandMenu
        open={cmdOpen}
        lang={lang}
        departments={workspace.departments || []}
        forms={workspace.forms || []}
        batches={activeForm?.module_key === 'compost_f1' ? cmdBatches : []}
        canUseActiveForm={Boolean(activeForm)}
        activeForm={activeForm}
        onClose={() => setCmdOpen(false)}
        onOpenHub={() => navigateToForm(null)}
        onSelectForm={(f) => {
          if (hasFormModule(f.module_key)) navigateToForm(f.id);
          else navigateToForm(null);
        }}
        onCreateInActiveForm={() => setModuleTrigger({ type: 'create', ts: Date.now() })}
        onExportActiveForm={() => setModuleTrigger({ type: 'export', ts: Date.now() })}
        onEditBatch={(b) => setModuleTrigger({ type: 'edit', batch: b, ts: Date.now() })}
        onSwitchLang={handleChangeLang}
        onOpenPwa={() => setPwaOpen(true)}
      />

      <UsersModal
        open={usersOpen}
        lang={lang}
        departments={workspace.departments || []}
        forms={workspace.forms || []}
        onClose={() => setUsersOpen(false)}
      />

      {isAdmin && (
        <FormSettingsModal
          open={settingsOpen}
          lang={lang}
          departments={workspace.departments || []}
          forms={workspace.forms || []}
          onClose={() => setSettingsOpen(false)}
          onRefreshWorkspace={() => refreshWorkspace(false)}
          showToast={showToast}
        />
      )}

      <PwaInstallModal
        open={pwaOpen}
        lang={lang}
        deferredPrompt={deferredPrompt}
        onInstallClick={triggerPwaInstall}
        onClose={() => setPwaOpen(false)}
      />
    </div>
  );
}
