import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { MonitoredPosts } from "./monitored-posts";

const ADMIN = sessionFixture({ isSuperuser: true });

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
