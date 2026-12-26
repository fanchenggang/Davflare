import { transferBatch } from "../../../functions/webdav/transferBatch";

async function* entries() {
  for (let i = 0; i < 10001; i++) yield i;
}

test("a large directory has bounded concurrency including the tail", async () => {
  let active = 0, peak = 0, done = 0;
  await transferBatch(entries(), async () => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    --active;
    ++done;
  });
  expect(peak).toBe(4);
  expect(done).toBe(10001);
});

test("a failed batch drains all active writes before returning the first error", async () => {
  const completed: number[] = [];
  await expect(transferBatch(entries(), async index => {
    if (index === 2) throw Error("quota");
    await new Promise(resolve => setTimeout(resolve, 5));
    completed.push(index);
  })).rejects.toThrow("quota");
  expect(completed.sort()).toEqual([0, 1, 3]);
});
