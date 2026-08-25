import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { MonitoringPage } from "./monitoring-page";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const task = (over: Record<string, unknown>) => ({
  id: 1,
  hotWord: "bishkek",
  status: "completed",
  totalVideos: 2,
  processedVideos: 2,
  progress: 100,
  platform: "instagram",
  error: null,
  lastRunAt: "2026-07-20T10:00:00.000Z",
  createdAt: "2026-07-20T10:00:00.000Z",
  updatedAt: "2026-07-20T10:00:00.000Z",
  ...over,
});

// The page mounts four tiles at once; every tile's query needs an answer so the
// scraper tile isn't asserted against a page still stuck in loading.
function stubFetch(tasks: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/instagram/status")) return jsonResponse({ status: "ok" });
      if (url.endsWith("/accounts")) return jsonResponse([]);
      if (url.endsWith("/monitoring")) return jsonResponse([]);
      if (url.endsWith("/scraper/tasks")) return jsonResponse(tasks);
      if (/\/scraper\/tasks\/\d+$/.test(url)) return jsonResponse(tasks[0]);
      if (url.includes("/scraper/videos")) return jsonResponse([]);
      return jsonResponse({}, 404);
    }),
  );
}

describe("MonitoringPage — виральные видео tile", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_show_the_collection_count_when_nothing_is_running", async () => {
    stubFetch([task({}), task({ id: 2, hotWord: "osh" })]);
    renderWithProviders(<MonitoringPage />);

    expect(await screen.findByText("сборов")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.queryByText(/идёт сбор/)).not.toBeInTheDocument();
  });

  it("should_show_progress_of_the_single_running_collection", async () => {
    stubFetch([task({ status: "running", progress: 42 })]);
    renderWithProviders(<MonitoringPage />);

    expect(await screen.findByText("идёт сбор · 42%")).toBeInTheDocument();
    expect(screen.queryByText("сборов")).not.toBeInTheDocument();
  });

  it("should_count_running_collections_instead_of_showing_one_progress", async () => {
    stubFetch([
      task({ status: "running", progress: 42 }),
      task({ id: 2, hotWord: "osh", status: "pending", progress: 0 }),
    ]);
    renderWithProviders(<MonitoringPage />);

    expect(await screen.findByText("идёт сбор · 2")).toBeInTheDocument();
  });

  it("should_flag_an_error_instead_of_reporting_zero_collections", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/scraper/tasks")
          ? jsonResponse({ message: "Сервис недоступен" }, 500)
          : jsonResponse([]),
      ),
    );
    renderWithProviders(<MonitoringPage />);

    expect(await screen.findByText("Ошибка")).toBeInTheDocument();
    expect(screen.queryByText("сборов")).not.toBeInTheDocument();
  });

  it("should_open_the_scraper_panel_in_a_modal_on_click", async () => {
    stubFetch([]);
    renderWithProviders(<MonitoringPage />);

    await userEvent.click(await screen.findByRole("button", { name: /Виральные видео/ }));

    const dialog = await screen.findByRole("dialog");
    expect(
      await screen.findByRole("button", { name: /Найти виральные видео/ }),
    ).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Поиск виральных Reels");
  });
});
