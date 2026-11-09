import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { InstagramGraphForm } from "./instagram-graph-form";

const TOKEN = "IGAA-long-lived-token-0001";

const CONNECTED = {
  configured: true,
  userId: "1784",
  username: "ssi.gp.kg",
  tokenRefreshedAt: "2026-11-01T04:00:00.000Z",
  tokenExpiresAt: null,
  lastSyncAt: "2026-11-08T06:15:00.000Z",
  lastError: null,
  refreshError: null,
};

const EMPTY = {
  configured: false,
  userId: null,
  username: null,
  tokenRefreshedAt: null,
  tokenExpiresAt: null,
  lastSyncAt: null,
  lastError: null,
  refreshError: null,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubFetch(
  status: unknown,
  onPut: (body: unknown) => Response = () => json(CONNECTED),
) {
  const sent: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body: unknown = JSON.parse(String(init.body));
        sent.push(body);
        return onPut(body);
      }
      return json(status);
    }),
  );
  return sent;
}

describe("InstagramGraphForm", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_show_the_connected_account_and_its_status", async () => {
    stubFetch({ ...CONNECTED, lastError: "Комментарии не обновлены у постов: 1" });
    renderWithProviders(<InstagramGraphForm enabled />);

    expect(await screen.findByText("Подключён аккаунт @ssi.gp.kg")).toBeInTheDocument();
    // Срок токена из App Dashboard неизвестен до первого продления.
    expect(screen.getByText(/станет известен после первого продления/)).toBeInTheDocument();
    expect(screen.getByText(/Последняя синхронизация: 08\.11\.2026/)).toBeInTheDocument();
    expect(screen.getByText(/Последняя ошибка: Комментарии не обновлены/)).toBeInTheDocument();
  });

  // Ошибка продления держится отдельно от ошибки опроса и видна, пока её не
  // уберёт успешное продление или новый токен.
  it("should_show_a_failed_token_refresh_separately", async () => {
    stubFetch({ ...CONNECTED, refreshError: "Invalid OAuth access token" });
    renderWithProviders(<InstagramGraphForm enabled />);

    expect(
      await screen.findByText(/Продление токена не удалось: Invalid OAuth access token/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Последняя ошибка/)).not.toBeInTheDocument();
  });

  it("should_say_when_the_first_refresh_will_happen", async () => {
    stubFetch(CONNECTED);
    renderWithProviders(<InstagramGraphForm enabled />);

    expect(
      await screen.findByText(/в ближайшую ночь, когда токену исполнятся сутки/),
    ).toBeInTheDocument();
  });

  it("should_show_the_expiry_once_the_token_was_refreshed", async () => {
    stubFetch({ ...CONNECTED, tokenExpiresAt: "2027-01-07T04:00:00.000Z" });
    renderWithProviders(<InstagramGraphForm enabled />);

    expect(await screen.findByText(/Токен действует до 07\.01\.2027/)).toBeInTheDocument();
  });

  it("should_say_when_no_token_is_set", async () => {
    stubFetch(EMPTY);
    renderWithProviders(<InstagramGraphForm enabled />);

    expect(await screen.findByText(/Токен не задан/)).toBeInTheDocument();
  });

  it("should_send_the_trimmed_token_and_clear_the_field", async () => {
    const sent = stubFetch(EMPTY);
    renderWithProviders(<InstagramGraphForm enabled />);

    const field = await screen.findByLabelText("Токен доступа");
    await userEvent.type(field, `  ${TOKEN}  `);
    await userEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    await waitFor(() => expect(sent).toEqual([{ token: TOKEN }]));
    expect(await screen.findByText("Токен сохранён.")).toBeInTheDocument();
    expect(field).toHaveValue("");
    // Ответ PUT — свежий статус, он сразу на экране.
    expect(screen.getByText("Подключён аккаунт @ssi.gp.kg")).toBeInTheDocument();
  });

  it("should_keep_save_disabled_for_a_too_short_token", async () => {
    stubFetch(EMPTY);
    renderWithProviders(<InstagramGraphForm enabled />);

    await userEvent.type(await screen.findByLabelText("Токен доступа"), "short");
    expect(screen.getByRole("button", { name: /Сохранить/ })).toBeDisabled();
  });

  it("should_show_why_the_token_was_rejected", async () => {
    stubFetch(EMPTY, () =>
      json(
        { message: "Токен выдан для @someone, а аккаунт компании — @ssi.gp.kg." },
        400,
      ),
    );
    renderWithProviders(<InstagramGraphForm enabled />);

    await userEvent.type(await screen.findByLabelText("Токен доступа"), TOKEN);
    await userEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    expect(await screen.findByText(/Токен выдан для @someone/)).toBeInTheDocument();
  });

  it("should_not_ask_the_server_while_disabled", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<InstagramGraphForm enabled={false} />);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
