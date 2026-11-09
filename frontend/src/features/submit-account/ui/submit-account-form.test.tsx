import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickDate, renderWithProviders } from "@/shared/lib/test-utils";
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
  await user.type(screen.getByLabelText("WhatsApp"), "509311322");
  await user.selectOptions(screen.getByLabelText("Название ПССИ"), "Центральный аппарат");
  await user.selectOptions(screen.getByLabelText("Должность"), "IT специалист");
  await pickDate(user, screen.getByLabelText("Дата рождения"), "1990-06-15");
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

  it("should_ask_for_the_birth_date_instead_of_a_pin", () => {
    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    expect(screen.getByLabelText("Дата рождения")).toBeInTheDocument();
    expect(screen.queryByLabelText("ПИН")).toBeNull();
  });

  it("should_require_the_birth_date", async () => {
    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("ФИО"), "Иван Иванов");
    await user.type(screen.getByLabelText("WhatsApp"), "509311322");
    await user.selectOptions(screen.getByLabelText("Название ПССИ"), "Центральный аппарат");
    await user.selectOptions(screen.getByLabelText("Должность"), "IT специалист");
    await user.type(screen.getByLabelText("Instagram"), "zhkanybekuulu");
    await user.type(screen.getByLabelText("Пароль для входа"), "ivanpass1");

    expect(screen.getByRole("button", { name: /Отправить заявку/ })).toBeDisabled();
  });

  // Календарь листает и вперёд — будущая дата рождения отвергается здесь же.
  it("should_refuse_a_birth_date_in_the_future", async () => {
    const nextYear = new Date().getFullYear() + 1;
    localStorage.setItem(
      "control-like:submit-account-draft-v4",
      JSON.stringify({ birthDate: `${nextYear}-01-01` }),
    );

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    expect(
      screen.getByText("Дата рождения — не раньше 1900 года и не в будущем."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Отправить заявку/ })).toBeDisabled();
  });

  it("should_send_the_birth_date_and_the_canonical_phone", async () => {
    stubWindowOpen();
    createMutate.mockImplementation((_payload, opts) => {
      opts.onSuccess({ token: "tok123", telegramLink: "https://t.me/bot" });
    });

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);
    await fillValidForm();
    expect(screen.getByLabelText("WhatsApp")).toHaveValue("(509) 31-13-22");
    await userEvent.click(screen.getByRole("button", { name: /Отправить заявку/ }));

    const [payload] = createMutate.mock.calls[0] as [Record<string, unknown>];
    expect(payload.birthDate).toBe("1990-06-15");
    expect(payload.whatsapp).toBe("+996509311322");
    expect(payload).not.toHaveProperty("pin");
  });

  // Черновик старой формы с ПИНом: поле выпадает, а не уезжает обратно в
  // localStorage.
  it("should_drop_a_pin_left_in_an_old_draft", () => {
    localStorage.setItem(
      "control-like:submit-account-draft-v4",
      JSON.stringify({ fullName: "Иван", pin: "20910200300383" }),
    );

    renderWithProviders(<SubmitAccountForm onSuccess={vi.fn()} />);

    expect(screen.getByLabelText("ФИО")).toHaveValue("Иван");
    expect(localStorage.getItem("control-like:submit-account-draft-v4")).not.toContain(
      "20910200300383",
    );
  });

  it("should_finish_without_opening_or_offering_telegram", async () => {
    const onSuccess = vi.fn();
    const { open } = stubWindowOpen();
    createMutate.mockImplementation((_payload, opts) => {
      opts.onSuccess({ status: "pending" });
    });
    renderWithProviders(<SubmitAccountForm onSuccess={onSuccess} />);
    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: /Отправить заявку/ }));
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByText(/Telegram/)).not.toBeInTheDocument();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem("control-like:submit-account-draft-v4")).toBeNull();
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
    expect(screen.queryByLabelText("Дата рождения")).toBeNull();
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
