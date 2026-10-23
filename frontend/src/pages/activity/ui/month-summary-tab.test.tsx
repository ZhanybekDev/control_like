import { describe, expect, it } from "vitest";
import { sortRows } from "./month-summary-tab";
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
