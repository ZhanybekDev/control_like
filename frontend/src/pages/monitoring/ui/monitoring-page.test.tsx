import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { useInstagramModalStore } from "@/shared/store";
import { MonitoringPage } from "./monitoring-page";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const PROFILE = {
  configured: true,
  username: "ssi.gp.kg",
  name: "ССИ",
  followersCount: 1520,
  followsCount: 12,
  mediaCount: 340,
  hasPicture: false,
  fetchedAt: "2026-11-10T05:00:00.000Z",
};

const NOT_CONFIGURED = {
  configured: false,
  username: null,
  name: null,
  followersCount: null,
  followsCount: null,
  mediaCount: null,
  hasPicture: false,
  fetchedAt: null,
};

const POST = {
  id: 7,
  shortcode: "ABC",
  postUrl: "https://www.instagram.com/p/ABC/",
  mediaType: "post",
  caption: "Пост компании",
  hasThumbnail: false,
  commentCount: 3,
  commentsCheckedAt: null,
};

function stubApi({
  profile = PROFILE as unknown,
  profileStatus = 200,
  permissions = ["monitoring.view"],
  cookieStatus = "ok",
}: {
  profile?: unknown;
  profileStatus?: number;
  permissions?: string[];
  cookieStatus?: string;
} = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) return jsonResponse(sessionFixture({ permissions }));
      if (url.endsWith("/instagram/status"))
        return jsonResponse({ status: cookieStatus, username: "ssi.gp.kg" });
      if (url.endsWith("/instagram/graph/profile")) return jsonResponse(profile, profileStatus);
      if (url.endsWith("/accounts"))
        return jsonResponse([{ id: 1, username: "a", fullName: "А", isActive: true }]);
      if (url.endsWith("/monitoring")) return jsonResponse([POST]);
      return jsonResponse({}, 404);
    }),
  );
}

const ADMIN = ["monitoring.view", "monitoring.manage"];

describe("MonitoringPage", () => {
  beforeEach(() => useInstagramModalStore.setState({ open: false, tab: "auto" }));
  afterEach(() => vi.unstubAllGlobals());

  it("показывает шапку профиля компании со счётчиками", async () => {
    stubApi();
    renderWithProviders(<MonitoringPage />);

    expect(await screen.findByRole("heading", { name: "@ssi.gp.kg" })).toBeInTheDocument();
    expect(screen.getByText("ССИ")).toBeInTheDocument();
    expect(screen.getByText("340")).toBeInTheDocument();
    expect(screen.getByText("публикаций")).toBeInTheDocument();
    expect(screen.getByText(/^1\s520$/)).toBeInTheDocument();
    expect(screen.getByText("подписчиков")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("подписок")).toBeInTheDocument();
  });

  it("показывает посты прямо на странице, без модального окна", async () => {
    stubApi();
    renderWithProviders(<MonitoringPage />);

    expect(await screen.findByText("Пост компании")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  // Виральные видео и сбор на дни рождения со страницы убраны.
  it("не показывает виральные видео и сбор на дни рождения", async () => {
    stubApi();
    renderWithProviders(<MonitoringPage />);

    await screen.findByRole("heading", { name: "@ssi.gp.kg" });
    expect(screen.queryByText(/Виральные видео/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Сбор на дни рождения/)).not.toBeInTheDocument();
  });

  it("без токена объясняет, что API не подключён, и предлагает подключить админу", async () => {
    stubApi({ profile: NOT_CONFIGURED, permissions: ADMIN });
    renderWithProviders(<MonitoringPage />);

    expect(
      await screen.findByText(/Официальный API Instagram не подключён/),
    ).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Подключить/ })).toBeInTheDocument();
  });

  it("не предлагает подключение тому, у кого нет права управлять мониторингом", async () => {
    stubApi({ profile: NOT_CONFIGURED });
    renderWithProviders(<MonitoringPage />);

    await screen.findByText(/Официальный API Instagram не подключён/);
    expect(screen.queryByRole("button", { name: /^Подключить/ })).not.toBeInTheDocument();
  });

  it("показывает ошибку Instagram API вместо пустой шапки", async () => {
    stubApi({
      profile: { message: "Токен Instagram API недействителен: expired" },
      profileStatus: 503,
    });
    renderWithProviders(<MonitoringPage />);

    expect(await screen.findByText(/Токен Instagram API недействителен/)).toBeInTheDocument();
  });

  // Кнопка подключения одна — под никнеймом; в заголовке страницы её больше нет.
  it("даёт админу одну кнопку подключения рядом с аватаром", async () => {
    stubApi({ permissions: ADMIN });
    renderWithProviders(<MonitoringPage />);
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "@ssi.gp.kg" });
    const buttons = await screen.findAllByRole("button", { name: /Подключ/ });
    expect(buttons).toHaveLength(1);

    await user.click(buttons[0]);

    expect(useInstagramModalStore.getState()).toMatchObject({ open: true, tab: "graph" });
  });

  // Протухла cookie-сессия при живом API — чинить надо автовход.
  it("при протухшей cookie-сессии открывает подключение на автовходе", async () => {
    stubApi({ permissions: ADMIN, cookieStatus: "expired" });
    renderWithProviders(<MonitoringPage />);
    const user = userEvent.setup();

    await screen.findByRole("img", { name: /истек/i });
    await user.click(screen.getByRole("button", { name: /Подключение/ }));

    expect(useInstagramModalStore.getState()).toMatchObject({ open: true, tab: "auto" });
  });

  it("не показывает кнопку подключения сотруднику без права управлять", async () => {
    stubApi();
    renderWithProviders(<MonitoringPage />);

    await screen.findByRole("heading", { name: "@ssi.gp.kg" });
    expect(screen.queryByRole("button", { name: /Подключ/ })).not.toBeInTheDocument();
  });

  it("открывает проверку подписок сотрудников из шапки профиля", async () => {
    stubApi();
    renderWithProviders(<MonitoringPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /Подписки сотрудников/ }));

    expect(
      await screen.findByRole("dialog", { name: "Подписки сотрудников" }),
    ).toBeInTheDocument();
  });
});
