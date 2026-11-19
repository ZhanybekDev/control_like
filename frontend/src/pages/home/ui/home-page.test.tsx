import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { HomePage } from "./home-page";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

/** `/kpd/me` и `/video-reports/me` — по способу сдачи КПД; сессия; остальное — пустые списки. */
function stubApi(mode: "text" | "video"): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = new URL(String(url), "http://localhost").pathname;
      if (path.endsWith("/kpd/me")) {
        return jsonResponse({
          day: "2026-11-18",
          report: null,
          reportFormat: "text",
          editedByAdmin: false,
          mode,
        });
      }
      if (path.endsWith("/auth/me")) return jsonResponse(sessionFixture());
      if (path.endsWith("/video-reports/me")) {
        return jsonResponse({ day: "2026-11-18", target: 5, reports: [] });
      }
      return jsonResponse([]);
    }),
  );
}

describe("HomePage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_render_the_birthday_carousel", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    renderWithProviders(<HomePage />);

    expect(screen.getByRole("heading", { level: 1, name: "Главная" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Дни рождения коллег" })).toBeInTheDocument();
  });

  // Судисполнитель сдаёт КПД видео: вместо поля для текста — счёт выездов.
  it("should_show_the_trip_card_to_a_bailiff", async () => {
    stubApi("video");
    renderWithProviders(<HomePage />);

    expect(await screen.findByText("Выезды сегодня: 0 из 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Написать КПД/ })).not.toBeInTheDocument();
  });

  it("should_keep_the_text_card_for_everyone_else", async () => {
    stubApi("text");
    renderWithProviders(<HomePage />);

    expect(await screen.findByRole("button", { name: /Написать КПД/ })).toBeInTheDocument();
    expect(screen.queryByText(/Выезды сегодня/)).not.toBeInTheDocument();
  });
});
