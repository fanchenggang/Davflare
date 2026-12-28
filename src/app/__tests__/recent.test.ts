import { vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

import {
  recentKey,
  clearRecent,
  loadRecent,
  pushRecent,
  useRecent,
} from "../recent";
import { clearStorage } from "../testUtils";

const scope = recentKey("https://one.example", "alice");
beforeEach(() => {
  clearStorage();
});

describe("recent / loadRecent", () => {
  test("空存储返回空数组", () => {
    expect(loadRecent(scope)).toEqual([]);
  });

  test("解析并过滤非法条目", () => {
    localStorage.setItem(
      scope,
      JSON.stringify([
        { key: "a.txt", name: "a.txt", isDir: false, at: 1 },
        { key: "b.txt", name: "b.txt", isDir: true, at: 2 },
        null,
        { key: 1, name: "bad" },
        "junk",
      ]),
    );
    expect(loadRecent(scope)).toEqual([
      { key: "a.txt", name: "a.txt", isDir: false, at: 1 },
      { key: "b.txt", name: "b.txt", isDir: true, at: 2 },
    ]);
  });

  test("损坏 JSON 返回空数组", () => {
    localStorage.setItem(scope, "{bad json");
    expect(loadRecent(scope)).toEqual([]);
  });

  test("最多 20 条", () => {
    const items = Array.from({ length: 25 }, (_, i) => ({
      key: `k${i}`,
      name: `n${i}`,
      isDir: false,
      at: i,
    }));
    localStorage.setItem(scope, JSON.stringify(items));
    expect(loadRecent(scope)).toHaveLength(20);
  });
});

describe("recent / pushRecent", () => {
  test("新条目插入头部并去重", () => {
    pushRecent(scope, { key: "a.txt", name: "a.txt", isDir: false });
    pushRecent(scope, { key: "b.txt", name: "b.txt", isDir: false });
    pushRecent(scope, { key: "a.txt", name: "a.txt", isDir: false });
    const items = loadRecent(scope);
    expect(items.map((i) => i.key)).toEqual(["a.txt", "b.txt"]);
    expect(items[0].at).toBeGreaterThan(0);
  });

  test("触发 window 事件", () => {
    const spy = vi.spyOn(window, "dispatchEvent");
    pushRecent(scope, { key: "a.txt", name: "a.txt", isDir: false });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("recent / useRecent", () => {
  test("storage 与自定义事件驱动更新", () => {
    const { result } = renderHook(() => useRecent(scope));
    expect(result.current).toEqual([]);

    act(() => {
      localStorage.setItem(
        scope,
        JSON.stringify([{ key: "a", name: "a", isDir: false, at: 1 }]),
      );
      window.dispatchEvent(new Event("storage"));
    });
    expect(result.current).toEqual([
      { key: "a", name: "a", isDir: false, at: 1 },
    ]);

    act(() => {
      localStorage.clear();
      window.dispatchEvent(new Event("flaredrive-recent"));
    });
    expect(result.current).toEqual([]);
  });
});

test("switching accounts or instances isolates paths and clear affects only the active scope", () => {
  const other = recentKey("https://one.example/", "bob");
  localStorage.setItem(
    "flaredrive.recent",
    JSON.stringify([{ key: "legacy", name: "legacy" }]),
  );
  pushRecent(scope, { key: "private", name: "private", isDir: true });
  expect(loadRecent(recentKey("https://two.example", "alice"))).toEqual([]);
  const hook = renderHook((key) => useRecent(key), { initialProps: scope });
  expect(hook.result.current).toHaveLength(1);
  hook.rerender(other);
  expect(hook.result.current).toEqual([]);
  act(() => pushRecent(other, { key: "docs", name: "docs", isDir: true }));
  act(() => clearRecent(other));
  expect(hook.result.current).toEqual([]);
  expect(loadRecent(scope)).toHaveLength(1);
});

import { removeRecent } from "../recent";
test("remove a missing item without dropping other activity", () => {
  pushRecent(scope, { key: "a", name: "A", isDir: true });
  pushRecent(scope, { key: "b", name: "B", isDir: false });
  removeRecent(scope, "a");
  expect(loadRecent(scope).map((x) => x.key)).toEqual(["b"]);
});
