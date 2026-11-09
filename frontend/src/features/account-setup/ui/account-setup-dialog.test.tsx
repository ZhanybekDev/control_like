import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickDate, renderWithProviders } from "@/shared/lib/test-utils";
import { AccountSetupDialog } from "./account-setup-dialog";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// `me` описывает состояние сессии, ради которого диалог и показывается.
function stubSession(
  me: {
    mustChangePassword: boolean;
    missingProfile?: string[];
  },
  // Владелец черновика: тесты про смену пользователя в одной вкладке.
  id = 1,
) {
  const posted: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        posted.push({ url: String(input), body: JSON.parse(String(init.body)) });
        return new Response(null, { status: 204 });
      }
      return json({
        id,
        username: "ivan",
        role: "user",
        missingProfile: [],
        ...me,
      });
    }),
  );
  return posted;
}

const setupCall = (posted: { url: string; body: unknown }[]) =>
  posted.find((call) => call.url.includes("/auth/setup"));

describe("AccountSetupDialog", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    // Черновик мастера живёт в sessionStorage и в jsdom переживает тест —
    // без очистки соседний тест открывался бы с чужими данными.
    sessionStorage.clear();
  });

  it("should_stay_closed_for_a_fully_set_up_user", async () => {
    stubSession({ mustChangePassword: false });
    renderWithProviders(<AccountSetupDialog />);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("should_never_ask_for_a_pin", async () => {
    stubSession({ mustChangePassword: true, missingProfile: ["birthDate"] });
    renderWithProviders(<AccountSetupDialog />);

    expect(await screen.findByLabelText("Новый пароль")).toBeInTheDocument();
    expect(screen.queryByLabelText(/ПИН/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ПИН/)).not.toBeInTheDocument();
  });

  it("should_ask_only_for_a_password_when_the_profile_is_complete", async () => {
    const posted = stubSession({ mustChangePassword: true });
    renderWithProviders(<AccountSetupDialog />);

    expect(await screen.findByText("Смените пароль")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Новый пароль"), "secret1");
    await userEvent.type(screen.getByLabelText("Повторите пароль"), "secret1");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      expect(setupCall(posted)?.body).toEqual({ newPassword: "secret1" });
    });
  });

  it("should_ask_for_a_missing_birth_date_and_send_it", async () => {
    const posted = stubSession({
      mustChangePassword: false,
      missingProfile: ["birthDate"],
    });
    renderWithProviders(<AccountSetupDialog />);
    const user = userEvent.setup();

    expect(await screen.findByText("Заполните профиль")).toBeInTheDocument();
    await pickDate(user, screen.getByLabelText("Дата рождения"), "1990-06-15");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      expect(setupCall(posted)?.body).toEqual({ birthDate: "1990-06-15" });
    });
  });

  it("should_send_the_password_and_the_birth_date_together", async () => {
    const posted = stubSession({
      mustChangePassword: true,
      missingProfile: ["birthDate"],
    });
    renderWithProviders(<AccountSetupDialog />);
    const user = userEvent.setup();

    await pickDate(user, await screen.findByLabelText("Дата рождения"), "1990-06-15");
    await user.type(screen.getByLabelText("Новый пароль"), "secret1");
    await user.type(screen.getByLabelText("Повторите пароль"), "secret1");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      expect(setupCall(posted)?.body).toEqual({
        birthDate: "1990-06-15",
        newPassword: "secret1",
      });
    });
  });

  // Календарь листает и вперёд; будущую дату сервер всё равно отвергнет.
  it("should_refuse_a_birth_date_in_the_future", async () => {
    const nextYear = new Date().getFullYear() + 1;
    sessionStorage.setItem(
      "account-setup-draft",
      JSON.stringify({ userId: 1, birthDate: `${nextYear}-01-01` }),
    );
    stubSession({ mustChangePassword: false, missingProfile: ["birthDate"] });
    renderWithProviders(<AccountSetupDialog />);

    expect(
      await screen.findByText("Дата рождения — не раньше 1900 года и не в будущем."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();
  });

  it("should_not_show_setup_for_a_missing_telegram", async () => {
    stubSession({ mustChangePassword: false, missingProfile: ["telegram"] });
    renderWithProviders(<AccountSetupDialog />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/Telegram/)).not.toBeInTheDocument();
  });

  // Если сохранение упало, форма не должна схлопнуться на второй попытке.
  it("should_keep_the_form_when_saving_fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
          return json({ message: "Сервер недоступен" }, 503);
        }
        return json({
          id: 1,
          username: "ivan",
          role: "user",
          mustChangePassword: false,
          missingProfile: ["position"],
        });
      }),
    );
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("Должность"), "Оператор");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(await screen.findByText("Сервер недоступен")).toBeInTheDocument();
    expect(screen.getByLabelText("Должность")).toHaveValue("Оператор");
  });

  // Спрашиваются ровно пустые поля — ни больше, ни меньше.
  it("should_ask_for_every_empty_profile_field_and_nothing_else", async () => {
    stubSession({
      mustChangePassword: false,
      missingProfile: ["fullName", "birthDate"],
    });
    renderWithProviders(<AccountSetupDialog />);

    expect(await screen.findByLabelText("ФИО")).toBeInTheDocument();
    expect(screen.getByLabelText("Дата рождения")).toBeInTheDocument();
    expect(screen.queryByLabelText("Должность")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Telegram")).not.toBeInTheDocument();
  });

  it("should_send_only_the_fields_the_user_actually_filled", async () => {
    const posted = stubSession({
      mustChangePassword: false,
      missingProfile: ["fullName", "position"],
    });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ФИО"), "Иванов Иван");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      expect(setupCall(posted)?.body).toEqual({ fullName: "Иванов Иван" });
    });
  });

  it("should_refuse_mismatched_passwords", async () => {
    stubSession({ mustChangePassword: true });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("Новый пароль"), "secret1");
    await userEvent.type(screen.getByLabelText("Повторите пароль"), "secret2");

    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();
    expect(screen.getByText("Пароли не совпадают.")).toBeInTheDocument();
  });

  // Без временного пароля окно можно отложить — крестиком и Escape.
  describe("закрытие", () => {
    it("should_let_a_profile_only_wizard_be_dismissed", async () => {
      stubSession({ mustChangePassword: false, missingProfile: ["position"] });
      renderWithProviders(<AccountSetupDialog />);

      await screen.findByLabelText("Должность");
      await userEvent.keyboard("{Escape}");

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });

    it("should_not_be_dismissed_while_the_password_is_temporary", async () => {
      stubSession({ mustChangePassword: true, missingProfile: ["position"] });
      renderWithProviders(<AccountSetupDialog />);

      await screen.findByLabelText("Новый пароль");
      await userEvent.keyboard("{Escape}");

      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /close|закрыть/i })).not.toBeInTheDocument();
    });
  });

  // Уход к боту на телефоне часто перезагружает вкладку, и пустые поля после
  // возвращения читаются как «форма съела ответы».
  describe("черновик", () => {
    it("should_bring_back_the_profile_fields", async () => {
      stubSession({ mustChangePassword: true, missingProfile: ["position"] });
      const first = renderWithProviders(<AccountSetupDialog />);
      await userEvent.type(await screen.findByLabelText("Должность"), "Оператор");
      first.unmount();
      renderWithProviders(<AccountSetupDialog />);

      expect(await screen.findByLabelText("Должность")).toHaveValue("Оператор");
    });

    // Пароль в sessionStorage прочитает любой, кто откроет devtools на этом
    // компьютере до закрытия вкладки, — та же причина, по которой в черновике
    // анкеты не хранится паспорт.
    it("should_not_bring_back_a_typed_password", async () => {
      stubSession({ mustChangePassword: true });
      const first = renderWithProviders(<AccountSetupDialog />);
      await userEvent.type(await screen.findByLabelText("Новый пароль"), "secret1");
      expect(JSON.stringify(sessionStorage)).not.toContain("secret1");

      first.unmount();
      renderWithProviders(<AccountSetupDialog />);

      expect(await screen.findByLabelText("Новый пароль")).toHaveValue("");
    });

    // `useLogout` вычищает кэш запросов, «so protected data never leaks across
    // sessions», но до sessionStorage не достаёт. Мастер показывают новым
    // сотрудникам, и на общей машине их несколько.
    it("should_not_hand_one_employee_the_draft_of_another", async () => {
      sessionStorage.setItem(
        "account-setup-draft",
        JSON.stringify({ userId: 1, position: "Первый" }),
      );
      stubSession({ mustChangePassword: true, missingProfile: ["position"] }, 2);
      renderWithProviders(<AccountSetupDialog />);

      expect(await screen.findByLabelText("Должность")).toHaveValue("");
    });

    // Черновик старого мастера мог хранить ПИН — в форму он не попадает и при
    // следующей записи из хранилища выпадает.
    it("should_drop_a_pin_left_in_an_old_draft", async () => {
      sessionStorage.setItem(
        "account-setup-draft",
        JSON.stringify({ userId: 7, pin: "1111 1111 1111 11", position: "Оператор" }),
      );
      stubSession({ mustChangePassword: true, missingProfile: ["position"] }, 7);
      renderWithProviders(<AccountSetupDialog />);

      expect(await screen.findByLabelText("Должность")).toHaveValue("Оператор");
      await waitFor(() => {
        expect(sessionStorage.getItem("account-setup-draft")).not.toContain("1111");
      });
    });

    // Диалог висит в router-provider у всех авторизованных. Тем, кому мастер не
    // нужен, писать в хранилище нечего.
    it("should_write_nothing_when_the_wizard_is_not_needed", async () => {
      stubSession({ mustChangePassword: false });
      renderWithProviders(<AccountSetupDialog />);

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      expect(sessionStorage.getItem("account-setup-draft")).toBeNull();
    });

    it("should_be_cleared_once_the_wizard_is_done", async () => {
      stubSession({ mustChangePassword: false, missingProfile: ["position"] });
      renderWithProviders(<AccountSetupDialog />);

      await userEvent.type(await screen.findByLabelText("Должность"), "Оператор");
      await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

      await waitFor(() => expect(sessionStorage.getItem("account-setup-draft")).toBeNull());
    });
  });
});
