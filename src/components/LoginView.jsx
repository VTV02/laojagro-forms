import React, { useState } from 'react';
import { ArrowRight, Globe } from 'lucide-react';
import { tr, trPair } from '../i18n';

export default function LoginView({ lang, onChangeLang, onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loginWith(u, p) {
    setError('');
    setLoading(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: u, password: p }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status >= 500 || !data) {
          throw new Error(
            trPair(
              lang,
              'Máy chủ đang khởi động lại (15–30 giây). Vui lòng bấm Đăng nhập lại!',
              'ເຊີບເວີກຳລັງເລີ່ມຕົ້ນໃໝ່. ກະລຸນາກົດເຂົ້າລະບົບອີກຄັ້ງ!'
            )
          );
        }
        throw new Error(data.error || 'Đăng nhập thất bại');
      }
      if (!data?.token || !data?.user) {
        throw new Error(trPair(lang, 'Phản hồi máy chủ không hợp lệ', 'ການຕອບສະໜອງບໍ່ຖືກຕ້ອງ'));
      }
      onLoginSuccess(data.token, data.user);
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        setError(
          trPair(
            lang,
            'Hết thời gian kết nối — máy chủ đang khởi động hoặc mạng yếu, vui lòng thử lại!',
            'ໝົດເວລາເຊື່ອມຕໍ່ — ກະລຸນາລອງໃໝ່ອີກຄັ້ງ!'
          )
        );
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    loginWith(username, password);
  }

  return (
    <div
      style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}
      className="min-h-dvh bg-pin-grid flex flex-col justify-center items-center px-4 pb-safe relative overflow-hidden"
    >
      {/* Subtle Ambient Radial Glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[640px] h-[320px] rounded-full bg-gradient-to-b from-zinc-200/60 to-transparent blur-3xl" />

      {/* Floating Segmented Language Switcher */}
      <div className="relative z-10 mb-6 inline-flex items-center gap-1 bg-white/90 backdrop-blur-md p-1 rounded-full border border-zinc-200/90 shadow-2xs text-xs">
        <Globe className="w-3.5 h-3.5 text-zinc-400 ml-2 mr-0.5" />
        {[
          { id: 'both', label: 'VI · LO' },
          { id: 'vi', label: 'Tiếng Việt' },
          { id: 'lo', label: 'ພາສາລາວ' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChangeLang(item.id)}
            className={`px-3 py-1 rounded-full font-medium transition cursor-pointer ${
              lang === item.id
                ? 'bg-zinc-900 text-white shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Pin UI Sign-In Card */}
      <div className="relative z-10 w-full max-w-[420px] pin-card rounded-[26px] p-7 sm:p-8 animate-pin-in">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="p-2.5 rounded-2xl bg-white border border-zinc-200/80 shadow-2xs mb-4">
            <img
              src="/assets/laojagro-logo.jpg"
              alt="Lao-Jagro Logo"
              className="h-10 w-auto aspect-[231/81] object-contain"
            />
          </div>
          <span className="text-[10px] font-semibold tracking-widest uppercase text-zinc-400">
            Lao-Jagro Xiengkhouang
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-950 mt-1">
            {tr(lang, 'portalTitle')}
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            {tr(lang, 'loginHeading')}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1.5">
              {tr(lang, 'username')}
            </label>
            <input
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={trPair(lang, 'Nhập tên đăng nhập', 'ປ້ອນຊື່ຜູ້ໃຊ້')}
              className="w-full px-3.5 py-2.5 rounded-xl pin-input text-sm text-zinc-900 placeholder:text-zinc-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1.5">
              {tr(lang, 'password')}
            </label>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl pin-input text-sm text-zinc-900 placeholder:text-zinc-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="pin-btn-primary w-full py-2.5 px-4 rounded-xl font-medium text-sm flex items-center justify-center gap-2 group cursor-pointer disabled:opacity-60"
          >
            <span>
              {loading
                ? trPair(lang, 'Đang xác thực...', 'ກຳລັງກວດສອບ...')
                : tr(lang, 'signIn')}
            </span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-zinc-100 text-center">
          <p className="text-[11px] font-medium text-zinc-400">
            Phát triển bởi Ban Kỹ thuật VNM - Lao Jagro
          </p>
        </div>
      </div>
    </div>
  );
}
