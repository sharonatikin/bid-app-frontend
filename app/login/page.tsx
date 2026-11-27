'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/client/api';
import { LOCALITIES, localityById } from '@/lib/localities';
import type { Me } from '@/lib/types';
import { useSession } from '@/components/Providers';
import { ErrorNote } from '@/components/Ui';

const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');

function LoginFlow() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const { user, loading, setUser, setPlace } = useSession();
  const [step, setStep] = useState<'phone' | 'code' | 'profile'>('phone');
  const [phone, setPhone] = useState('');
  const [agree, setAgree] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [devCode, setDevCode] = useState('');
  const [cooldown, setCooldown] = useState(0);

  // Already signed in? Finish the profile if needed, otherwise go where you were headed.
  useEffect(() => {
    if (loading || !user) return;
    if (user.needsProfile) {
      setName(user.name ?? '');
      setArea(user.localityId ?? '');
      setStep('profile');
    } else router.replace(next);
  }, [loading, user, router, next]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      const r = await api<{ devCode?: string }>('/auth/request-code', { method: 'POST', body: { phone } });
      setDevCode(r.devCode ?? '');
      setStep('code');
      setCooldown(30);
    });
  const verify = () =>
    run(async () => {
      const r = await api<{ me: Me }>('/auth/verify', { method: 'POST', body: { phone, code, agree } });
      setUser(r.me);
      if (r.me.needsProfile) {
        setName(r.me.name ?? '');
        setArea(r.me.localityId ?? '');
        setStep('profile');
      } else router.replace(next);
    });
  const saveProfile = () =>
    run(async () => {
      const r = await api<{ me: Me }>('/me', { method: 'PATCH', body: { name, localityId: area } });
      setUser(r.me);
      const loc = localityById(r.me.localityId);
      if (loc) setPlace({ label: loc.name, lat: loc.lat, lng: loc.lng });
      router.replace(next);
    });

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:focus-visible:outline-[#3ccf84]';

  const formClasses = 'grid grid-cols-[minmax(0,1fr)] gap-3';
  const titleClasses = 'm-0 mb-1 text-[1.25rem] font-bold tracking-[-0.02em]';
  const mutedClasses = 'text-[#667069] dark:text-[#9ba59d]';
  const labelClasses = 'text-[0.9rem] font-semibold';

  const textboxClasses = `w-full rounded-[10px] border border-[#e2dfd6] bg-white px-3 py-[11px] font-[inherit] text-inherit dark:border-[#2b312d] dark:bg-[#1a1e1b] ${focusRing}`;

  const btnClasses = `inline-flex w-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#0f7a45] bg-[#0f7a45] px-4 py-[11px] font-[inherit] font-bold text-white no-underline hover:not-disabled:bg-[#0b6137] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#3ccf84] dark:bg-[#3ccf84] dark:text-[#06130c] dark:hover:not-disabled:bg-[#63e0a1] ${focusRing}`;

  const btnGhostSmallClasses = `inline-flex w-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#e2dfd6] bg-transparent px-3 py-1.5 font-[inherit] text-[0.85rem] font-semibold text-[#1c211e] no-underline hover:not-disabled:border-[#0f7a45] hover:not-disabled:bg-transparent disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2b312d] dark:text-[#eceeeb] dark:hover:not-disabled:border-[#3ccf84] ${focusRing}`;

  return (
    <section className="mx-auto my-8 max-w-[460px] rounded-[14px] border border-[#e2dfd6] bg-white p-[18px] shadow-[0_1px_2px_rgba(20,30,25,0.06),0_8px_20px_rgba(20,30,25,0.05)] dark:border-[#2b312d] dark:bg-[#1a1e1b] dark:shadow-none">
      {step === 'phone' && (
        <form
          className={formClasses}
          onSubmit={(e) => {
            e.preventDefault();
            sendCode();
          }}
        >
          <h1 className={titleClasses}>Sign in with WhatsApp</h1>
          <p className={mutedClasses}>
            We&apos;ll send a 6-digit code to your WhatsApp number. No password needed, and your number is never shown to other people.
          </p>
          <label htmlFor="phone" className={labelClasses}>
            Mobile number
          </label>
          <div className="flex items-center gap-2 rounded-[10px] border border-[#e2dfd6] bg-white pl-3 dark:border-[#2b312d] dark:bg-[#1a1e1b]">
            <span aria-hidden>+91</span>
            <input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="98765 43210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={`w-full min-w-0 flex-1 rounded-[10px] border-0 bg-transparent px-3 py-2.5 font-[inherit] text-[1.2rem] font-bold text-inherit ${focusRing}`}
            />
          </div>
          <label className="flex cursor-pointer items-start gap-2.5 text-[0.88rem] text-[#667069] dark:text-[#9ba59d]">
            <input
              type="checkbox"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
              className={`mt-[3px] font-[inherit] text-inherit ${focusRing}`}
            />
            <span>
              I agree to the rules: payments only through escrow, no sharing phone numbers, meet in public places.
            </span>
          </label>
          <button className={btnClasses} disabled={busy || phone.replace(/\D/g, '').length < 10 || !agree}>
            {busy ? 'Sending…' : 'Send code on WhatsApp'}
          </button>
          {error && <ErrorNote>{error}</ErrorNote>}
        </form>
      )}

      {step === 'code' && (
        <form
          className={formClasses}
          onSubmit={(e) => {
            e.preventDefault();
            verify();
          }}
        >
          <h1 className={titleClasses}>Enter your code</h1>
          <p className={mutedClasses}>
            We sent a code to WhatsApp on +91 {phone.replace(/\D/g, '').slice(-10)}. It&apos;s valid for 10 minutes.
          </p>
          <label htmlFor="code" className={labelClasses}>
            6-digit code
          </label>
          <input
            id="code"
            className={`w-full rounded-[10px] border border-[#e2dfd6] bg-white px-3 py-[11px] text-center font-[inherit] text-[1.6rem] font-bold tracking-[0.5em] text-inherit dark:border-[#2b312d] dark:bg-[#1a1e1b] ${focusRing}`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="••••••"
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          {devCode && (
            <p className="m-0 rounded-[8px] bg-[#fdf0d5] px-3 py-2 text-[0.9rem] text-[#8a5a00] dark:bg-[#3a2e0e] dark:text-[#e3b341]">
              Dev mode: your code is <b>{devCode}</b>
            </p>
          )}
          <button className={btnClasses} disabled={busy || code.length !== 6}>
            {busy ? 'Checking…' : 'Verify'}
          </button>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={btnGhostSmallClasses}
              disabled={cooldown > 0 || busy}
              onClick={sendCode}
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
            <button
              type="button"
              className={btnGhostSmallClasses}
              onClick={() => {
                setStep('phone');
                setCode('');
                setError('');
              }}
            >
              Change number
            </button>
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
        </form>
      )}

      {step === 'profile' && (
        <form
          className={formClasses}
          onSubmit={(e) => {
            e.preventDefault();
            saveProfile();
          }}
        >
          <h1 className={titleClasses}>Almost there</h1>
          <p className={mutedClasses}>
            Tell us your first name and neighbourhood. Ads are shown by distance, and sellers only ever see your first name as an anonymous bidder code.
          </p>
          <label htmlFor="name" className={labelClasses}>
            First name
          </label>
          <input
            id="name"
            className={textboxClasses}
            value={name}
            maxLength={40}
            autoComplete="given-name"
            onChange={(e) => setName(e.target.value)}
          />
          <label htmlFor="area" className={labelClasses}>
            Your neighbourhood
          </label>
          <select id="area" className={textboxClasses} value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">Choose…</option>
            {LOCALITIES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <button className={btnClasses} disabled={busy || name.trim().length < 2 || !area}>
            {busy ? 'Saving…' : 'Continue'}
          </button>
          {error && <ErrorNote>{error}</ErrorNote>}
        </form>
      )}
    </section>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mt-5 h-[420px] animate-pulse rounded-[14px] bg-gradient-to-r from-[#e2dfd6] via-white to-[#e2dfd6] bg-[length:200%_100%] motion-reduce:animate-none dark:from-[#2b312d] dark:via-[#1a1e1b] dark:to-[#2b312d]" />
      }
    >
      <LoginFlow />
    </Suspense>
  );
}