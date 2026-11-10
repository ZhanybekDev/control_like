import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { MonitoredPosts } from "./monitored-posts";

const ADMIN = sessionFixture({ isSuperuser: true });

const POST = {
  shortcode: "ABC",
  postUrl: "https://www.instagram.com/p/ABC/",
  hasThumbnail: false,
  commentCount: 0,
  commentsCheckedAt: null,
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function stubSync(result: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) return json(ADMIN);
      if (url.endsWith("/monitoring/sync") && init?.method === "POST")
        return json(result);
      return json([]);
    }),
  );
}

describe("MonitoredPosts", () => {
  afterEach(() => vi.unstubAllGlobals());

  // Посты и Reels — одна общая лента в порядке сервера, без вкладок; Reels
  // отличает значок на карточке.
  it("shows posts and reels together in one list, newest first", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/auth/me")) return json(ADMIN);
        if (url.endsWith("/monitoring"))
          return json([
            { ...POST, id: 3, caption: "Свежий reel", mediaType: "reel" },
            { ...POST, id: 2, caption: "Пост вчера", mediaType: "post" },
            { ...POST, id: 1, caption: "Старый reel", mediaType: "reel" },
          ]);
        return json([]);
      }),
    );
    renderWithProviders(<MonitoredPosts />);

    await screen.findByText("Свежий reel");
    const captions = screen
      .getAllByText(/^(Свежий reel|Пост вчера|Старый reel)$/)
      .map((node) => node.textContent);
    expect(captions).toEqual(["Свежий reel", "Пост вчера", "Старый reel"]);
    expect(screen.getAllByRole("img", { name: "Reels" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Посты/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Reels/ })).not.toBeInTheDocument();
  });

  it("reports the sync result", async () => {
    stubSync({ imported: 2, skipped: 23, seen: 25, failed: 0 });
    renderWithProviders(<MonitoredPosts />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /Обновить из Instagram/ }));

    expect(
      await screen.findByText("Добавлено 2 новых поста, уже отслеживались 23 из 25."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/не обновились/)).not.toBeInTheDocument();
  });

  // Частичный успех не должен выглядеть полным.
  it("warns about posts whose comments were not refreshed", async () => {
    stubSync({ imported: 0, skipped: 25, seen: 25, failed: 1 });
    renderWithProviders(<MonitoredPosts />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /Обновить из Instagram/ }));

    expect(
      await screen.findByText(/Комментарии не обновились у 1 поста/),
    ).toBeInTheDocument();
  });
});
