import { describe, expect, it } from "vitest";
import { currentMonthValue } from "./month-picker";

describe("currentMonthValue", () => {
  it("месяц с ведущим нулём", () => {
    expect(currentMonthValue(new Date(2026, 7, 17))).toBe("2026-08");
    expect(currentMonthValue(new Date(2026, 0, 1))).toBe("2026-01");
  });

  it("декабрь не уезжает в следующий год", () => {
    expect(currentMonthValue(new Date(2026, 11, 31))).toBe("2026-12");
  });
});
