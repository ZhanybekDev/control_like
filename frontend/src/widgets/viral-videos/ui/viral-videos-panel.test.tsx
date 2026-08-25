import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { ViralVideosPanel } from "./viral-videos-panel";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const completedTask = {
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
};

const video = (over: Record<string, unknown>) => ({
  id: 1,
  taskId: 1,
  videoId: "v1",
  shortcode: "ABC",
  previewUrl: null,
  author: "creator",
  description: "reel",
  url: "https://www.instagram.com/reel/ABC/",
  publishedAt: "2026-07-19T10:00:00.000Z",
  views: "900000",
  likes: "50000",
  comments: "1200",
  viralScore: 8000,
  isViral: true,
  isAd: false,
  isKyrgyzstan: true,
  createdAt: "2026-07-20T10:00:00.000Z",
  ...over,
});

function stubFetch(tasks: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/scraper/tasks")) return jsonResponse(tasks);
      if (/\/scraper\/tasks\/\d+$/.test(url)) return jsonResponse(completedTask);
      if (url.includes("/scraper/videos"))
        return jsonResponse([
          video({ id: 1, author: "topcreator", viralScore: 9000 }),
          video({ id: 2, author: "second", viralScore: 3000 }),
        ]);
      return jsonResponse({}, 404);
    }),
  );
}

describe("ViralVideosPanel", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_render_the_create_form_and_the_videos_of_a_completed_task", async () => {
    stubFetch([completedTask]);
    renderWithProviders(<ViralVideosPanel />);

    expect(
      await screen.findByRole("button", { name: /Найти виральные видео/ }),
    ).toBeInTheDocument();
    expect(await screen.findByText("#bishkek")).toBeInTheDocument();
    expect(await screen.findByText("@topcreator")).toBeInTheDocument();
    expect(screen.getByText("@second")).toBeInTheDocument();
  });

  it("should_prompt_to_start_a_collection_when_there_are_no_tasks", async () => {
    stubFetch([]);
    renderWithProviders(<ViralVideosPanel />);

    expect(await screen.findByText(/Запустите сбор по хештегу/)).toBeInTheDocument();
  });

  it("should_show_the_error_when_the_task_list_fails_to_load", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Сервис недоступен" }, 500)),
    );
    renderWithProviders(<ViralVideosPanel />);

    expect(await screen.findByText(/Сервис недоступен/)).toBeInTheDocument();
    expect(screen.queryByText(/Запустите сбор по хештегу/)).not.toBeInTheDocument();
  });
});
