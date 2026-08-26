import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { LoginForm } from "./login-form";

const SESSION = {
  id: 1,
  username: "ivan",
  role: "user",
  mustChangePassword: true,
  mustSetPin: true,
  missingProfile: ["telegram"],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("LoginForm", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_label_the_identifier_field_as_pin", () => {
    renderWithProviders(<LoginForm />);

    expect(screen.getByLabelText("ПИН")).toBeInTheDocument();
  });

  it("should_submit_the_typed_value_under_the_username_field", async () => {
    const posted: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
          posted.push(JSON.parse(String(init.body)));
        }
        return json(SESSION);
      }),
    );
    renderWithProviders(<LoginForm />);

    await userEvent.type(screen.getByLabelText("ПИН"), "20910200300383");
    await userEvent.type(screen.getByLabelText("Пароль"), "123456");
    await userEvent.click(screen.getByRole("button", { name: /Войти/ }));

    // The wire field stays `username` — the backend decides PIN-vs-username.
    await waitFor(() =>
      expect(posted[0]).toEqual({
        username: "20910200300383",
        password: "123456",
      }),
    );
  });

  // Строгий разбор структуры с формы снят: у сотрудников, заведённых до
  // появления ПИНа, он временный — четырнадцать цифр с ведущими нулями, — и
  // прежняя проверка не дала бы им войти вовсе.
  it("should_accept_a_temporary_pin_that_starts_with_zeros", async () => {
    const posted: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") posted.push(JSON.parse(String(init.body)));
        return json(SESSION);
      }),
    );
    renderWithProviders(<LoginForm />);

    await userEvent.type(screen.getByLabelText("ПИН"), "00996509311322");
    await userEvent.type(screen.getByLabelText("Пароль"), "123456");
    await userEvent.click(screen.getByRole("button", { name: /Войти/ }));

    await waitFor(() =>
      expect(posted[0]).toEqual({
        username: "00996509311322",
        password: "123456",
      }),
    );
  });

  it("should_keep_the_button_disabled_until_fourteen_digits_are_typed", async () => {
    renderWithProviders(<LoginForm />);

    await userEvent.type(screen.getByLabelText("ПИН"), "2091020030038");
    await userEvent.type(screen.getByLabelText("Пароль"), "123456");

    expect(screen.getByRole("button", { name: /Войти/ })).toBeDisabled();

    await userEvent.type(screen.getByLabelText("ПИН"), "3");

    expect(screen.getByRole("button", { name: /Войти/ })).toBeEnabled();
  });

  // Вход по номеру убран: ПИН есть у всех, а второй идентификатор только множит
  // способы попасть не в тот профиль.
  it("should_not_offer_signing_in_by_phone_number", () => {
    renderWithProviders(<LoginForm />);

    expect(screen.queryByText(/У меня нет ПИН/)).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Номер WhatsApp")).not.toBeInTheDocument();
  });

  it("should_strip_spaces_so_the_spaced_form_works_too", async () => {
    const posted: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") posted.push(JSON.parse(String(init.body)));
        return json(SESSION);
      }),
    );
    renderWithProviders(<LoginForm />);

    await userEvent.type(screen.getByLabelText("ПИН"), "2091 0200 3003 83");
    await userEvent.type(screen.getByLabelText("Пароль"), "123456");
    await userEvent.click(screen.getByRole("button", { name: /Войти/ }));

    await waitFor(() =>
      expect(posted[0]).toMatchObject({ username: "20910200300383" }),
    );
  });
});
