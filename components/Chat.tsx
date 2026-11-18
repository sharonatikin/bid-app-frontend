'use client';
import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@/lib/types';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/useApi';
import { timeAgo } from '@/lib/client/format';
import { ErrorNote } from './Ui';

/** Pick-up coordination between two people who never see each other's contact details. */
export function Chat({ orderId, role, open }: { orderId: string; role: 'buyer' | 'seller'; open: boolean }) {
  const { data, reload } = useApi<ChatMessage[]>(`/orders/${orderId}/messages`, 4000);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [data?.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true); setError('');
    try {
      await api(`/orders/${orderId}/messages`, { method: 'POST', body: { text } });
      setText('');
      reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel chat">
      <h2 className="h-sm">Arrange the pick-up</h2>
      <div className="msgs" role="log" aria-live="polite" aria-label="Messages">
        {(data ?? []).length === 0 && <p className="muted small">{open ? 'Say hi and agree a public place and time to meet.' : 'No messages.'}</p>}
        {(data ?? []).map((m) => (
          <div key={m.id} className={`msg ${m.from === role ? 'me' : 'them'}`}>
            <div className="bubble">{m.text}</div>
            <div className="when">{m.from === role ? 'You' : m.from === 'buyer' ? 'Buyer' : 'Seller'} · {timeAgo(m.at)}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {open ? (
        <form onSubmit={send} className="chatform">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Write a message…" aria-label="Message" />
          <button className="btn" disabled={busy || !text.trim()}>Send</button>
        </form>
      ) : <p className="muted small">The chat is closed.</p>}
      {error && <ErrorNote>{error}</ErrorNote>}
      <p className="muted small">Phone numbers, links and emails are blocked. Keep the deal here so your payment stays protected.</p>
    </section>
  );
}
