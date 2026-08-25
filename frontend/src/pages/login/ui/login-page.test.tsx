import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { LoginPage } from "./login-page";

describe("LoginPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows a cross-link to the registration page for users without an account", async () => {
    // No session → the login form (and its links) render instead of redirecting.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );
    renderWithProviders(<LoginPage />);

    expect(await screen.findByRole("link", { name: "Отправить заявку" })).toHaveAttribute(
      "href",
      "/register",
    );
  });
});
