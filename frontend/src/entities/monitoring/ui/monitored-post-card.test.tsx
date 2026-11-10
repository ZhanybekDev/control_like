import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { MonitoredPostCard } from "./monitored-post-card";
import type { MonitoredPostSummary } from "../model/types";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const post: MonitoredPostSummary = {
  id: 1,
  shortcode: "ABC",
  postUrl: "https://www.instagram.com/p/ABC/",
  mediaType: "post",
  caption: "Hello",
  // No thumbnail → the card renders a placeholder instead of fetching a blob.
  hasThumbnail: false,
  commentCount: 678,
  commentsCheckedAt: "2026-11-08T06:15:00.000Z",
};

// Separator-agnostic: ru-RU groups with a non-breaking space, so compare digits.
const digits = (el: HTMLElement): string => el.textContent?.replace(/\D/g, "") ?? "";

describe("MonitoredPostCard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the comment count without any like counter", async () => {
    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />);

    expect(digits(await screen.findByLabelText("Комментарии"))).toBe("678");
    expect(screen.queryByLabelText("Лайки")).not.toBeInTheDocument();
    expect(screen.queryByText(/лайк/i)).not.toBeInTheDocument();
  });

  // В общей ленте Reels отличается от поста с первого взгляда: своя (оранжевая)
  // карточка и значок «Reels»; у поста ни того, ни другого.
  it("marks a reel with its own card style and badge, unlike a post", async () => {
    const { container, rerender } = renderWithProviders(
      <MonitoredPostCard post={post} onDelete={vi.fn()} />,
    );
    await screen.findByLabelText("Комментарии");
    const card = () => container.querySelector('[data-slot="card"]');
    expect(card()).toHaveAttribute("data-media-type", "post");
    expect(card()?.className).not.toMatch(/orange/);
    expect(screen.queryByRole("img", { name: "Reels" })).not.toBeInTheDocument();

    rerender(<MonitoredPostCard post={{ ...post, mediaType: "reel" }} onDelete={vi.fn()} />);

    expect(card()).toHaveAttribute("data-media-type", "reel");
    expect(card()?.className).toMatch(/orange/);
    expect(screen.getByRole("img", { name: "Reels" })).toBeInTheDocument();
  });

  // Время — последнего снимка комментариев (крон каждые 15 минут), в часовом
  // поясе Бишкека.
  it("shows when the comments were last checked", async () => {
    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />);

    expect(
      await screen.findByText("Комментарии обновлены: 08.11, 12:15"),
    ).toBeInTheDocument();
  });

  it("shows no check time while the comments were never checked", async () => {
    renderWithProviders(
      <MonitoredPostCard post={{ ...post, commentsCheckedAt: null }} onDelete={vi.fn()} />,
    );

    expect(await screen.findByLabelText("Комментарии")).toBeInTheDocument();
    expect(screen.queryByText(/Комментарии обновлены/)).not.toBeInTheDocument();
  });

  // Единственное напоминание на карточке — о комментарии.
  it("offers only the comment reminder", () => {
    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />);

    expect(
      screen.queryByRole("button", { name: /отправить напоминание/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /напомнить о комментарии/i }),
    ).toBeInTheDocument();
  });

  it("reminds only the people who have not commented", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({ status: "sent", recipients: 2, failed: 0, unreachable: 0 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /напомнить о комментарии/i }));

    expect(await screen.findByText(/Отправлено: 2/)).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/monitoring/1/remind-comments");
    expect(init?.method).toBe("POST");
  });

  // Пока проверки не было, «не комментировал» истинно для всех — сервер
  // отказывает, и карточка обязана объяснить, что делать дальше.
  it("explains that the post must be refreshed before reminding", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => jsonResponse({ status: "never-checked" })),
    );

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /напомнить о комментарии/i }));

    expect(await screen.findByText(/Пост ещё не проверялся/i)).toBeInTheDocument();
  });

  it("reports that everyone has already commented", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => jsonResponse({ status: "everyone-commented" })),
    );

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /напомнить о комментарии/i }));

    expect(
      await screen.findByText("Все прокомментировали — напоминать некому."),
    ).toBeInTheDocument();
  });

  // Отправили, но часть людей недосягаема — это не чистый успех.
  it("reports non-commenters that have no bot chat", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        jsonResponse({
          status: "sent",
          recipients: 2,
          failed: 0,
          unreachable: 3,
        }),
      ),
    );

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /напомнить о комментарии/i }));

    expect(await screen.findByText(/без чата с ботом: 3/)).toBeInTheDocument();
  });

  // 429 от Telegram уходит в failed, а не в исключение: без этой строки
  // «Отправлено: 2» из четырёх читалось бы как полный успех.
  it("reports undelivered comment reminders", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        jsonResponse({
          status: "sent",
          recipients: 2,
          failed: 2,
          unreachable: 0,
        }),
      ),
    );

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /напомнить о комментарии/i }));

    expect(await screen.findByText(/не доставлено: 2/)).toBeInTheDocument();
  });

  it("does not send the comment reminder when the confirmation is dismissed", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const fetchMock = vi.fn(async () => jsonResponse({ status: "sent" }));
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<MonitoredPostCard post={post} onDelete={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /напомнить о комментарии/i }));

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
