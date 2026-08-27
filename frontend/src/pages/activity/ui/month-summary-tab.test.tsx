import { describe, expect, it } from "vitest";
import { sortRows } from "./month-summary-tab";
import type { ActivityRow } from "../api/activity-api";

const row = (overrides: Partial<ActivityRow>): ActivityRow => ({
  accountId: 1,
  fullName: "Иван Иванов",
  pssiName: "Центральный аппарат",
  linked: true,
  shifts: 0,
  hours: 0,
  late: 0,
  flagged: 0,
  reports: 0,
  tasksAccepted: 0,
  tasksTotal: 0,
  proposals: 0,
  ...overrides,
});

describe("sortRows", () => {
  const rows = [
    row({ accountId: 1, fullName: "Борис", hours: 120, late: 5 }),
    row({ accountId: 2, fullName: "Аида", hours: 160, late: 0 }),
    row({ accountId: 3, fullName: "Ыбрай", hours: 140, late: 2 }),
  ];

  it("по часам по убыванию — кто работал больше, тот сверху", () => {
    expect(sortRows(rows, "hours", true).map((item) => item.hours)).toEqual([160, 140, 120]);
  });

  it("по часам по возрастанию", () => {
    expect(sortRows(rows, "hours", false).map((item) => item.hours)).toEqual([120, 140, 160]);
  });

  it("по опозданиям по убыванию", () => {
    expect(sortRows(rows, "late", true).map((item) => item.late)).toEqual([5, 2, 0]);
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
    sortRows(rows, "hours", true);
    expect(rows).toEqual(original);
  });

  it("сотрудник без данных остаётся в списке с нулями", () => {
    const withEmpty = [...rows, row({ accountId: 4, fullName: "Новый" })];
    expect(sortRows(withEmpty, "hours", true)).toHaveLength(4);
    expect(sortRows(withEmpty, "hours", false)[0].fullName).toBe("Новый");
  });
});
