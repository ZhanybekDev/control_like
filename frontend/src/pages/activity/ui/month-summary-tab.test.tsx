import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { i18next } from "@/shared/i18n";
import { MonthSummaryTab, sortRows } from "./month-summary-tab";
import type { ActivityRow } from "../api/activity-api";

const row = (overrides: Partial<ActivityRow>): ActivityRow => ({
  accountId: 1,
  fullName: "Иван Иванов",
  pssiName: "Центральный аппарат",
  linked: true,
  reports: 0,
  tasksAccepted: 0,
  tasksTotal: 0,
  proposals: 0,
  ...overrides,
});

describe("sortRows", () => {
  it("сортирует по отображаемому родному подразделению", () => {
    const seconded = row({accountId: 11, pssiName: 'А', homePssiName: 'Я', secondedTo: 'А'});
    const resident = row({accountId: 12, pssiName: 'Б'});
    expect(sortRows([seconded, resident], 'pssiName', false).map(item => item.accountId)).toEqual([12, 11]);
  });
  const rows = [
    row({ accountId: 1, fullName: "Борис", reports: 12 }),
    row({ accountId: 2, fullName: "Аида", reports: 20 }),
    row({ accountId: 3, fullName: "Ыбрай", reports: 16 }),
  ];

  it("по дням с КПД по убыванию — кто писал чаще, тот сверху", () => {
    expect(sortRows(rows, "reports", true).map((item) => item.reports)).toEqual([
      20, 16, 12,
    ]);
  });

  it("по дням с КПД по возрастанию", () => {
    expect(sortRows(rows, "reports", false).map((item) => item.reports)).toEqual([
      12, 16, 20,
    ]);
  });

  it("по имени — русский алфавит, а не кодовые точки", () => {
    // Через localeCompare 'Ы' стоит после 'Б'; побайтовое сравнение дало бы другой порядок.
    expect(sortRows(rows, "fullName", false).map((item) => item.fullName)).toEqual([
      "Аида",
      "Борис",
      "Ыбрай",
    ]);
  });

  it("не мутирует исходный массив", () => {
    const original = [...rows];
    sortRows(rows, "reports", true);
    expect(rows).toEqual(original);
  });

  it("сотрудник без единого КПД остаётся в списке с нулём", () => {
    const withEmpty = [...rows, row({ accountId: 4, fullName: "Новый" })];
    expect(sortRows(withEmpty, "reports", true)).toHaveLength(4);
    expect(sortRows(withEmpty, "reports", false)[0].fullName).toBe("Новый");
  });
});

describe("MonthSummaryTab", () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    await i18next.changeLanguage("ru");
  });

  it.each([
    { language: "ru", writes: "Есть КПД", silent: "Без КПД" },
    { language: "ky", writes: "ЭАК бар", silent: "ЭАК жок" },
  ])("учитывает КПД без Telegram в счётчиках и фильтрах ($language)", async ({ language, writes, silent }) => {
    const user = userEvent.setup();
    const rows = [
      row({ accountId: 1, fullName: "Анна без бота", linked: false, reports: 3 }),
      row({ accountId: 2, fullName: "Борис с ботом", linked: true, reports: 1 }),
      row({ accountId: 3, fullName: "Виктор без бота", linked: false, reports: 0 }),
      row({ accountId: 4, fullName: "Галина с ботом", linked: true, reports: 0 }),
    ];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const path = String(url);
      if (path.endsWith("/config-options")) return Response.json([]);
      if (path.includes("/kpd/activity?")) return Response.json({ month: "2026-10", rows });
      throw new Error(`Unexpected request: ${path}`);
    }));
    await i18next.changeLanguage(language);

    renderWithProviders(<MonthSummaryTab month="2026-10" />);

    const hasReports = await screen.findByRole("button", { name: `${writes} 2` });
    const withoutReports = screen.getByRole("button", { name: `${silent} 2` });
    expect(screen.queryByText(/Telegram|Не подключены/)).not.toBeInTheDocument();
    expect(withoutReports.className).not.toContain("destructive");

    await user.click(withoutReports);
    expect(screen.getByText("Виктор без бота")).toBeInTheDocument();
    expect(screen.getByText("Галина с ботом")).toBeInTheDocument();
    expect(screen.queryByText("Анна без бота")).not.toBeInTheDocument();
    expect(screen.queryByText("Борис с ботом")).not.toBeInTheDocument();

    await user.click(hasReports);
    expect(screen.getByText("Анна без бота")).toBeInTheDocument();
    expect(screen.getByText("Борис с ботом")).toBeInTheDocument();
    expect(screen.queryByText("Виктор без бота")).not.toBeInTheDocument();
    expect(screen.queryByText("Галина с ботом")).not.toBeInTheDocument();
  });
});
