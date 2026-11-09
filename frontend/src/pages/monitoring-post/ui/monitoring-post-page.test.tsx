import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { useInstagramModalStore } from "@/shared/store";
import { MonitoringPostPage } from "./monitoring-post-page";

vi.mock("react-router-dom", async (orig) => {
  const actual = await orig<typeof import("react-router-dom")>();
  return { ...actual, useParams: () => ({ id: "5" }) };
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const detail = {
  id: 5,
  shortcode: "ABC",
  postUrl: "https://www.instagram.com/p/ABC/",
  mediaType: "post",
  caption: null,
  hasThumbnail: false,
  commentCount: 1,
  commentsCheckedAt: "2026-06-18T09:15:00.000Z",
  checked: 3,
  comments: [
    {
      id: 3,
      username: "carol",
      fullName: null,
      text: "Отличный пост!",
      commentedAt: "2026-06-18T09:00:00.000Z",
    },
  ],
  // Список не прокомментировавших считает сервер — страница берёт его как есть.
  nonCommenters: [
    { id: 1, username: "alice", fullName: "Алиса Иванова" },
    { id: 2, username: "bob", fullName: "Борис Петров" },
    { id: 4, username: "dave", fullName: null },
  ],
};

// Страница мониторинга целиком под правом monitoring.*; сессия без него
// показала бы её в режиме чтения, и половина проверок здесь не имела бы смысла.
const SESSION = sessionFixture({
  role: "admin",
  roleName: "Администратор",
  isSuperuser: true,
});

function stubPost(post: unknown) {
  const fetchMock = vi.fn(async (url: string) => {
    if (String(url).endsWith("/auth/me")) return jsonResponse(SESSION);
    return jsonResponse(post);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("MonitoringPostPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useInstagramModalStore.setState({ open: false, tab: "auto" });
  });

  it("shows when the comments were last refreshed", async () => {
    stubPost(detail);
    renderWithProviders(<MonitoringPostPage />);

    // 09:15 UTC — 15:15 по Бишкеку.
    expect(
      await screen.findByText("Комментарии обновлены: 18.06, 15:15"),
    ).toBeInTheDocument();
  });

  // Страница — только про комментарии: ни таймлайна, ни карточки участников,
  // и история не запрашивается вовсе.
  it("shows only the comments and never requests the like history", async () => {
    const fetchMock = stubPost(detail);
    renderWithProviders(<MonitoringPostPage />);

    expect(
      await screen.findByRole("button", { name: /комментарии/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /участники/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/лайк/i)).not.toBeInTheDocument();
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.some((url) => url.includes("/history"))).toBe(false);
  });

  // Без активных аккаунтов сопоставлять комментарии не с кем — подсказка
  // вместо пустой страницы.
  it("hints to add users when there are no active accounts", async () => {
    stubPost({ ...detail, checked: 0, comments: [], nonCommenters: [] });
    renderWithProviders(<MonitoringPostPage />);

    expect(
      await screen.findByText(/Нет активных пользователей для проверки/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /комментарии/i }),
    ).not.toBeInTheDocument();
  });

  // Пустой снимок без проверки — «нет данных», а не «никто не написал».
  it("says comments were not checked yet instead of «0 of N»", async () => {
    stubPost({ ...detail, comments: [], commentsCheckedAt: null });
    renderWithProviders(<MonitoringPostPage />);

    expect(
      await screen.findByText(/Комментарии ещё не проверялись/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /комментарии/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/скопировать не оставивших комментарий/i),
    ).not.toBeInTheDocument();
  });

  it("opens comments in a modal with who commented and what they wrote", async () => {
    stubPost(detail);
    renderWithProviders(<MonitoringPostPage />);
    const user = userEvent.setup();

    // The comment is hidden until the comments modal is opened.
    const trigger = await screen.findByRole("button", { name: /комментарии/i });
    expect(trigger).toHaveTextContent("1 из 3");
    expect(screen.queryByText("Отличный пост!")).not.toBeInTheDocument();

    await user.click(trigger);

    expect(await screen.findByText("Отличный пост!")).toBeInTheDocument();
    expect(screen.getByText("@carol")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /кто оставил комментарий/i })).toBeInTheDocument();
  });

  it("copies the server's non-commenters as a numbered ФИО list, skipping accounts without a name", async () => {
    stubPost(detail);
    renderWithProviders(<MonitoringPostPage />);
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");

    await user.click(await screen.findByRole("button", { name: /комментарии/i }));

    // alice и bob с ФИО, у dave ФИО нет — в список два имени.
    const copyButton = await screen.findByRole("button", {
      name: /скопировать не оставивших комментарий \(2\)/i,
    });
    expect(screen.getByText(/1 без ФИО — не вошли в список/i)).toBeInTheDocument();

    await user.click(copyButton);

    expect(writeText).toHaveBeenCalledWith(
      [
        "Доброго дня, коллеги",
        "",
        "https://www.instagram.com/p/ABC/",
        "",
        "Просьба оставить комментарий под этим постом тем, кто не оставил:",
        "1) Алиса Иванова",
        "2) Борис Петров",
      ].join("\n"),
    );
    expect(await screen.findByRole("button", { name: /скопировано/i })).toBeInTheDocument();
  });

  // «Обновить данные» ходит только в официальный API: его ошибка — текст над
  // данными, а не диалог cookie-сессии.
  it("shows a refresh error as text and does not open the Instagram dialog", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).endsWith("/auth/me")) return jsonResponse(SESSION);
        if (String(url).endsWith("/monitoring/5/refresh") && init?.method === "POST") {
          return jsonResponse(
            {
              message: "Токен Instagram API не подключён",
              code: "INSTAGRAM_GRAPH_NOT_CONFIGURED",
              statusCode: 503,
            },
            503,
          );
        }
        return jsonResponse(detail);
      }),
    );
    renderWithProviders(<MonitoringPostPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /обновить данные/i }));

    expect(
      await screen.findByText("Токен Instagram API не подключён"),
    ).toBeInTheDocument();
    expect(useInstagramModalStore.getState().open).toBe(false);
  });

  // Охраняет удалённую ветку: раньше ответ с кодом протухшей cookie-сессии
  // открывал диалог cookie. Мониторинг больше не ходит в закрытое API, и
  // такой ответ — просто ошибка текстом.
  it("does not open the Instagram dialog even on an expired-session code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).endsWith("/auth/me")) return jsonResponse(SESSION);
        if (String(url).endsWith("/monitoring/5/refresh") && init?.method === "POST") {
          return jsonResponse(
            {
              message: "Сессия Instagram истекла",
              code: "INSTAGRAM_SESSION_EXPIRED",
              statusCode: 401,
            },
            401,
          );
        }
        return jsonResponse(detail);
      }),
    );
    renderWithProviders(<MonitoringPostPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /обновить данные/i }));

    expect(await screen.findByText("Сессия Instagram истекла")).toBeInTheDocument();
    expect(useInstagramModalStore.getState().open).toBe(false);
  });
});
