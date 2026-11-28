'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/client/api';
import { LOCALITIES, localityById } from '@/lib/localities';
import type { Me } from '@/lib/types';
import { useSession } from '@/components/Providers';
import { ErrorNote } from '@/components/Ui';
import { btnClass, btns, check, lab, money, moneyInput, muted, pageTitleTight, skeletonTall, textbox } from '@/lib/client/ui';

const authForm = 'grid grid-cols-[minmax(0,1fr)] gap-3';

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
    if (user.needsProfile) { setName(user.name ?? ''); setArea(user.localityId ?? ''); setStep('profile'); }
    else router.replace(next);
  }, [loading, user, router, next]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const sendCode = () => run(async () => {
    const r = await api<{ devCode?: string }>('/auth/request-code', { method: 'POST', body: { phone } });
    setDevCode(r.devCode ?? '');
    setStep('code');
    setCooldown(30);
  });
  const verify = () => run(async () => {
    const r = await api<{ me: Me }>('/auth/verify', { method: 'POST', body: { phone, code, agree } });
    setUser(r.me);
    if (r.me.needsProfile) { setName(r.me.name ?? ''); setArea(r.me.localityId ?? ''); setStep('profile'); }
    else router.replace(next);
  });
  const saveProfile = () => run(async () => {
    const r = await api<{ me: Me }>('/me', { method: 'PATCH', body: { name, localityId: area } });
    setUser(r.me);
    const loc = localityById(r.me.localityId);
    if (loc) setPlace({ label: loc.name, lat: loc.lat, lng: loc.lng });
    router.replace(next);
  });

  return (
    <section className="p-[18px] rounded-card border shadow-card border-border bg-surface max-w-[460px] mx-auto my-8">
      {step === 'phone' && (
        <form className={authForm} onSubmit={(e) => { e.preventDefault(); sendCode(); }}>
          <h1 className={pageTitleTight}>Sign in with WhatsApp</h1>
          <p className={muted}>We&apos;ll send a 6-digit code to your WhatsApp number. No password needed, and your number is never shown to other people.</p>
          <label htmlFor="phone" className={lab}>Mobile number</label>
          <div className={money}><span aria-hidden>+91</span>
            <input id="phone" className={moneyInput} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="98765 43210" value={phone}
              onChange={(e) => setPhone(e.target.value)} />
          </div>
          <label className={check}>
            <input type="checkbox" className="mt-[3px]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I agree to the rules: payments only through escrow, no sharing phone numbers, meet in public places.</span>
          </label>
          <button className={btnClass()} disabled={busy || phone.replace(/\D/g, '').length < 10 || !agree}>{busy ? 'Sending…' : 'Send code on WhatsApp'}</button>
          {error && <ErrorNote>{error}</ErrorNote>}
        </form>
      )}

      {step === 'code' && (
        <form className={authForm} onSubmit={(e) => { e.preventDefault(); verify(); }}>
          <h1 className={pageTitleTight}>Enter your code</h1>
          <p className={muted}>We sent a code to WhatsApp on +91 {phone.replace(/\D/g, '').slice(-10)}. It&apos;s valid for 10 minutes.</p>
          <label htmlFor="code" className={lab}>6-digit code</label>
          <input id="code" className={`${textbox} text-[1.6rem] tracking-[.5em] text-center font-bold`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" autoFocus
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          {devCode && <p className="bg-warn-soft text-warn px-3 py-2 rounded-lg m-0 text-[.9rem]">Dev mode: your code is <b>{devCode}</b></p>}
          <button className={btnClass()} disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Verify'}</button>
          <div className={btns}>
            <button type="button" className={btnClass('ghost', true)} disabled={cooldown > 0 || busy} onClick={sendCode}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
            <button type="button" className={btnClass('ghost', true)} onClick={() => { setStep('phone'); setCode(''); setError(''); }}>Change number</button>
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
        </form>
      )}

      {step === 'profile' && (
        <form className={authForm} onSubmit={(e) => { e.preventDefault(); saveProfile(); }}>
          <h1 className={pageTitleTight}>Almost there</h1>
          <p className={muted}>Tell us your first name and neighbourhood. Ads are shown by distance, and sellers only ever see your first name as an anonymous bidder code.</p>
          <label htmlFor="name" className={lab}>First name</label>
          <input id="name" className={textbox} value={name} maxLength={40} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
          <label htmlFor="area" className={lab}>Your neighbourhood</label>
          <select id="area" className={textbox} value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">Choose…</option>
            {LOCALITIES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <button className={btnClass()} disabled={busy || name.trim().length < 2 || !area}>{busy ? 'Saving…' : 'Continue'}</button>
          {error && <ErrorNote>{error}</ErrorNote>}
        </form>
      )}
    </section>
  );
}

export default function LoginPage() {
  return <Suspense fallback={<div className={skeletonTall} />}><LoginFlow /></Suspense>;
}
