import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { ConnectTelegramButton } from "./connect-telegram-button";

function stubBot(link: string | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ link }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
}

describe("ConnectTelegramButton", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_link_to_the_bot_reported_by_the_server", async () => {
    stubBot("https://t.me/ssi_gp_kg_bot");
    renderWithProviders(<ConnectTelegramButton />);

    const link = await screen.findByRole("link", { name: /Открыть бота/ });
    expect(link).toHaveAttribute("href", "https://t.me/ssi_gp_kg_bot");
    // Открывается новой вкладкой: приложение из-под пользователя не уезжает.
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("should_use_the_given_label", async () => {
    stubBot("https://t.me/ssi_gp_kg_bot");
    renderWithProviders(<ConnectTelegramButton label="Подключить" />);

    expect(await screen.findByRole("link", { name: /Подключить/ })).toBeInTheDocument();
  });

  // Вести на `t.me/undefined` хуже, чем не показывать кнопку вовсе.
  it("should_render_nothing_when_the_bot_is_not_configured", async () => {
    stubBot(null);
    const { container } = renderWithProviders(<ConnectTelegramButton />);

    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });
});
