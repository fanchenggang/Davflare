// Bound both live I/O and queued objects. A failed batch drains before the
// handler returns so that a caller can safely inspect partially moved files.
export async function transferBatch<T>(
  entries: AsyncIterable<T>,
  transfer: (entry: T) => Promise<void>,
) {
  const batch: T[] = [];
  async function flush() {
    const results = await Promise.allSettled(batch.map(transfer));
    batch.length = 0;
    for (const result of results) if (result.status === "rejected") throw result.reason;
  }
  for await (const entry of entries) {
    batch.push(entry);
    if (batch.length === 4) await flush();
  }
  if (batch.length) await flush();
}
