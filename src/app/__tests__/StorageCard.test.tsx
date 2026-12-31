import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import StorageCard from "../../StorageCard";
import { authFetch } from "../auth";
import { setLang, strings } from "../strings";

vi.mock("../auth", () => ({ authFetch: vi.fn() }));
const initial = { usedBytes: 900_000_000, reservedBytes: 10_000_000, limitBytes: 1_000_000_000, pendingOperations: 0, failedOperations: 0, incompleteUploads: 0 };
const fetchMock = vi.mocked(authFetch);

beforeEach(() => {
  vi.resetAllMocks();
  setLang("en");
  fetchMock.mockImplementation(async (_input, init) => {
    const patch = init?.body ? JSON.parse(String(init.body)) : {};
    return new Response(JSON.stringify({ ...initial, ...patch }));
  });
});

test("shows occupied capacity and warning, saves GB as bytes and clears the limit", async () => {
  render(<StorageCard />);
  const input = await screen.findByLabelText(strings.storageLimit);
  await waitFor(() => expect(input).toHaveValue(1));
  expect(screen.getByText(strings.storageWarning)).toBeInTheDocument();
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "91");
  fireEvent.change(input, { target: { value: "9.5" } });
  fireEvent.click(screen.getByRole("button", { name: strings.save }));
  await screen.findByText(strings.storageSaved);
  expect(JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body))).toEqual({ limitBytes: 9_500_000_000 });
  fireEvent.change(input, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: strings.save }));
  await waitFor(() => expect(JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body))).toEqual({ limitBytes: null }));
});

test("rejects non-positive limits and can refresh/recount", async () => {
  render(<StorageCard />);
  const input = screen.getByLabelText(strings.storageLimit);
  await waitFor(() => expect(input).toHaveValue(1));
  fireEvent.change(input, { target: { value: "0" } });
  expect(screen.getByRole("button", { name: strings.save })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: strings.refresh }));
  await waitFor(() => expect(input).toHaveValue(1));
  fireEvent.click(screen.getByRole("button", { name: strings.storageRecount }));
  await waitFor(() => expect(JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body))).toEqual({ action: "recount" }));
});

test("a load failure is visible and retry remains available", async () => {
  fetchMock.mockResolvedValueOnce(new Response("Storage unavailable", { status: 503 }));
  render(<StorageCard />);
  await screen.findByText("Storage unavailable");
  expect(screen.getByRole("button", { name: strings.save })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: strings.refresh }));
  await waitFor(() => expect(screen.getByRole("button", { name: strings.save })).toBeEnabled());
});

test("recovery asks before cancelling uploads and is blocked while a write is active", async () => {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ ...initial, pendingOperations: 1, failedOperations: 1, incompleteUploads: 1 })));
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(<StorageCard />);
  const recover = await screen.findByRole("button", { name: strings.storageRecover });
  fireEvent.click(recover);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  confirm.mockReturnValue(true);
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ...initial, pendingOperations: 1, failedOperations: 0, incompleteUploads: 1 })));
  fireEvent.click(recover);
  await waitFor(() => expect(recover).toBeDisabled());
  expect(JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body))).toEqual({ action: "recover" });
  confirm.mockRestore();
});

test("keeps pure R2 free of index controls and resumes a D1 rebuild without discarding quota edits", async () => {
  const view = render(<StorageCard />);
  await screen.findByDisplayValue("1");
  expect(screen.queryByText(strings.fileIndexRebuild)).not.toBeInTheDocument();
  view.unmount();
  const status = (phase: string) => Response.json({ ...initial, fileIndex: { phase, scanned: 42 } });
  fetchMock.mockResolvedValueOnce(status("ready")).mockResolvedValueOnce(status("building"))
    .mockResolvedValueOnce(status("ready"));
  render(<StorageCard />);
  const button = await screen.findByRole("button", { name: strings.fileIndexRebuild });
  fireEvent.change(screen.getByLabelText(strings.storageLimit), { target: { value: "3" } });
  fireEvent.click(button);
  await screen.findByText(new RegExp(strings.fileIndexBuilding));
  expect(JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body))).toEqual({ action: "rebuildIndex" });
  await screen.findByText(strings.fileIndexReady);
  expect(screen.getByLabelText(strings.storageLimit)).toHaveValue(3);
});

test("shows R2 fallback and allows retry when D1 is unavailable", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ ...initial, fileIndex: { phase: "unavailable", scanned: 0 } }))
    .mockResolvedValueOnce(Response.json({ ...initial, fileIndex: { phase: "ready", scanned: 2 } }));
  render(<StorageCard />);
  await screen.findByText(strings.fileIndexUnavailable);
  fireEvent.click(screen.getAllByRole("button", { name: strings.refresh }).at(-1)!);
  await screen.findByText(strings.fileIndexReady);
});
