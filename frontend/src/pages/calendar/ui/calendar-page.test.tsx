import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { CENTRAL_OFFICE_PSSI_NAME } from "@/shared/lib";
import type { Account } from "@/entities/account";
import { CalendarPage } from "./calendar-page";

function account(overrides: Partial<Account> & { id: number }): Account {
  return {
    username: `user${overrides.id}`,
    fullName: `Иванов ${overrides.id}`,
    pssiName: CENTRAL_OFFICE_PSSI_NAME,
    secondedTo: null,
    position: null,
    birthDate: null,
    telegramUsername: null,
    telegramChatId: null,
    phone: "+996700000000",
    isActive: true,
    isContractor: false,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Страница ходит в два эндпоинта: список сотрудников и свой профиль —
// последний задаёт ПССИ, по которому календарь и фильтруется.
function stubApi({
  accounts,
  me,
  accountsStatus = 200,
  permissions = [],
}: {
  accounts: Account[];
  // null = логин без привязанного профиля (служебный admin).
  me: Account | null;
  accountsStatus?: number;
  permissions?: string[];
}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      // Сессия обязательна: карточка коллеги спрашивает право `accounts.view`.
      if (String(input).includes("/auth/me"))
        return jsonResponse(sessionFixture({ permissions }));
      if (String(input).includes("/accounts/me")) return jsonResponse(me);
      return accountsStatus === 200
        ? jsonResponse(accounts)
        : jsonResponse({ message: "boom" }, accountsStatus);
    }),
  );
}

const ME = account({ id: 99, fullName: "Смотрящий Сергей" });

