import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { InstagramCredentialsForm } from "./instagram-credentials-form";

const STORED = { username: "ssi.gp.bot", hasPassword: true, hasTotp: false };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubFetch(stored = STORED) {
  const patched: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        patched.push(JSON.parse(String(init.body)));
        return json(stored);
      }
      return json(stored);
    }),
  );
  return patched;
}

describe("InstagramCredentialsForm", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_show_which_secrets_are_configured_without_revealing_them", async () => {
    stubFetch();
    renderWithProviders(<InstagramCredentialsForm enabled />);

    expect(await screen.findByText("задан")).toBeInTheDocument();
    expect(screen.getByText("не задан")).toBeInTheDocument();
    expect(screen.getByLabelText("Логин Instagram")).toHaveValue("ssi.gp.bot");
  });

  it("should_send_only_the_username_when_only_it_changed", async () => {
    const patched = stubFetch();
    renderWithProviders(<InstagramCredentialsForm enabled />);

    const username = await screen.findByLabelText("Логин Instagram");
    await userEvent.clear(username);
    await userEvent.type(username, "other.bot");
    await userEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    await waitFor(() => expect(patched[0]).toEqual({ username: "other.bot" }));
  });

  it("should_send_a_replacement_password", async () => {
    const patched = stubFetch();
    renderWithProviders(<InstagramCredentialsForm enabled />);

    await userEvent.click(await screen.findByRole("button", { name: "Изменить" }));
    await userEvent.type(screen.getByLabelText("Пароль"), "new-secret");
    await userEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    await waitFor(() => expect(patched[0]).toEqual({ password: "new-secret" }));
  });

  it("should_not_wipe_a_secret_when_the_editor_is_opened_and_left_empty", async () => {
    const patched = stubFetch();
    renderWithProviders(<InstagramCredentialsForm enabled />);

    // Opening the editor is not the same as asking for a clear — otherwise a
    // curious click followed by Save would silently destroy the password.
    await userEvent.click(await screen.findByRole("button", { name: "Изменить" }));
    expect(screen.getByRole("button", { name: /Сохранить/ })).toBeDisabled();
    expect(patched).toHaveLength(0);
  });

  it("should_clear_a_secret_only_when_asked_explicitly", async () => {
    const patched = stubFetch();
    renderWithProviders(<InstagramCredentialsForm enabled />);

    await userEvent.click(await screen.findByRole("button", { name: "Очистить" }));
    expect(screen.getByText("будет очищен")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    await waitFor(() => expect(patched[0]).toEqual({ password: "" }));
  });

  it("should_keep_submit_disabled_until_something_changes", async () => {
    stubFetch();
    renderWithProviders(<InstagramCredentialsForm enabled />);

    expect(await screen.findByRole("button", { name: /Сохранить/ })).toBeDisabled();
  });

  it("should_surface_a_missing_encryption_key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PATCH")
          return json({ message: "INSTAGRAM_CRED_KEY is not set" }, 503);
        return json(STORED);
      }),
    );
    renderWithProviders(<InstagramCredentialsForm enabled />);

    const username = await screen.findByLabelText("Логин Instagram");
    await userEvent.clear(username);
    await userEvent.type(username, "other.bot");
    await userEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    expect(await screen.findByText("INSTAGRAM_CRED_KEY is not set")).toBeInTheDocument();
  });
});
