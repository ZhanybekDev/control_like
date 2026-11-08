import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { ToastProvider } from "@/shared/ui";
import type { ReactElement } from "react";
import type { EmploymentContract } from "@/entities/employment-contract";
import { ContractsPage } from "./contracts-page";


// Договоры сообщают об итоге тостом: без провайдера useToast бросает.
const renderWithToasts = (ui: ReactElement) =>
  renderWithProviders(<ToastProvider>{ui}</ToastProvider>);
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const contract = (overrides: Partial<EmploymentContract> = {}): EmploymentContract => ({
  id: 1,
  fullName: "Иван Иванов",
  position: "Специалист",
  district: "Центральный аппарат",
  number: "К-1",
  startDate: "2026-06-01",
  endDate: "2026-08-31",
  terminatedOn: null,
  terminationReason: null,
  note: null,
  status: "active",
  daysLeft: 14,
  extensions: [],
  createdAt: "2026-06-01T00:00:00.000Z",
  ...overrides,
});

function stubApi(contracts: EmploymentContract[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/contracts")) return jsonResponse(contracts);
      if (url.includes("/accounts")) return jsonResponse([]);
      return jsonResponse(null);
    }),
  );
}

describe("ContractsPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_show_an_empty_state_when_there_are_no_contracts", async () => {
    stubApi([]);
    renderWithToasts(<ContractsPage />);

    expect(await screen.findByText(/Контрактов пока нет/i)).toBeInTheDocument();
  });

  it("should_count_the_tiles_from_the_loaded_list", async () => {
    stubApi([
      contract({ id: 1, status: "expired", daysLeft: -3 }),
      contract({ id: 2, status: "expired", daysLeft: -1 }),
      contract({ id: 3, status: "expiring", daysLeft: 10 }),
      contract({ id: 4, status: "active", daysLeft: 100 }),
      contract({ id: 5, status: "terminated", daysLeft: -50 }),
    ]);
    renderWithToasts(<ContractsPage />);

    // Ждём именно данные: подписи плиток и кнопки фильтров статичны и находятся
    // ещё до ответа сервера, поэтому проверка по ним прошла бы на нулях.
    await screen.findAllByText("Иван Иванов");

    const expired = screen.getByText("Просрочены");
    expect(within(expired.parentElement!).getByText("2")).toBeInTheDocument();

    const expiring = screen.getByText("Истекают");
    expect(within(expiring.parentElement!).getByText("1")).toBeInTheDocument();

    // «Всего» считает и расторгнутые: реестр — это все контракты, а не только
    // живые.
    const total = screen.getByText("Всего");
    expect(within(total.parentElement!).getByText("5")).toBeInTheDocument();
  });

  it("should_list_an_expired_contract_as_overdue_with_the_days_count", async () => {
    stubApi([contract({ status: "expired", daysLeft: -7 })]);
    renderWithToasts(<ContractsPage />);

    expect(await screen.findByText("Просрочен на 7 дней")).toBeInTheDocument();
  });

  it("should_filter_the_table_by_status", async () => {
    stubApi([
      contract({ id: 1, fullName: "Иван Иванов", status: "expired", daysLeft: -3 }),
      contract({ id: 2, fullName: "Пётр Петров", status: "active", daysLeft: 90 }),
    ]);
    renderWithToasts(<ContractsPage />);
    const user = userEvent.setup();

    expect(await screen.findByText("Иван Иванов")).toBeInTheDocument();
    expect(screen.getByText("Пётр Петров")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Просрочен" }));

    expect(screen.getByText("Иван Иванов")).toBeInTheDocument();
    expect(screen.queryByText("Пётр Петров")).not.toBeInTheDocument();
  });

  it("should_search_by_contract_number_as_well_as_by_name", async () => {
    stubApi([
      contract({ id: 1, fullName: "Иван Иванов", number: "К-209" }),
      contract({ id: 2, fullName: "Пётр Петров", number: "К-111" }),
    ]);
    renderWithToasts(<ContractsPage />);
    const user = userEvent.setup();

    await screen.findByText("Иван Иванов");
    await user.type(screen.getByLabelText("Поиск по контрактам"), "К-209");

    expect(screen.getByText("Иван Иванов")).toBeInTheDocument();
    expect(screen.queryByText("Пётр Петров")).not.toBeInTheDocument();
  });

  it("should_number_rows_continuously_across_pages", async () => {
    // Нумерация по выборке, а не по странице: «1, 2, 3» на каждой странице не
    // даёт ни сослаться на строку, ни понять, сколько уже просмотрено.
    stubApi(
      Array.from({ length: 30 }, (_, index) =>
        contract({ id: index + 1, fullName: `Сотрудник ${index + 1}` }),
      ),
    );
    renderWithToasts(<ContractsPage />);
    const user = userEvent.setup();

    await screen.findByText("Сотрудник 1");
    const firstPage = screen.getAllByRole("row");
    // Первая строка данных идёт сразу за заголовком.
    expect(within(firstPage[1]).getByText("1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Следующая страница" }));

    const secondPage = screen.getAllByRole("row");
    expect(within(secondPage[1]).getByText("26")).toBeInTheDocument();
  });

  it("should_mark_a_row_imported_without_district", async () => {
    // Перенесённые из кадрового списка строки без района — рабочий
    // список на дозаполнение, а не ошибка: прочерк это бы не показал.
    stubApi([contract({ district: null })]);
    renderWithToasts(<ContractsPage />);

    expect(await screen.findByText("нет района")).toBeInTheDocument();
  });

  it("should_not_offer_to_terminate_an_already_terminated_contract", async () => {
    stubApi([contract({ status: "terminated", terminatedOn: "2026-07-15" })]);
    renderWithToasts(<ContractsPage />);

    await screen.findByText("Расторгнут");
    expect(screen.queryByRole("button", { name: /^Расторгнуть контракт/ })).not.toBeInTheDocument();
  });
});
