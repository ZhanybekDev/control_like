import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui";
import { useInstagramModalStore } from "@/shared/store";
import { InstagramConnectionBody } from "./instagram-connection-body";
import { InstagramConnectionDialog } from "./instagram-connection-dialog";

const ADMIN = sessionFixture({ isSuperuser: true });
const EMPLOYEE = sessionFixture();

const GRAPH_STATUS = {
  configured: true,
  userId: "1784",
  username: "ssi.gp.kg",
  tokenRefreshedAt: "2026-11-01T04:00:00.000Z",
  tokenExpiresAt: null,
  lastSyncAt: null,
  lastError: null,
  refreshError: null,
};

// jsdom без EventSource, а вкладка «Автовход» подписывается на поток входа.
class FakeEventSource {
  onmessage: unknown = null;
  onerror: unknown = null;
  close() {}
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function stubBackend(session: unknown, graphStatus: unknown = GRAPH_STATUS) {
  const urls: string[] = [];
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.endsWith("/auth/me")) return json(session);
      if (url.endsWith("/instagram/graph/status")) return json(graphStatus);
      if (url.endsWith("/instagram/credentials"))
        return json({ username: "bot", hasPassword: true, hasTotp: true });
      return json({ status: "ok", username: "bot" });
    }),
  );
  return urls;
}

// Тело живёт внутри диалога плитки на дашборде; диалог подключения смонтирован
// рядом — как в AppLayout.
function renderDashboardTile() {
  renderWithProviders(
    <>
      <Dialog defaultOpen>
        <DialogContent>
          <DialogTitle>Instagram</DialogTitle>
          <InstagramConnectionBody />
        </DialogContent>
      </Dialog>
      <InstagramConnectionDialog />
    </>,
  );
}

describe("InstagramConnectionBody", () => {
  beforeEach(() => {
    useInstagramModalStore.setState({ open: false, tab: "auto" });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("should_show_the_official_api_status_to_an_admin", async () => {
    stubBackend(ADMIN);
    renderDashboardTile();

    expect(
      await screen.findByText(/Официальный API подключён — @ssi\.gp\.kg/),
    ).toBeInTheDocument();
  });

  it("should_warn_the_admin_about_a_failed_token_refresh", async () => {
    stubBackend(ADMIN, { ...GRAPH_STATUS, refreshError: "Session has expired" });
    renderDashboardTile();

    expect(
      await screen.findByText(/Продление токена не удалось: Session has expired/),
    ).toBeInTheDocument();
  });

  it("should_open_the_connection_dialog_on_the_official_api_tab", async () => {
    stubBackend(ADMIN);
    renderDashboardTile();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", { name: /Подключить \/ обновить токен/ }),
    );

    expect(
      await screen.findByRole("tab", { name: "Официальный API" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByLabelText("Токен доступа")).toBeInTheDocument();
  });

  // Обработчики протухших cookie открывают диалог без вкладки — им нужен
  // автовход, а не вкладка, оставшаяся с прошлого раза.
  it("should_reopen_on_auto_login_when_opened_without_a_tab", async () => {
    stubBackend(ADMIN);
    renderDashboardTile();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: /Подключить \/ обновить токен/ }),
    );
    await screen.findByLabelText("Токен доступа");

    act(() => useInstagramModalStore.getState().setOpen(false));
    act(() => useInstagramModalStore.getState().setOpen(true));

    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Автовход" })).toHaveAttribute(
        "aria-selected",
        "true",
      ),
    );
  });

  // Лайки больше не проверяются: статус сессии говорит только о том, что на
  // ней держится сейчас.
  it("should_describe_the_active_session_without_likes", async () => {
    stubBackend(EMPLOYEE);
    renderDashboardTile();

    expect(
      await screen.findByText(
        "Сессия активна — @bot. Проверка подписок и сбор Reels работают.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/лайк/i)).not.toBeInTheDocument();
  });

  // Статус официального API закрыт правом — сотрудник получил бы 403.
  it("should_not_request_the_official_api_status_for_an_employee", async () => {
    const urls = stubBackend(EMPLOYEE);
    renderDashboardTile();

    expect(await screen.findByText(/Сессия активна/)).toBeInTheDocument();
    expect(screen.queryByText(/Официальный API/)).not.toBeInTheDocument();
    expect(urls.some((url) => url.includes("/instagram/graph/"))).toBe(false);
  });
});
