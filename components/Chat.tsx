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

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [data?.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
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

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f7a45] dark:focus-visible:outline-[#3ccf84]';

  const mutedSmallClasses = 'text-[0.85rem] text-[#667069] dark:text-[#9ba59d]';

  return (
    <section className="mb-3.5 rounded-[14px] border border-[#e2dfd6] bg-white p-[18px] shadow-[0_1px_2px_rgba(20,30,25,0.06),0_8px_20px_rgba(20,30,25,0.05)] dark:border-[#2b312d] dark:bg-[#1a1e1b] dark:shadow-none">
      <h2 className="m-0 mb-2 text-base font-bold">Arrange the pick-up</h2>

      <div
        className="grid max-h-[260px] gap-2 overflow-y-auto px-0.5 pt-1 pb-2"
        role="log"
        aria-live="polite"
        aria-label="Messages"
      >
        {(data ?? []).length === 0 && (
          <p className={mutedSmallClasses}>
            {open ? 'Say hi and agree a public place and time to meet.' : 'No messages.'}
          </p>
        )}
        {(data ?? []).map((m) => {
          const isMe = m.from === role;
          return (
            <div
              key={m.id}
              className={`grid max-w-[85%] gap-0.5 ${isMe ? 'justify-items-end justify-self-end' : ''}`}
            >
              <div
                className={`rounded-[14px] border px-3 py-2 [overflow-wrap:anywhere] ${
                  isMe
                    ? 'border-transparent bg-[#e1f2e9] dark:bg-[#17382a]'
                    : 'border-[#e2dfd6] bg-[#f6f4ef] dark:border-[#2b312d] dark:bg-[#111411]'
                }`}
              >
                {m.text}
              </div>
              <div className="text-[0.72rem] text-[#667069] dark:text-[#9ba59d]">
                {isMe ? 'You' : m.from === 'buyer' ? 'Buyer' : 'Seller'} · {timeAgo(m.at)}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>

      {open ? (
        <form onSubmit={send} className="flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={500}
            placeholder="Write a message…"
            aria-label="Message"
            className={`min-w-0 flex-1 rounded-[10px] border border-[#e2dfd6] bg-white px-3 py-2.5 font-[inherit] text-inherit dark:border-[#2b312d] dark:bg-[#1a1e1b] ${focusRing}`}
          />
          <button
            className={`inline-flex w-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#0f7a45] bg-[#0f7a45] px-4 py-[11px] font-[inherit] font-bold text-white no-underline hover:not-disabled:bg-[#0b6137] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#3ccf84] dark:bg-[#3ccf84] dark:text-[#06130c] dark:hover:not-disabled:bg-[#63e0a1] ${focusRing}`}
            disabled={busy || !text.trim()}
          >
            Send
          </button>
        </form>
      ) : (
        <p className={mutedSmallClasses}>The chat is closed.</p>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}

      <p className={mutedSmallClasses}>
        Phone numbers, links and emails are blocked. Keep the deal here so your payment stays protected.
      </p>
    </section>
  );
}