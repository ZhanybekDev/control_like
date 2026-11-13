import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/shared/lib/test-utils";
import type { Account } from "@/entities/account";

// The option dropdown has its own test; stub it to a plain select so these save
// tests don't see its extra /config-options fetch in their call counts.
vi.mock("@/entities/config-option", () => ({
  ConfigOptionSelect: ({
    id,
    value,
    ariaLabel,
    onChange,
  }: {
    id?: string;
    value: string;
    ariaLabel?: string;
    onChange: (value: string) => void;
  }) => (
    <select
      id={id}
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value={value}>{value}</option>
    </select>
  ),
}));

// Выбор кабинета ходит за своим справочником — тоже простой select, чтобы
// лишний запрос не путал подсчёт запросов сохранения.
vi.mock("@/entities/cabinet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/cabinet")>()),
  CabinetSelect: ({
    id,
    value,
    onChange,
  }: {
    id?: string;
    value: string;
    onChange: (value: string) => void;
  }) => (
    <select
      id={id}
      aria-label="Кабинет"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value={value}>{value}</option>
    </select>
  ),
}));

import { EditAccountRow } from "./edit-account-row";

const account: Account = {
  id: 7,
  username: "john.doe",
  fullName: "Иван Иванов",
  pssiName: "Центральный аппарат",
  position: "SMM-специалист",
  birthDate: "1990-06-15",
  telegramUsername: null,
  telegramChatId: null,
  phone: "+996509311322",
  isActive: true,
  isContractor: false,
  isSubscribed: null,
  subscriptionCheckedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("EditAccountRow", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("prefills the phone in the (XXX) XX-XX-XX mask next to a fixed +996", () => {
    vi.stubGlobal("fetch", vi.fn());
    renderWithProviders(<EditAccountRow account={account} onDone={() => {}} />);

    expect(screen.getByLabelText("Телефон")).toHaveValue("(509) 31-13-22");
    expect(screen.getByText("+996")).toBeInTheDocument();
  });

  it("has no PIN field", () => {
    vi.stubGlobal("fetch", vi.fn());
    renderWithProviders(<EditAccountRow account={account} onDone={() => {}} />);

    expect(screen.queryByLabelText("ПИН")).not.toBeInTheDocument();
  });

  // Username — это ник в Instagram: рядом с подписью значок Instagram.
  it("marks the username field with the Instagram icon", () => {
    vi.stubGlobal("fetch", vi.fn());
    renderWithProviders(<EditAccountRow account={account} onDone={() => {}} />);

    const label = screen.getByText("Username").closest("label");
    expect(label?.querySelector('[data-slot="instagram-icon"]')).not.toBeNull();
  });

  it("saves the normalized payload and calls onDone", async () => {
    const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async () =>
      jsonResponse({ ...account, fullName: "Пётр Петров" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn();

    renderWithProviders(<EditAccountRow account={account} onDone={onDone} />);
    const user = userEvent.setup();

    const name = screen.getByLabelText("Имя");
    await user.clear(name);
    await user.type(name, "Пётр Петров");
    await user.click(screen.getByRole("button", { name: /сохранить/i }));

    // Ищем именно сохранение, а не «единственный запрос»: форма попутно тянет
    // ссылку на бота, и счётчик всех вызовов ломался бы от любой такой мелочи.
    const save = fetchMock.mock.calls.find(([, options]) => options?.method === "PATCH");
    if (!save) throw new Error("no PATCH request was made");
    const [url, options] = save;
    expect(String(url)).toMatch(/\/accounts\/7$/);
    expect(options?.method).toBe("PATCH");
    expect(JSON.parse(options?.body as string)).toMatchObject({
      username: "john.doe",
      fullName: "Пётр Петров",
      pssiName: "Центральный аппарат",
      birthDate: "1990-06-15",
      phone: "+996509311322",
    });
    expect(JSON.parse(options?.body as string)).not.toHaveProperty("pin");
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("saves the contractor flag selected by an administrator", async () => {
    const contractorAccount = {
      ...account,
      isContractor: false,
    } as Account & { isContractor: boolean };
    const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(
      async () => jsonResponse({ ...contractorAccount, isContractor: true }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(
      <EditAccountRow account={contractorAccount} onDone={() => {}} />,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("switch", { name: "Контрактник" }));
    await user.click(screen.getByRole("button", { name: /сохранить/i }));

    const patch = fetchMock.mock.calls.find(([, options]) => options?.method === "PATCH");
    if (!patch) throw new Error("no PATCH request was made");
    expect(JSON.parse(patch[1]?.body as string)).toMatchObject({
      isContractor: true,
    });
  });

  it("does not offer the contractor flag outside the central office", () => {
    renderWithProviders(
      <EditAccountRow
        account={{ ...account, pssiName: "ПССИ Нарын" }}
        onDone={() => {}}
      />,
    );

    expect(
      screen.queryByRole("switch", { name: "Контрактник" }),
    ).not.toBeInTheDocument();
  });

  it("lets a legacy account (no birth date) save a login change", async () => {
    const legacy: Account = { ...account, birthDate: null };
    const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async () =>
      jsonResponse({ ...legacy, username: "new.login" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn();

    renderWithProviders(<EditAccountRow account={legacy} onDone={onDone} />);
    const user = userEvent.setup();

    const username = screen.getByLabelText("Username");
    await user.clear(username);
    await user.type(username, "new.login");

    const save = screen.getByRole("button", { name: /сохранить/i });
    expect(save).toBeEnabled();
    await user.click(save);

    const patch = fetchMock.mock.calls.find(([, options]) => options?.method === "PATCH");
    if (!patch) throw new Error("no PATCH request was made");
    const body = JSON.parse(patch[1]?.body as string) as Record<string, unknown>;
    expect(body.username).toBe("new.login");
    // An empty birth date is omitted, not sent as an invalid empty string.
    expect("birthDate" in body).toBe(false);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("disables save and shows an error when the phone is invalid", async () => {
    vi.stubGlobal("fetch", vi.fn());
    renderWithProviders(<EditAccountRow account={account} onDone={() => {}} />);
    const user = userEvent.setup();

    const phone = screen.getByLabelText("Телефон");
    await user.clear(phone);
    await user.type(phone, "123");

    expect(screen.getByRole("button", { name: /сохранить/i })).toBeDisabled();
    expect(screen.getByText(/\+996 \(XXX\) XX-XX-XX/i)).toBeInTheDocument();
  });

  // Номер не в формате +996 маской не угадывается: «+79161234567» стал бы
  // правдоподобным «(791) 61-23-45», и сохранение ФИО молча переписало бы ключ
  // входа.
  it("does not guess a stored phone outside +996 and blocks a silent overwrite", async () => {
    vi.stubGlobal("fetch", vi.fn());
    renderWithProviders(
      <EditAccountRow account={{ ...account, phone: "+79161234567" }} onDone={() => {}} />,
    );
    const user = userEvent.setup();

    expect(screen.getByLabelText("Телефон")).toHaveValue("");
    expect(
      screen.getByText("Сохранённый номер «+79161234567» не в формате +996 — введите номер заново."),
    ).toBeInTheDocument();

    const name = screen.getByLabelText("Имя");
    await user.clear(name);
    await user.type(name, "Пётр Петров");

    expect(screen.getByRole("button", { name: /сохранить/i })).toBeDisabled();
  });

  it("saves a legacy-phone card once the number is entered again", async () => {
    const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async () =>
      jsonResponse({ ...account, phone: "+996700111222" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(
      <EditAccountRow account={{ ...account, phone: "+79161234567" }} onDone={() => {}} />,
    );
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Телефон"), "700111222");
    await user.click(screen.getByRole("button", { name: /сохранить/i }));

    const save = fetchMock.mock.calls.find(([, options]) => options?.method === "PATCH");
    if (!save) throw new Error("no PATCH request was made");
    expect(JSON.parse(save[1]?.body as string)).toMatchObject({ phone: "+996700111222" });
  });

  it("surfaces a duplicate-username conflict from the server", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ message: "conflict" }, 409));
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<EditAccountRow account={account} onDone={() => {}} />);
    const user = userEvent.setup();

    const username = screen.getByLabelText("Username");
    await user.clear(username);
    await user.type(username, "taken.name");
    await user.click(screen.getByRole("button", { name: /сохранить/i }));

    expect(await screen.findByText(/username уже существует/i)).toBeInTheDocument();
  });

  // Номер — ключ входа: двойник у действующего сотрудника запер бы обоих.
  it("surfaces a phone taken by another active employee", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          statusCode: 409,
          code: "PHONE_TAKEN",
          message: "Этот номер уже у другого действующего сотрудника",
        },
        409,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<EditAccountRow account={account} onDone={() => {}} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /сохранить/i }));

    expect(
      await screen.findByText("Этот номер уже у другого действующего сотрудника."),
    ).toBeInTheDocument();
  });

  // Ключ логина занят чужим Telegram-хэндлом или логином без карточки: карточки
  // с таким Instagram-логином нет, и «username уже существует» отправило бы
  // искать её впустую.
  it("surfaces a login key taken by another employee", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          statusCode: 409,
          code: "LOGIN_TAKEN",
          message: 'Логин "owner_tg" уже занят другим сотрудником',
        },
        409,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<EditAccountRow account={account} onDone={() => {}} />);
    const user = userEvent.setup();

    const username = screen.getByLabelText("Username");
    await user.clear(username);
    await user.type(username, "owner_tg");
    await user.click(screen.getByRole("button", { name: /сохранить/i }));

    expect(
      await screen.findByText(
        "Этот логин уже занят другим сотрудником (его Instagram- или Telegram-логином).",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/username уже существует/i)).not.toBeInTheDocument();
  });
});