describe("CalendarPage", () => {
  // Время заморожено: страница берёт «сегодня» из системных часов, и без этого
  // тесты про июльские фикстуры начинают падать первого августа — что и
  // случилось. shouldAdvanceTime оставляет userEvent работоспособным.
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-07-16T09:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("should_show_an_explicit_error_instead_of_an_empty_grid", async () => {
    stubApi({ accounts: [], me: ME, accountsStatus: 500 });
    renderWithProviders(<CalendarPage />);

    expect(await screen.findByText("Не удалось загрузить список сотрудников.")).toBeInTheDocument();
  });

  // Служебный логин без профиля не относится ни к одному ПССИ — показывать ему
  // чужой календарь неправильно, а угадывать подразделение нечем.
  it("should_explain_itself_when_the_login_has_no_linked_profile", async () => {
    stubApi({ accounts: [account({ id: 1 })], me: null });
    renderWithProviders(<CalendarPage />);

    expect(await screen.findByText(/ПССИ неизвестно/)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Месяц" })).not.toBeInTheDocument();
  });

  // Сбор на дни рождения переехал сюда с «Мониторинга» — рядом с самими днями
  // рождения, но только для тех, кому сбор открыт.
  it("should_offer_the_birthday_fund_to_fund_viewers", async () => {
    stubApi({ accounts: [account({ id: 1 })], me: ME, permissions: ["fund.view"] });
    renderWithProviders(<CalendarPage />);

    expect(
      await screen.findByRole("button", { name: /Сбор на дни рождения/ }),
    ).toBeInTheDocument();
  });

  it("should_hide_the_birthday_fund_without_the_permission", async () => {
    stubApi({ accounts: [account({ id: 1 })], me: ME });
    renderWithProviders(<CalendarPage />);

    await screen.findByRole("tab", { name: "Месяц" });
    expect(
      screen.queryByRole("button", { name: /Сбор на дни рождения/ }),
    ).not.toBeInTheDocument();
  });

  // Служебный логин без ПССИ календаря не видит, но сбором управлять должен.
  it("should_keep_the_birthday_fund_for_a_login_without_profile", async () => {
    stubApi({ accounts: [account({ id: 1 })], me: null, permissions: ["fund.view"] });
    renderWithProviders(<CalendarPage />);

    await screen.findByText(/ПССИ неизвестно/);
    expect(
      await screen.findByRole("button", { name: /Сбор на дни рождения/ }),
    ).toBeInTheDocument();
  });

  it("should_name_the_viewers_unit_in_the_description", async () => {
    stubApi({ accounts: [account({ id: 1 })], me: ME });
    renderWithProviders(<CalendarPage />);

    expect(
      await screen.findByText(`Дни рождения коллег по ПССИ «${CENTRAL_OFFICE_PSSI_NAME}».`),
    ).toBeInTheDocument();
  });

  it("should_render_the_month_view_by_default", async () => {
    stubApi({ accounts: [account({ id: 1 })], me: ME });
    renderWithProviders(<CalendarPage />);

    expect(await screen.findByRole("tab", { name: "Месяц" })).toHaveAttribute(
      "data-state",
      "active",
    );
  });

  it("should_show_only_people_who_have_a_birth_date", async () => {
    stubApi({
      accounts: [
        account({ id: 1, fullName: "Сдатой Сергей", birthDate: "1990-07-20" }),
        account({ id: 2, fullName: "Бездаты Борис", birthDate: null }),
      ],
      me: ME,
    });
    renderWithProviders(<CalendarPage />);

    expect(await screen.findByText("Сдатой Сергей")).toBeInTheDocument();
    expect(screen.queryByText("Бездаты Борис")).not.toBeInTheDocument();
  });

  // Календарь замкнут на ПССИ смотрящего в обе стороны.
  it("should_show_only_the_viewers_own_unit", async () => {
    stubApi({
      accounts: [
        account({ id: 1, fullName: "Свой Семён", birthDate: "1990-07-20" }),
        account({
          id: 2,
          fullName: "Чужой Чолпонбек",
          birthDate: "1991-07-21",
          pssiName: "ПССИ Ош",
        }),
      ],
      me: ME,
    });
    renderWithProviders(<CalendarPage />);

    expect(await screen.findByText("Свой Семён")).toBeInTheDocument();
    expect(screen.queryByText("Чужой Чолпонбек")).not.toBeInTheDocument();
  });

  it("should_show_a_regional_viewer_their_own_unit_instead", async () => {
    stubApi({
      accounts: [
        account({ id: 1, fullName: "Центральный Центр", birthDate: "1990-07-20" }),
        account({
          id: 2,
          fullName: "Ошский Октябрь",
          birthDate: "1991-07-21",
          pssiName: "ПССИ Ош",
        }),
      ],
      me: account({ id: 99, fullName: "Ошский Смотрящий", pssiName: "ПССИ Ош" }),
    });
    renderWithProviders(<CalendarPage />);

    expect(await screen.findByText("Ошский Октябрь")).toBeInTheDocument();
    expect(screen.queryByText("Центральный Центр")).not.toBeInTheDocument();
  });

  it("should_switch_to_the_year_view_and_drill_back_into_a_month", async () => {
    stubApi({ accounts: [account({ id: 1 })], me: ME });
    renderWithProviders(<CalendarPage />);

    await userEvent.click(await screen.findByRole("tab", { name: "Год" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Март/ }));

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Месяц" })).toHaveAttribute("data-state", "active");
    });
    expect(screen.getByText(/^Март \d{4}$/)).toBeInTheDocument();
  });

  it("should_keep_the_month_panel_visible_in_both_views", async () => {
    stubApi({ accounts: [account({ id: 1 })], me: ME });
    renderWithProviders(<CalendarPage />);

    expect(await screen.findByText("В этом месяце")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Год" }));

    expect(screen.getByText("В этом месяце")).toBeInTheDocument();
  });

  // Панель следует за сеткой: пролистал месяц — список перестроился.
  it("should_follow_the_browsed_month", async () => {
    stubApi({
      accounts: [
        account({ id: 1, fullName: "Июльский Иван", birthDate: "1990-07-20" }),
        account({ id: 2, fullName: "Августов Артём", birthDate: "1990-08-05" }),
      ],
      me: ME,
    });
    renderWithProviders(<CalendarPage />);

    expect(await screen.findByText("Июльский Иван")).toBeInTheDocument();
    expect(screen.queryByText("Августов Артём")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Следующий месяц" }));

    expect(await screen.findByText("Августов Артём")).toBeInTheDocument();
    expect(screen.queryByText("Июльский Иван")).not.toBeInTheDocument();
  });
});
