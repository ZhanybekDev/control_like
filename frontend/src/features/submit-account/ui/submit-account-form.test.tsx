import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { ApiError } from "@/shared/api";

// The form's data hooks are mocked so the test drives the UI flow (form →
// Telegram-confirm step) without a network layer. `submissionConflictCode` is
// the real implementation — it is pure and part of what these tests check.
const createMutate = vi.fn();
const createReset = vi.fn();
let statusData: { status: string } | undefined;
let createError: Error | null = null;

vi.mock("@/entities/submission", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/submission")>()),
  useCreateSubmission: () => ({
    mutate: createMutate,
    reset: createReset,
    isPending: false,
    error: createError,
  }),
  useRequestCode: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    isPending: false,
    error: null,
  }),
  useVerifyCode: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useSubmissionStatus: () => ({ data: statusData }),
}));

// The option-list dropdown is exercised in its own test; here it is a plain
// select so the flow test can pick values without a network round-trip.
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
      <option value="Центральный аппарат">Центральный аппарат</option>
      <option value="IT специалист">IT специалист</option>
    </select>
  ),
}));

import { SubmitAccountForm } from "./submit-account-form";

async function fillValidForm() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("ФИО"), "Иван Иванов");
  await user.type(screen.getByLabelText("WhatsApp"), "+996509311322");
  await user.selectOptions(screen.getByLabelText("Название ПССИ"), "Центральный аппарат");
  await user.selectOptions(screen.getByLabelText("Должность"), "IT специалист");
  await user.type(screen.getByLabelText("ПИН"), "20910200300383");
  await user.type(screen.getByLabelText("Instagram"), "zhkanybekuulu");
  await user.type(screen.getByLabelText("Пароль для входа"), "ivanpass1");
}

// Вкладка бота открывается прямо в обработчике клика (иначе её съедает
// блокировщик), поэтому window.open в тестах подменяется — jsdom его не умеет.
function stubWindowOpen(result: Window | null = fakeTab()) {
  const open = vi.fn(() => result);
  vi.stubGlobal("open", open);
  return { open, tab: result };
}

function fakeTab() {
  return {
    closed: false,
    close: vi.fn(),
    location: { replace: vi.fn() },
  } as unknown as Window;
}

