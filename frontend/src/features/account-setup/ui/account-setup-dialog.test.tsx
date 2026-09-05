import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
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
    mustSetPin: boolean;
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

describe("AccountSetupDialog", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    // Черновик мастера живёт в sessionStorage и в jsdom переживает тест —
    // без очистки соседний тест открывался бы с чужими данными.
    sessionStorage.clear();
  });

  it("should_stay_closed_for_a_fully_set_up_user", async () => {
    stubSession({ mustSetPin: false, mustChangePassword: false });
    renderWithProviders(<AccountSetupDialog />);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("should_ask_for_a_pin_and_a_password_after_a_phone_sign_in", async () => {
    stubSession({ mustSetPin: true, mustChangePassword: true });
    renderWithProviders(<AccountSetupDialog />);

    expect(await screen.findByLabelText("ПИН (14 цифр)")).toBeInTheDocument();
    expect(screen.getByLabelText("Новый пароль")).toBeInTheDocument();
  });

  it("should_send_both_the_pin_and_the_password", async () => {
    const posted = stubSession({ mustSetPin: true, mustChangePassword: true });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ПИН (14 цифр)"), "20910200300383");
    await userEvent.type(screen.getByLabelText("Новый пароль"), "secret1");
    await userEvent.type(screen.getByLabelText("Повторите пароль"), "secret1");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      const setup = posted.find((call) => call.url.includes("/auth/setup"));
      expect(setup?.body).toEqual({
        pin: "20910200300383",
        newPassword: "secret1",
      });
    });
  });

  // Дата рождения — это цифры 2–9 ПИНа. Пока мастер спрашивает ПИН, отдельного
  // поля даты нет: два источника одной даты разошлись бы.
  it("should_show_the_birth_date_the_pin_encodes_instead_of_asking_for_it", async () => {
    stubSession({
      mustSetPin: true,
      mustChangePassword: false,
      missingProfile: ["birthDate"],
    });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ПИН (14 цифр)"), "20910200300383");

    expect(screen.getByText("Дата рождения: 09.10.2003")).toBeInTheDocument();
    expect(screen.queryByLabelText("Дата рождения")).not.toBeInTheDocument();
  });

  it("should_still_ask_for_a_birth_date_when_the_pin_is_already_set", async () => {
    stubSession({
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ["birthDate"],
    });
    renderWithProviders(<AccountSetupDialog />);

    expect(await screen.findByLabelText("Дата рождения")).toBeInTheDocument();
  });

  it("should_refuse_a_pin_whose_date_part_is_impossible", async () => {
    stubSession({ mustSetPin: true, mustChangePassword: false });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ПИН (14 цифр)"), "12345678901234");

    expect(screen.getByText(/Цифры со 2-й по 9-ю/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();
  });

  // Пробелы люди набирают сами — на сервер ПИН должен уйти цифрами.
  it("should_strip_spaces_from_the_typed_pin", async () => {
    const posted = stubSession({ mustSetPin: true, mustChangePassword: false });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ПИН (14 цифр)"), "2091 0200 3003 83");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      const setup = posted.find((call) => call.url.includes("/auth/setup"));
      expect(setup?.body).toEqual({ pin: "20910200300383" });
    });
  });

  // Раньше поле принимало сколько угодно цифр и ругалось уже после ввода.
  // Пятнадцатая просто не появляется.
  it("should_stop_accepting_digits_after_the_fourteenth", async () => {
    stubSession({ mustSetPin: true, mustChangePassword: false });
    renderWithProviders(<AccountSetupDialog />);

    const field = await screen.findByLabelText("ПИН (14 цифр)");
    await userEvent.type(field, "123123112312312312312312312312");

    expect(field).toHaveValue("1 23 12 3112 31231");
    expect(screen.queryByText("ПИН — ровно 14 цифр.")).not.toBeInTheDocument();
  });

  // Форматирование контролируемого поля уводило каретку в конец: исправить
  // третью цифру из четырнадцати можно было, только стерев хвост.
  it("should_leave_the_caret_where_the_digit_was_typed", async () => {
    stubSession({ mustSetPin: true, mustChangePassword: false });
    renderWithProviders(<AccountSetupDialog />);

    const field = (await screen.findByLabelText("ПИН (14 цифр)")) as HTMLInputElement;
    // Здесь проверяется каретка, а не смысл ПИНа: цифры взяты по возрастанию,
    // чтобы в ожидаемой строке было видно, куда встала вставленная девятка.
    await userEvent.type(field, "12345678901234");
    await userEvent.type(field, "9", {
      initialSelectionStart: 2,
      initialSelectionEnd: 2,
    });

    // Вставка идёт во вторую позицию строки, а группы теперь смысловые
    // («1 23 45 6789 01234»), поэтому цифра встаёт сразу после ведущей. Суть
    // проверки прежняя: каретка осталась у набранной цифры, а не улетела в
    // конец поля.
    expect(field).toHaveValue("1 92 34 5678 90123");
    expect(field.selectionStart).toBe(3);
  });

  it("should_refuse_a_pin_that_is_not_14_digits", async () => {
    stubSession({ mustSetPin: true, mustChangePassword: false });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ПИН (14 цифр)"), "123");

    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();
    expect(screen.getByText("ПИН — ровно 14 цифр.")).toBeInTheDocument();
  });

  // Единственное, чего у сотрудников реально нет в базе, — Telegram (39 из 40),
  // и без него напоминания бота до человека не доходят.
  // Поля для ввода больше нет: хэндл записывает бот. Мастер лишь объясняет это
  // и даёт ссылку.
  it("should_point_at_the_bot_instead_of_asking_to_type_the_handle", async () => {
    stubSession({
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ["telegram"],
    });
    renderWithProviders(<AccountSetupDialog />);

    expect(await screen.findByText(/в боте нажмите «Старт»/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Telegram")).not.toBeInTheDocument();
  });

  // Telegram обязателен: через бота приходят напоминания, ради которых мастер и
  // существует. Отложить можно ФИО, дату рождения и должность — Telegram нет.
  it("should_not_let_the_user_postpone_telegram", async () => {
    stubSession({
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ["telegram"],
    });
    renderWithProviders(<AccountSetupDialog />);

    await screen.findByText(/в боте нажмите «Старт»/);
    expect(screen.queryByRole("button", { name: "Заполню позже" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();
  });

  // Заполненный ПИН не спасает: без Telegram сохранять нечего.
  it("should_block_saving_until_telegram_is_linked", async () => {
    stubSession({
      mustSetPin: true,
      mustChangePassword: false,
      missingProfile: ["telegram"],
    });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ПИН (14 цифр)"), "20910200300383");

    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();
    expect(screen.getByText(/Жду привязки/)).toBeInTheDocument();
  });

  // Хэндл записывает бот, часто с другого устройства — событий у формы нет,
  // поэтому она переспрашивает сервер сама.
  it("should_unblock_itself_once_the_bot_links_telegram", async () => {
    let linked = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") return new Response(null, { status: 204 });
        return json({
          id: 1,
          username: "ivan",
          role: "user",
          mustSetPin: true,
          mustChangePassword: false,
          missingProfile: linked ? [] : ["telegram"],
        });
      }),
    );
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ПИН (14 цифр)"), "20910200300383");
    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();

    linked = true;
    await waitFor(() => expect(screen.getByRole("button", { name: "Сохранить" })).toBeEnabled(), {
      timeout: 6000,
    });
  });

  // Если сохранение упало, форма не должна схлопнуться на второй попытке.
  it("should_keep_the_form_when_saving_fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
          return json({ message: "Этот ПИН уже занят" }, 409);
        }
        return json({
          id: 1,
          username: "ivan",
          role: "user",
          mustSetPin: true,
          mustChangePassword: false,
          missingProfile: [],
        });
      }),
    );
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ПИН (14 цифр)"), "20910200300383");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(await screen.findByText(/уже занят/)).toBeInTheDocument();
    expect(screen.getByLabelText("ПИН (14 цифр)")).toBeInTheDocument();
  });

  // Спрашиваются ровно пустые поля — ни больше, ни меньше.
  it("should_ask_for_every_empty_profile_field_and_nothing_else", async () => {
    stubSession({
      mustSetPin: false,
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
      mustSetPin: false,
      mustChangePassword: false,
      missingProfile: ["fullName", "position"],
    });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("ФИО"), "Иванов Иван");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      const setup = posted.find((call) => call.url.includes("/auth/setup"));
      expect(setup?.body).toEqual({ fullName: "Иванов Иван" });
    });
  });

  it("should_refuse_mismatched_passwords", async () => {
    stubSession({ mustSetPin: false, mustChangePassword: true });
    renderWithProviders(<AccountSetupDialog />);

    await userEvent.type(await screen.findByLabelText("Новый пароль"), "secret1");
    await userEvent.type(screen.getByLabelText("Повторите пароль"), "secret2");

    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();
    expect(screen.getByText("Пароли не совпадают.")).toBeInTheDocument();
  });

  // Тот, у кого ПИН уже есть, а пароль ещё временный, видит только пароль.
  it("should_ask_only_for_a_password_when_the_pin_exists", async () => {
    stubSession({ mustSetPin: false, mustChangePassword: true });
    renderWithProviders(<AccountSetupDialog />);

    expect(await screen.findByLabelText("Новый пароль")).toBeInTheDocument();
    expect(screen.queryByLabelText("ПИН (14 цифр)")).not.toBeInTheDocument();
  });

  // Уход к боту на телефоне часто перезагружает вкладку. Диалог не закрывается,
  // поэтому пустые поля после возвращения читаются как «форма съела ответы».
  describe("черновик", () => {
    const renderTwice = async (me: Parameters<typeof stubSession>[0]) => {
      stubSession(me);
      const first = renderWithProviders(<AccountSetupDialog />);
      await screen.findByLabelText("ПИН (14 цифр)");
      await userEvent.type(screen.getByLabelText("ПИН (14 цифр)"), "20910200300383");
      await userEvent.type(screen.getByLabelText("Должность"), "Оператор");
      first.unmount();
      renderWithProviders(<AccountSetupDialog />);
    };

    it("should_bring_back_the_pin_and_the_profile_fields", async () => {
      await renderTwice({
        mustSetPin: true,
        mustChangePassword: false,
        missingProfile: ["position"],
      });

      expect(await screen.findByLabelText("ПИН (14 цифр)")).toHaveValue("2 09 10 2003 00383");
      expect(screen.getByLabelText("Должность")).toHaveValue("Оператор");
    });

    // Пароль в sessionStorage прочитает любой, кто откроет devtools на этом
    // компьютере до закрытия вкладки, — та же причина, по которой в черновике
    // анкеты не хранится паспорт.
    it("should_not_bring_back_a_typed_password", async () => {
      stubSession({ mustSetPin: false, mustChangePassword: true });
      const first = renderWithProviders(<AccountSetupDialog />);
      await userEvent.type(await screen.findByLabelText("Новый пароль"), "secret1");
      expect(JSON.stringify(sessionStorage)).not.toContain("secret1");

      first.unmount();
      renderWithProviders(<AccountSetupDialog />);

      expect(await screen.findByLabelText("Новый пароль")).toHaveValue("");
    });

    // `useLogout` вычищает кэш запросов, «so protected data never leaks across
    // sessions», но до sessionStorage не достаёт. Мастер показывают новым
    // сотрудникам, и на общей машине их несколько: без этой проверки ПИН одного
    // ждал бы в форме следующего.
    it("should_not_hand_one_employee_the_draft_of_another", async () => {
      sessionStorage.setItem(
        "account-setup-draft",
        JSON.stringify({ userId: 1, pin: "1111 1111 1111 11", fullName: "Первый" }),
      );
      stubSession({ mustSetPin: true, mustChangePassword: false }, 2);
      renderWithProviders(<AccountSetupDialog />);

      expect(await screen.findByLabelText("ПИН (14 цифр)")).toHaveValue("");
    });

    it("should_give_the_same_employee_their_own_draft_back", async () => {
      sessionStorage.setItem(
        "account-setup-draft",
        JSON.stringify({ userId: 7, pin: "1111 1111 1111 11" }),
      );
      stubSession({ mustSetPin: true, mustChangePassword: false }, 7);
      renderWithProviders(<AccountSetupDialog />);

      expect(await screen.findByLabelText("ПИН (14 цифр)")).toHaveValue("1111 1111 1111 11");
    });

    // Диалог висит в router-provider у всех авторизованных. Тем, кому мастер не
    // нужен, писать в хранилище нечего.
    it("should_write_nothing_when_the_wizard_is_not_needed", async () => {
      stubSession({ mustSetPin: false, mustChangePassword: false });
      renderWithProviders(<AccountSetupDialog />);

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      expect(sessionStorage.getItem("account-setup-draft")).toBeNull();
    });

    it("should_be_cleared_once_the_wizard_is_done", async () => {
      stubSession({ mustSetPin: true, mustChangePassword: false });
      renderWithProviders(<AccountSetupDialog />);

      await userEvent.type(await screen.findByLabelText("ПИН (14 цифр)"), "20910200300383");
      await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

      await waitFor(() => expect(sessionStorage.getItem("account-setup-draft")).toBeNull());
    });
  });
});
