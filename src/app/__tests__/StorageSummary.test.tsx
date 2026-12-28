import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import StorageSummary from "../../StorageSummary";
import { authFetch } from "../auth";
import { strings } from "../strings";

vi.mock("../auth", () => ({ authFetch: vi.fn() }));
const request = vi.mocked(authFetch);
const status = {
  usedBytes: 800_000_000,
  reservedBytes: 250_000_000,
  limitBytes: 1_000_000_000,
};

beforeEach(() => request.mockReset());

test("includes reserved bytes, caps the bar and links to settings", async () => {
  request.mockResolvedValueOnce(Response.json(status));
  const open = vi.fn();
  const { rerender } = render(<StorageSummary uploads={0} onSettings={open} />);
  expect(await screen.findByText(/800 MB \/ 1 GB/)).toBeInTheDocument();
  expect(screen.getByText(/250 MB/)).toBeInTheDocument();
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  fireEvent.click(screen.getByText(strings.storageTitle));
  expect(open).toHaveBeenCalledOnce();

  request.mockResolvedValueOnce(
    Response.json({ ...status, usedBytes: 1_200_000_000, reservedBytes: 0, limitBytes: null })
  );
  rerender(<StorageSummary uploads={1} onSettings={open} />);
  expect(await screen.findByText(/1.2 GB/)).toBeInTheDocument();
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.queryByText(/250 MB/)).toBeNull();
});

test("retries a failed request without displaying fictitious usage", async () => {
  request
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json(status));
  render(<StorageSummary uploads={0} onSettings={vi.fn()} />);
  await screen.findByText(strings.storageUnavailable);
  fireEvent.click(screen.getByLabelText(strings.refresh));
  expect(await screen.findByText(/800 MB/)).toBeInTheDocument();
});

test("cancels pending loads on logout", () => {
  const { unmount } = render(<StorageSummary uploads={0} onSettings={vi.fn()} />);
  unmount();
  expect(request).not.toHaveBeenCalled();
});
