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
  missingProfile: ["telegram"],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubLogin(response: () => Response): unknown[] {
  const posted: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") posted.push(JSON.parse(String(init.body)));
      return response();
    }),
  );
  return posted;
}

async function fillAndSubmit(phone: string, password = "123456") {
  await userEvent.type(screen.getByLabelText("Телефон"), phone);
  await userEvent.type(screen.getByLabelText("Пароль"), password);
  await userEvent.click(screen.getByRole("button", { name: /Войти/ }));
}

describe("LoginForm", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_label_the_identifier_field_as_phone", () => {
    renderWithProviders(<LoginForm />);

    const field = screen.getByLabelText("Телефон");
    expect(field).toHaveAttribute("type", "tel");
    expect(field).toHaveAttribute("autocomplete", "username");
    expect(screen.getByText("+996")).toBeInTheDocument();
    expect(screen.queryByLabelText("ПИН")).not.toBeInTheDocument();
  });

  it("should_submit_the_canonical_phone", async () => {
    const posted = stubLogin(() => json(SESSION));
    renderWithProviders(<LoginForm />);

    await fillAndSubmit("509311322");

    expect(screen.getByLabelText("Телефон")).toHaveValue("(509) 31-13-22");
    await waitFor(() =>
      expect(posted[0]).toEqual({
        phone: "+996509311322",
        password: "123456",
      }),
    );
  });

  it("should_keep_the_button_disabled_until_the_number_is_complete", async () => {
    renderWithProviders(<LoginForm />);

    await userEvent.type(screen.getByLabelText("Телефон"), "50931132");
    await userEvent.type(screen.getByLabelText("Пароль"), "123456");

    expect(screen.getByRole("button", { name: /Войти/ })).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Телефон"), "2");

    expect(screen.getByRole("button", { name: /Войти/ })).toBeEnabled();
  });

  it("should_keep_the_button_disabled_without_a_password", async () => {
    renderWithProviders(<LoginForm />);

    await userEvent.type(screen.getByLabelText("Телефон"), "509311322");

    expect(screen.getByRole("button", { name: /Войти/ })).toBeDisabled();
  });

  it("should_show_wrong_credentials_on_401", async () => {
    stubLogin(() =>
      json({ statusCode: 401, message: "Неверный номер или пароль" }, 401),
    );
    renderWithProviders(<LoginForm />);

    await fillAndSubmit("509311322");

    expect(
      await screen.findByText("Неверный номер или пароль."),
    ).toBeInTheDocument();
  });

  // Сервер отвечает по-русски; текст берётся из каталога, чтобы на кыргызском
  // интерфейсе он был кыргызским.
  it("should_show_too_many_attempts_on_the_login_limiter_429", async () => {
    stubLogin(() =>
      json(
        {
          statusCode: 429,
          code: "LOGIN_RATE_LIMITED",
          message: "Слишком много попыток входа.",
        },
        429,
      ),
    );
    renderWithProviders(<LoginForm />);

    await fillAndSubmit("509311322");

    expect(
      await screen.findByText(
        "Слишком много попыток входа. Попробуйте через 15 минут.",
      ),
    ).toBeInTheDocument();
  });

  // Общий троттлер запросов отпускает через минуту — «15 минут» здесь неправда.
  it("should_show_a_general_text_on_the_global_throttler_429", async () => {
    stubLogin(() =>
      json(
        { statusCode: 429, message: "ThrottlerException: Too Many Requests" },
        429,
      ),
    );
    renderWithProviders(<LoginForm />);

    await fillAndSubmit("509311322");

    expect(
      await screen.findByText(
        "Слишком много запросов. Подождите минуту и попробуйте снова.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/15 минут/)).not.toBeInTheDocument();
  });

  // Номер, набранный с кодом страны, уходит на сервер тем же номером, а не
  // «+996996509311».
  it("should_submit_a_number_typed_with_the_country_code", async () => {
    const posted = stubLogin(() => json(SESSION));
    renderWithProviders(<LoginForm />);

    await fillAndSubmit("+996509311322");

    await waitFor(() =>
      expect(posted[0]).toEqual({
        phone: "+996509311322",
        password: "123456",
      }),
    );
  });
});
