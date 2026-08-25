import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import type { FundNotifyOutcome, FundSetting } from "@/entities/fund";
import { FundSettingsEditor } from "./fund-settings-editor";

const SENT: FundNotifyOutcome = {
  status: "sent",
  recipients: 2,
  sent: 4,
  failed: 0,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Возвращает список ушедших на сервер запросов, чтобы проверять не внутренности
// компонента, а то, что он реально отправил.
function stubApi({
  setting = null,
  status = 200,
  notifyOutcome = SENT,
}: {
  setting?: FundSetting | null;
  status?: number;
  notifyOutcome?: FundNotifyOutcome;
} = {}) {
  const calls: { url: string; method: string; body: unknown }[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
      });
      if (status !== 200) {
        return Promise.resolve(jsonResponse({ message: "boom" }, status));
      }
      if (url.includes("/fund/notify")) {
        return Promise.resolve(jsonResponse(notifyOutcome));
      }
      return Promise.resolve(jsonResponse(setting));
    }),
  );

  return calls;
}

describe("FundSettingsEditor", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should prefill the amount from the saved setting", async () => {
    stubApi({ setting: { amount: 500, hasQr: true } });
    renderWithProviders(<FundSettingsEditor />);

    expect(await screen.findByLabelText("Сумма взноса")).toHaveValue("500");
  });

  it("should prompt to configure the collection when nothing is saved yet", async () => {
    stubApi({ setting: null });
    renderWithProviders(<FundSettingsEditor />);

    expect(await screen.findByText(/Сбор не настроен/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Загрузить QR/ })).toBeDisabled();
  });

  // Поле заполняется черновиком поверх серверного значения. Сохранение
  // инвалидирует настройки, и без черновика пришедший рефетч затирал бы
  // набранное — здесь сервер намеренно продолжает отдавать прежние 500.
  it("should keep what the user typed when the settings are refetched", async () => {
    const user = userEvent.setup();
    const calls = stubApi({ setting: { amount: 500, hasQr: true } });
    renderWithProviders(<FundSettingsEditor />);

    const field = await screen.findByLabelText("Сумма взноса");
    await user.clear(field);
    await user.type(field, "700");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      const reads = calls.filter((call) => call.method === "GET");
      expect(reads.length).toBeGreaterThan(1);
    });
    expect(field).toHaveValue("700");
  });

  it("should send the entered amount when saving", async () => {
    const user = userEvent.setup();
    const calls = stubApi({ setting: { amount: 500, hasQr: true } });
    renderWithProviders(<FundSettingsEditor />);

    const field = await screen.findByLabelText("Сумма взноса");
    await user.clear(field);
    await user.type(field, "700");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.method === "PATCH" &&
            call.url.includes("/fund/settings") &&
            (call.body as { amount: number } | undefined)?.amount === 700,
        ),
      ).toBe(true);
    });
  });

  it("should refuse to save a non-positive amount", async () => {
    const user = userEvent.setup();
    stubApi({ setting: { amount: 500, hasQr: true } });
    renderWithProviders(<FundSettingsEditor />);

    const field = await screen.findByLabelText("Сумма взноса");
    await user.clear(field);
    await user.type(field, "0");

    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();
  });

  // Единственная клиентская проверка файла: без неё трёхмегабайтный лимит
  // отрабатывал бы только на сервере, уже после выгрузки.
  it("should reject a QR heavier than 3 MB before uploading it", async () => {
    const user = userEvent.setup();
    const calls = stubApi({ setting: { amount: 500, hasQr: false } });
    const { container } = renderWithProviders(<FundSettingsEditor />);

    await screen.findByLabelText("Сумма взноса");
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("file input is missing");

    const huge = new File([new Uint8Array(3 * 1024 * 1024 + 1)], "qr.png", {
      type: "image/png",
    });
    await user.upload(input, huge);

    expect(await screen.findByText("Файл больше 3 МБ")).toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  // Рассылать нечего, пока нет и суммы, и QR: сообщение состоит из них обоих.
  it("should refuse to send while the QR is missing", async () => {
    stubApi({ setting: { amount: 500, hasQr: false } });
    renderWithProviders(<FundSettingsEditor />);

    await screen.findByLabelText("Сумма взноса");
    expect(screen.getByRole("button", { name: /Отправить рассылку/ })).toBeDisabled();
  });

  it("should send the notification once the admin confirms", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    const calls = stubApi({ setting: { amount: 500, hasQr: true } });
    renderWithProviders(<FundSettingsEditor />);

    await screen.findByLabelText("Сумма взноса");
    await user.click(screen.getByRole("button", { name: /Отправить рассылку/ }));

    await waitFor(() => {
      expect(
        calls.some((call) => call.method === "POST" && call.url.includes("/fund/notify")),
      ).toBe(true);
    });
    expect(await screen.findByText(/Получателей: 2/)).toBeInTheDocument();
  });

  it("should send nothing when the confirmation is dismissed", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => false),
    );
    const calls = stubApi({ setting: { amount: 500, hasQr: true } });
    renderWithProviders(<FundSettingsEditor />);

    await screen.findByLabelText("Сумма взноса");
    await user.click(screen.getByRole("button", { name: /Отправить рассылку/ }));

    expect(calls.some((call) => call.method === "POST" && call.url.includes("/fund/notify"))).toBe(
      false,
    );
  });

  // «Никому не ушло» здесь — хорошая новость, а не сбой, и читаться должна так.
  it("should say there is nobody left to notify when everyone has paid", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    stubApi({
      setting: { amount: 500, hasQr: true },
      notifyOutcome: { status: "nobody-to-notify" },
    });
    renderWithProviders(<FundSettingsEditor />);

    await screen.findByLabelText("Сумма взноса");
    await user.click(screen.getByRole("button", { name: /Отправить рассылку/ }));

    expect(await screen.findByText("Все уже скинулись — отправлять некому.")).toBeInTheDocument();
  });

  // Рассылка берёт сумму с сервера, поле — черновик. Без блокировки на экране
  // осталось бы одно число, а сотрудникам ушло бы другое.
  it("should refuse to send while the typed amount is unsaved", async () => {
    const user = userEvent.setup();
    stubApi({ setting: { amount: 500, hasQr: true } });
    renderWithProviders(<FundSettingsEditor />);

    const field = await screen.findByLabelText("Сумма взноса");
    await user.clear(field);
    await user.type(field, "700");

    expect(screen.getByRole("button", { name: /Отправить рассылку/ })).toBeDisabled();
  });

  // «0500» — та же сумма; строковое сравнение заперло бы кнопку навсегда.
  it("should still allow sending when the retyped amount is unchanged", async () => {
    const user = userEvent.setup();
    stubApi({ setting: { amount: 500, hasQr: true } });
    renderWithProviders(<FundSettingsEditor />);

    const field = await screen.findByLabelText("Сумма взноса");
    await user.clear(field);
    await user.type(field, "0500");

    expect(screen.getByRole("button", { name: /Отправить рассылку/ })).toBeEnabled();
  });

  it("should drop a stale send result once the QR is replaced", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    stubApi({ setting: { amount: 500, hasQr: true } });
    const { container } = renderWithProviders(<FundSettingsEditor />);

    await screen.findByLabelText("Сумма взноса");
    await user.click(screen.getByRole("button", { name: /Отправить рассылку/ }));
    expect(await screen.findByText(/Получателей: 2/)).toBeInTheDocument();

    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("file input is missing");
    await user.upload(input, new File(["qr"], "qr.png", { type: "image/png" }));

    await waitFor(() => {
      expect(screen.queryByText(/Получателей: 2/)).not.toBeInTheDocument();
    });
  });

  // Достижимо на практике: сумма и QR заданы, а TELEGRAM_BOT_TOKEN пуст —
  // ровно та конфигурация, в которой проект запускается локально.
  it("should report a disabled Telegram bot instead of a bare failure", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    stubApi({
      setting: { amount: 500, hasQr: true },
      notifyOutcome: { status: "telegram-disabled" },
    });
    renderWithProviders(<FundSettingsEditor />);

    await screen.findByLabelText("Сумма взноса");
    await user.click(screen.getByRole("button", { name: /Отправить рассылку/ }));

    expect(
      await screen.findByText("Telegram-бот отключён — рассылка невозможна."),
    ).toBeInTheDocument();
  });

  it("should report undelivered messages instead of a bare success", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    stubApi({
      setting: { amount: 500, hasQr: true },
      notifyOutcome: { status: "sent", recipients: 3, sent: 4, failed: 2 },
    });
    renderWithProviders(<FundSettingsEditor />);

    await screen.findByLabelText("Сумма взноса");
    await user.click(screen.getByRole("button", { name: /Отправить рассылку/ }));

    expect(await screen.findByText(/Не доставлено сообщений: 2/)).toBeInTheDocument();
  });

  it("should report a failure to load the settings explicitly", async () => {
    stubApi({ status: 500 });
    renderWithProviders(<FundSettingsEditor />);

    expect(await screen.findByText("Не удалось загрузить настройки сбора.")).toBeInTheDocument();
  });
});
