// WhatsApp can deliver several messages at once (e.g. 3 photos). Handling one person's messages in parallel would
// make them overwrite each other's draft, so each phone number gets its own queue. (One server process; for several
// servers use a shared lock or a job queue.)
const g = globalThis as unknown as { __waQueues?: Map<string, Promise<unknown>> };
const queues = (g.__waQueues ??= new Map<string, Promise<unknown>>());

export function enqueue(phone: string, task: () => Promise<void>): Promise<void> {
  const next = (queues.get(phone) ?? Promise.resolve())
    .then(task)
    .catch((err: unknown) => console.error('bot task failed', err)) as Promise<void>;
  queues.set(phone, next);
  void next.finally(() => { if (queues.get(phone) === next) queues.delete(phone); });
  return next;
}
