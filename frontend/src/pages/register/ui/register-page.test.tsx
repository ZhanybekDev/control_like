import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/shared/lib/test-utils";

// The option dropdown is covered in its own test; here it is a plain select so
// the registration flow can pick values without a network round-trip.
vi.mock("@/entities/config-option", () => ({
  ConfigOptionSelect: ({
    id,
    value,
    onChange,
  }: {
    id?: string;
    value: string;
    onChange: (value: string) => void;
  }) => (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">—</option>
      <option value="Маркетинг">Маркетинг</option>
      <option value="SMM">SMM</option>
    </select>
  ),
}));

import { RegisterPage } from "./register-page";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  // Wait for the form (the page renders null until the no-session check resolves).
  await user.type(await screen.findByLabelText("ФИО"), "Иванов Иван");
  // The field auto-prepends "+996", so the user types only the national part.
  await user.type(screen.getByLabelText(/WhatsApp/i), "509311322");
  await user.selectOptions(screen.getByLabelText("Название ПССИ"), "Маркетинг");
  await user.selectOptions(screen.getByLabelText("Должность"), "SMM");
  await user.type(screen.getByLabelText(/^ПИН$/i), "11506199000001");
  await user.type(screen.getByLabelText(/Instagram/i), "john.doe");
  await user.type(screen.getByLabelText("Пароль для входа"), "ivanpass1");
}

// Отправка формы сама открывает бота, а jsdom window.open не умеет.
function stubTelegramTab() {
  const tab = {
    closed: false,
    close: vi.fn(),
    location: { replace: vi.fn() },
  } as unknown as Window;
  vi.stubGlobal("open", vi.fn(() => tab));
  return tab;
}

describe("RegisterPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  // Submitting parks the request and hands the applicant a Telegram deep link;
  // the thank-you screen appears once the handshake poll reports `pending`.
  it("submits, opens the bot, then shows the thank-you screen", async () => {
    const telegramLink = "https://t.me/control_like_bot?start=tok123";
    const tab = stubTelegramTab();
    const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(
      async (url) => {
        // No session → the register page renders (doesn't redirect a logged-in user).
        if (String(url).endsWith("/auth/me")) return jsonResponse(null, 401);
        if (/\/submissions\/status\//.test(String(url))) {
          return jsonResponse({ status: "pending" }, 200);
        }
        return jsonResponse({ token: "tok123", telegramLink }, 201);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<RegisterPage />);
    const user = userEvent.setup();

    await fillForm(user);
    await user.click(screen.getByRole("button", { name: /отправить заявку/i }));

    // Бот открывается самой отправкой — отдельной кнопки для этого нет.
    await waitFor(() =>
      expect(tab.location.replace).toHaveBeenCalledWith(telegramLink),
    );
    // …then the thank-you screen once the poll reports `pending`.
    expect(await screen.findByText(/заявка отправлена/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Открыть Telegram/i })).toBeNull();

    const postCall = fetchMock.mock.calls.find(([, options]) => options?.method === "POST");
    expect(postCall).toBeDefined();
    const [url, options] = postCall!;
    expect(String(url)).toMatch(/\/submissions$/);
    expect(JSON.parse(options?.body as string)).toMatchObject({
      fullName: "Иванов Иван",
      instagramUsername: "john.doe",
      whatsapp: "+996509311322",
      pssiName: "Маркетинг",
      position: "SMM",
      pin: "11506199000001",
      password: "ivanpass1",
    });
    expect(JSON.parse(options?.body as string)).not.toHaveProperty("telegramUsername");
    // The date of birth lives inside the ПИН; the server reads it from there.
    expect(JSON.parse(options?.body as string)).not.toHaveProperty("birthDate");
  });

  it("keeps the submit button disabled until the form is valid", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );
    renderWithProviders(<RegisterPage />);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("ФИО"), "Иванов Иван");
    await user.type(screen.getByLabelText(/WhatsApp/i), "123");
    await user.selectOptions(screen.getByLabelText("Название ПССИ"), "Маркетинг");
    await user.selectOptions(screen.getByLabelText("Должность"), "SMM");
    await user.type(screen.getByLabelText(/^ПИН$/i), "11506199000001");
    await user.type(screen.getByLabelText(/Instagram/i), "john");
    await user.type(screen.getByLabelText("Пароль для входа"), "ivanpass1");

    expect(screen.getByRole("button", { name: /отправить заявку/i })).toBeDisabled();
    expect(screen.getByText(/\+996 XXX XXX XXX/i)).toBeInTheDocument();
    // Cross-link back to the login page for users who already have an account.
    expect(screen.getByRole("link", { name: "Войти" })).toHaveAttribute("href", "/login");
  });
});
