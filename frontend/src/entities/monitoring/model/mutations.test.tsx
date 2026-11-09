import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { instagramKeys } from "@/entities/instagram";
import { monitoringKeys } from "./queries";
import {
  useAddMonitoredPost,
  useRefreshMonitoredPost,
  useSyncMonitoredPosts,
} from "./mutations";

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const invalidatedKeys = () =>
    invalidate.mock.calls.map(([filters]) => filters?.queryKey);
  return { wrapper, invalidatedKeys };
}

// Сбой Graph на комментариях: бэкенд уже записал пост и его метаданные, но
// отвечает ошибкой.
function failOnComments() {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            message: "Instagram API ограничил число запросов",
            code: "INSTAGRAM_GRAPH_RATE_LIMIT",
          }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        ),
    ),
  );
}

describe("monitoring mutations", () => {
  afterEach(() => vi.unstubAllGlobals());

  // Метаданные записаны до комментариев — без перечитывания страница
  // показывала бы старые данные до перезагрузки.
  it("should_refetch_the_post_and_the_list_after_a_failed_refresh", async () => {
    failOnComments();
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(() => useRefreshMonitoredPost(), { wrapper });

    result.current.mutate(5);

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(invalidatedKeys()).toEqual(
      expect.arrayContaining([
        monitoringKeys.detail(5),
        monitoringKeys.list(),
      ]),
    );
    // Истории лайков больше нет — и ключа для неё тоже.
    expect("history" in monitoringKeys).toBe(false);
  });

  // Пост вставлен до обхода комментариев: он уже в мониторинге, хотя ответ —
  // ошибка.
  it("should_refetch_the_list_after_a_failed_add", async () => {
    failOnComments();
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(() => useAddMonitoredPost(), { wrapper });

    result.current.mutate("https://www.instagram.com/p/ABC/");

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(invalidatedKeys()).toContainEqual(monitoringKeys.list());
  });

  // Прерванный прогон (лимит, токен, 504) уже мог добавить посты.
  it("should_refetch_the_list_after_a_failed_sync", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "Gateway Timeout" }), {
            status: 504,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(() => useSyncMonitoredPosts(), { wrapper });

    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(invalidatedKeys()).toContainEqual(monitoringKeys.list());
    expect(invalidatedKeys()).toContainEqual(instagramKeys.graphStatus());
  });

  // Прогон записал время и ошибку в статус официального API, а итог на экране
  // отправляет администратора именно туда.
  it("should_refetch_the_official_api_status_after_a_sync", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ imported: 0, skipped: 25, seen: 25, failed: 1 }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
    const { wrapper, invalidatedKeys } = setup();
    const { result } = renderHook(() => useSyncMonitoredPosts(), { wrapper });

    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidatedKeys()).toContainEqual(instagramKeys.graphStatus());
  });
});
