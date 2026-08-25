import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import type { Account, BirthdayEvent } from "@/entities/account";
import { MonthGrid } from "./month-grid";

function account(id: number, fullName: string | null): Account {
  return {
    id,
    username: `user${id}`,
    fullName,
    pssiName: "ПССИ",
    position: null,
    pin: null,
    birthDate: "1990-06-15",
    telegramUsername: null,
    telegramChatId: null,
    phone: "+996700000000",
    isActive: true,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: "",
    updatedAt: "",
  };
}

function renderGrid({
  year = 2026,
  month = 7,
  eventsByDay = new Map<string, BirthdayEvent[]>(),
  onSelectAccount = vi.fn(),
  onPrev = vi.fn(),
  onNext = vi.fn(),
  onToday = vi.fn(),
}: Partial<{
  year: number;
  month: number;
  eventsByDay: Map<string, BirthdayEvent[]>;
  onSelectAccount: (account: Account) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}> = {}) {
  return renderWithProviders(
    <MonthGrid
      year={year}
      month={month}
      today={{ year: 2026, month: 7, day: 16 }}
      eventsByDay={eventsByDay}
      onPrev={onPrev}
      onNext={onNext}
      onToday={onToday}
      onSelectAccount={onSelectAccount}
    />,
  );
}

describe("MonthGrid", () => {
  it("should_render_every_day_of_the_month", () => {
    renderGrid({ year: 2026, month: 7 });

    expect(screen.getByText("31")).toBeInTheDocument();
    expect(screen.getByText("Июль 2026")).toBeInTheDocument();
  });

  // Февраль 2026 начинается в воскресенье — максимальный сдвиг при неделе с Пн.
  it("should_offset_a_month_that_starts_on_sunday", () => {
    const { container } = renderGrid({ year: 2026, month: 2 });

    // 6 пустых ячеек до первого числа + 28 дней февраля.
    expect(container.querySelectorAll("[data-day-cell]")).toHaveLength(6 + 28);
  });

  it("should_show_an_empty_month_message_without_events", () => {
    renderGrid();

    expect(screen.getByText("В этом месяце дней рождения нет.")).toBeInTheDocument();
  });

  it("should_hide_the_empty_message_when_the_month_has_events", () => {
    const eventsByDay = new Map<string, BirthdayEvent[]>([
      [
        "07-16",
        [
          {
            account: account(1, "Иванов Иван"),
            monthDay: "07-16",
            birthDate: "1990-07-16",
            turningAge: 36,
          },
        ],
      ],
    ]);
    renderGrid({ eventsByDay });

    expect(screen.queryByText("В этом месяце дней рождения нет.")).not.toBeInTheDocument();
    expect(screen.getByText("Иванов")).toBeInTheDocument();
  });

  it("should_report_the_account_when_a_chip_is_clicked", async () => {
    const onSelectAccount = vi.fn();
    const eventsByDay = new Map<string, BirthdayEvent[]>([
      [
        "07-16",
        [
          {
            account: account(42, "Петров Пётр"),
            monthDay: "07-16",
            birthDate: "1990-07-16",
            turningAge: 36,
          },
        ],
      ],
    ]);
    renderGrid({ eventsByDay, onSelectAccount });

    await userEvent.click(screen.getByRole("button", { name: /Петров/ }));

    expect(onSelectAccount).toHaveBeenCalledWith(expect.objectContaining({ id: 42 }));
  });

  // День с событием должен читаться как отмеченный ещё до того, как читаешь
  // имена: иначе он ничем не отличается от пустой ячейки.
  it("should_mark_only_the_days_that_have_events", () => {
    const eventsByDay = new Map<string, BirthdayEvent[]>([
      [
        "07-09",
        [
          {
            account: account(1, "Иванов Иван"),
            monthDay: "07-09",
            birthDate: "1990-07-09",
            turningAge: 36,
          },
        ],
      ],
    ]);
    const { container } = renderGrid({ eventsByDay });

    const marked = container.querySelectorAll('[data-event-day="true"]');

    expect(marked).toHaveLength(1);
    expect(within(marked[0] as HTMLElement).getByText("9")).toBeInTheDocument();
  });

  it("should_highlight_today", () => {
    const { container } = renderGrid();
    const todayCell = container.querySelector(".ring-primary");

    expect(todayCell).not.toBeNull();
    expect(within(todayCell as HTMLElement).getByText("16")).toBeInTheDocument();
  });

  it("should_wire_the_navigation_controls", async () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    const onToday = vi.fn();
    renderGrid({ onPrev, onNext, onToday });

    await userEvent.click(screen.getByRole("button", { name: "Предыдущий месяц" }));
    await userEvent.click(screen.getByRole("button", { name: "Следующий месяц" }));
    await userEvent.click(screen.getByRole("button", { name: "Сегодня" }));

    expect(onPrev).toHaveBeenCalledOnce();
    expect(onNext).toHaveBeenCalledOnce();
    expect(onToday).toHaveBeenCalledOnce();
  });
});
