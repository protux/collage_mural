import { describe, expect, it, vi } from "vitest";
import { createStore } from "./state";

describe("createStore", () => {
  it("merges updates and notifies listeners with previous state", () => {
    const store = createStore({ a: 1, b: 2 });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.update({ a: 5 });
    expect(store.get()).toEqual({ a: 5, b: 2 });
    expect(listener).toHaveBeenCalledWith({ a: 5, b: 2 }, { a: 1, b: 2 });
    store.update((s) => ({ b: s.a + 1 }));
    expect(store.get().b).toBe(6);
    unsubscribe();
    store.update({ a: 0 });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
