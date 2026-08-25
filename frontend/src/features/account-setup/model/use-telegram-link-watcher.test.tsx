import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTelegramLinkWatcher } from "./use-telegram-link-watcher";

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { wrapper, invalidate };
}

describe("useTelegramLinkWatcher", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("should_ask_nothing_while_it_is_disabled", async () => {
    const { wrapper, invalidate } = setup();
    renderHook(() => useTelegramLinkWatcher(false), { wrapper });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("should_check_briskly_while_the_employee_is_still_at_the_bot", async () => {
    const { wrapper, invalidate } = setup();
    renderHook(() => useTelegramLinkWatcher(true), { wrapper });

    await vi.advanceTimersByTimeAsync(3000);
    expect(invalidate).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  // Окно закрыть нельзя, поэтому у того, кто Telegram так и не привязал, опрос
  // шёл бы в прежнем темпе до закрытия вкладки.
  it("should_slow_down_after_the_first_minute", async () => {
    const { wrapper, invalidate } = setup();
    renderHook(() => useTelegramLinkWatcher(true), { wrapper });

    await vi.advanceTimersByTimeAsync(3000 * 20);
    expect(invalidate).toHaveBeenCalledTimes(20);

    // Ещё один «быстрый» интервал больше ничего не приносит…
    await vi.advanceTimersByTimeAsync(3000);
    expect(invalidate).toHaveBeenCalledTimes(20);
    // …а «терпеливый» — приносит.
    await vi.advanceTimersByTimeAsync(12_000);
    expect(invalidate).toHaveBeenCalledTimes(21);
  });

  it("should_stop_when_the_link_arrives", async () => {
    const { wrapper, invalidate } = setup();
    const { rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useTelegramLinkWatcher(enabled),
      { wrapper, initialProps: { enabled: true } },
    );

    await vi.advanceTimersByTimeAsync(3000);
    expect(invalidate).toHaveBeenCalledTimes(1);

    rerender({ enabled: false });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});