describe("SubmitAccountForm", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    createMutate.mockReset();
    createReset.mockReset();
    statusData = undefined;
    createError = null;
    localStorage.clear();
  });

  it("should_not_render_a_telegram_field", () => {
    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    expect(screen.queryByLabelText("Telegram")).toBeNull();
    // The remaining identifier fields are still present.
    expect(screen.getByLabelText("Instagram")).toBeInTheDocument();
  });

  // The date of birth is not asked for — it is digits 2-9 of the ПИН.
  it("should_derive_the_birth_date_from_the_pin_instead_of_asking_for_it", async () => {
    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    expect(screen.queryByLabelText("Дата рождения")).toBeNull();

    await userEvent.type(screen.getByLabelText("ПИН"), "20910200300383");

    expect(screen.getByText("Дата рождения: 09.10.2003")).toBeInTheDocument();
  });

  it("should_refuse_a_pin_whose_date_part_is_not_a_real_date", async () => {
    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    // 32 as the day: the length is right, the meaning is not.
    await userEvent.type(screen.getByLabelText("ПИН"), "13210200300383");

    expect(screen.getByText(/Цифры со 2-й по 9-ю/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Отправить заявку/ })).toBeDisabled();
  });

  it("should_refuse_a_pin_that_starts_with_anything_but_1_or_2", async () => {
    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    await userEvent.type(screen.getByLabelText("ПИН"), "30910200300383");

    expect(screen.getByText("ПИН начинается с 1 или 2.")).toBeInTheDocument();
  });

  it("should_send_the_pin_without_a_separate_birth_date", async () => {
    stubWindowOpen();
    createMutate.mockImplementation((_payload, opts) => {
      opts.onSuccess({ token: "tok123", telegramLink: "https://t.me/bot" });
    });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: /Отправить заявку/ }));

    const [payload] = createMutate.mock.calls[0] as [Record<string, unknown>];
    expect(payload).not.toHaveProperty("birthDate");
    expect(payload.pin).toBe("20910200300383");
  });

  // Отправка формы сама уводит человека в бота: отдельного шага «нажми, чтобы
  // перейти» больше нет.
  it("should_open_the_bot_itself_and_confirm_on_pending", async () => {
    const onSuccess = vi.fn();
    const { open, tab } = stubWindowOpen();
    createMutate.mockImplementation((_payload, opts) => {
      opts.onSuccess({
        token: "tok123",
        telegramLink: "https://t.me/control_like_bot?start=tok123",
      });
    });
    // The handshake is already complete when the poll first reads it.
    statusData = { status: "pending" };

    renderWithProviders(<SubmitAccountForm onSuccess={onSuccess} />);
    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: /Отправить заявку/ }));

    // Вкладка открыта пустой — адрес известен только из ответа сервера.
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(tab!.location.replace).toHaveBeenCalledWith(
      "https://t.me/control_like_bot?start=tok123",
    );
    // Экран ожидания без кнопки: переходить уже некуда, бот открыт.
    expect(await screen.findByText(/Ожидаем подтверждения/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Открыть Telegram/ })).toBeNull();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  });

  // Единственный случай, когда кнопка нужна: браузер не дал открыть вкладку, и
  // без неё человек остался бы перед вечным ожиданием.
  it("should_fall_back_to_a_button_when_the_browser_blocks_the_tab", async () => {
    stubWindowOpen(null);
    createMutate.mockImplementation((_payload, opts) => {
      opts.onSuccess({
        token: "tok123",
        telegramLink: "https://t.me/control_like_bot?start=tok123",
      });
    });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: /Отправить заявку/ }));

    const link = await screen.findByRole("link", { name: /Открыть Telegram/ });
    expect(link).toHaveAttribute(
      "href",
      "https://t.me/control_like_bot?start=tok123",
    );
  });

  // Вкладку могли закрыть, пока шёл запрос: переходить тогда нечем, и кнопка
  // должна вернуться — иначе человек застрял бы перед вечным ожиданием.
  it("should_show_the_button_when_the_tab_was_closed_before_the_answer", async () => {
    const tab = fakeTab();
    (tab as unknown as { closed: boolean }).closed = true;
    stubWindowOpen(tab);
    createMutate.mockImplementation((_payload, opts) => {
      opts.onSuccess({
        token: "tok123",
        telegramLink: "https://t.me/control_like_bot?start=tok123",
      });
    });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: /Отправить заявку/ }));

    expect(tab.location.replace).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("link", { name: /Открыть Telegram/ }),
    ).toBeInTheDocument();
  });

  // Заявка не ушла — пустая вкладка на экране только собьёт с толку.
  it("should_close_the_opened_tab_when_the_request_fails", async () => {
    const { tab } = stubWindowOpen();
    createMutate.mockImplementation((_payload, opts) => {
      opts.onError(new Error("network"));
    });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: /Отправить заявку/ }));

    expect(tab!.close).toHaveBeenCalled();
  });

  // Пароль задаётся здесь, чтобы регистрация заканчивалась в одну сессию — без
  // временного пароля в переписке и мастера при первом входе.
  it("should_send_the_chosen_password_with_the_request", async () => {
    stubWindowOpen();
    createMutate.mockImplementation((_payload, opts) => {
      opts.onSuccess({ token: "tok123", telegramLink: "https://t.me/bot" });
    });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: /Отправить заявку/ }));

    const [payload] = createMutate.mock.calls[0] as [Record<string, unknown>];
    expect(payload.password).toBe("ivanpass1");
  });

  it("should_refuse_a_password_shorter_than_six_characters", async () => {
    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    await fillValidForm();

    await userEvent.clear(screen.getByLabelText("Пароль для входа"));
    await userEvent.type(screen.getByLabelText("Пароль для входа"), "12345");

    expect(screen.getByText("Пароль короче 6 символов.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Отправить заявку/ })).toBeDisabled();
  });

  // Черновик лежит в localStorage до отправки: пароль там ни к чему.
  it("should_keep_the_password_out_of_the_saved_draft", async () => {
    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    await fillValidForm();

    const draft = localStorage.getItem("control-like:submit-account-draft-v4");
    expect(draft).not.toBeNull();
    expect(draft).not.toContain("ivanpass1");
  });

  it("should_reassure_instead_of_erroring_when_the_person_already_applied", () => {
    createError = new ApiError("conflict", 409, { code: "ALREADY_SUBMITTED" });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    expect(screen.getByText("Вы уже подали заявку")).toBeInTheDocument();
    expect(screen.getByText(/Ничего делать не нужно/)).toBeInTheDocument();
    // The form itself is replaced — there is nothing left to re-submit.
    expect(screen.queryByLabelText("ПИН")).toBeNull();
  });

  it("should_point_an_existing_account_at_the_login_page", () => {
    createError = new ApiError("conflict", 409, { code: "ALREADY_REGISTERED" });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    expect(screen.getByText("Вы уже зарегистрированы")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Войти" })).toHaveAttribute("href", "/login");
  });

  it("should_let_the_applicant_return_to_the_form_after_the_notice", async () => {
    createError = new ApiError("conflict", 409, { code: "ALREADY_SUBMITTED" });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Вернуться к форме/ }));

    // Resetting the mutation clears the error, which brings the form back.
    expect(createReset).toHaveBeenCalledTimes(1);
  });

  it("should_show_a_taken_instagram_as_an_error_on_the_form", async () => {
    createError = new ApiError("conflict", 409, { code: "INSTAGRAM_TAKEN" });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    // Not a "you already applied" screen — the applicant must fix the field.
    expect(screen.getByLabelText("Instagram")).toBeInTheDocument();
    expect(
      screen.getByText("Этот Instagram уже занят другим сотрудником. Укажите свой."),
    ).toBeInTheDocument();
  });
});
