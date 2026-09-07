import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { CENTRAL_OFFICE_PSSI_NAME } from "@/shared/lib";
import type { DirectoryEntry } from "@/entities/account";
import { BirthdayCarousel } from "./birthday-carousel";

const TODAY = new Date("2026-07-16T09:00:00+06:00");

function account(overrides: Partial<DirectoryEntry> & { id: number }): DirectoryEntry {
  return {
    username: `user${overrides.id}`,
    fullName: null,
    pssiName: CENTRAL_OFFICE_PSSI_NAME,
    secondedTo: null,
    birthDate: null,
    isActive: true,
    hasAvatar: false,
    updatedAt: "",
    ...overrides,
  };
}

const COLLEAGUES = [
  account({ id: 1, fullName: "Прошедший Пётр", birthDate: "1990-07-09" }),
  account({ id: 2, fullName: "Сегодняшний Семён", birthDate: "1986-07-16" }),
  account({ id: 3, fullName: "Будущий Борис", birthDate: "1994-07-23" }),
];

// `myAccount` = null означает логин без привязанной карточки сотрудника.
function stubApi(accounts: DirectoryEntry[], myAccount: DirectoryEntry | null = account({ id: 99 })) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      // Сессия обязательна: карточка коллеги спрашивает право `accounts.view`,
      // и без неё useHasPermission падает на пустых правах.
      const body = url.includes("/auth/me")
        ? sessionFixture()
        : url.includes("/accounts/me")
          ? myAccount
          : accounts;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
}

// jsdom не считает геометрию — все прямоугольники нулевые, и «какая карточка
// сейчас по центру» вычислить нечем. Раскладываем ленту руками: ширина 1000,
// карточки по 176 с шагом 200, в середине — карточка `centerIndex`.
const TRACK_WIDTH = 1000;
const CARD_WIDTH = 176;
const CARD_STEP = 200;

function layOutTrack(track: HTMLElement, centerIndex: number) {
  const rect = (left: number, width: number) =>
    ({ left, width, right: left + width, top: 0, bottom: 0, height: 0 }) as DOMRect;

  track.getBoundingClientRect = () => rect(0, TRACK_WIDTH);
  for (const [index, card] of Array.from(track.children).entries()) {
    const left = TRACK_WIDTH / 2 - CARD_WIDTH / 2 + (index - centerIndex) * CARD_STEP;
    (card as HTMLElement).getBoundingClientRect = () => rect(left, CARD_WIDTH);
  }
}

async function findTrack(): Promise<HTMLElement> {
  const region = await screen.findByRole("region", {
    name: "Дни рождения коллег",
  });
  const track = region.querySelector("ul");
  if (track === null) throw new Error("лента не отрисована");
  return track;
}

describe("BirthdayCarousel", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(TODAY);
    // jsdom не реализует прокрутку вовсе — подменяем, иначе вызов падает с
    // TypeError и роняет компонент.
    Element.prototype.scrollBy = vi.fn();
    Element.prototype.scrollTo = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("should_order_cards_from_past_through_today_to_upcoming", async () => {
    stubApi(COLLEAGUES);

    renderWithProviders(<BirthdayCarousel />);

    const region = await screen.findByRole("region", {
      name: "Дни рождения коллег",
    });
    const cards = within(region).getAllByRole("button", {
      name: /Прошедший|Сегодняшний|Будущий/,
    });
    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringContaining("Прошедший Пётр"),
      expect.stringContaining("Сегодняшний Семён"),
      expect.stringContaining("Будущий Борис"),
    ]);
  });

  it("should_label_each_card_by_its_distance_from_today", async () => {
    stubApi(COLLEAGUES);

    renderWithProviders(<BirthdayCarousel />);

    expect(await screen.findByText("Сегодня")).toBeInTheDocument();
    expect(screen.getByText("7 дней назад")).toBeInTheDocument();
    expect(screen.getByText("Через 7 дней")).toBeInTheDocument();
  });

  it("should_center_the_carousel_on_today_when_it_opens", async () => {
    stubApi(COLLEAGUES);

    renderWithProviders(<BirthdayCarousel />);
    await screen.findByText("Сегодня");

    expect(Element.prototype.scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ left: expect.any(Number) }),
    );
  });

  it("should_step_to_the_next_card_when_the_right_arrow_is_pressed", async () => {
    stubApi(COLLEAGUES);

    renderWithProviders(<BirthdayCarousel />);
    // Лента стоит на сегодняшнем дне рождения — среднем из трёх.
    layOutTrack(await findTrack(), 1);
    vi.mocked(Element.prototype.scrollTo).mockClear();

    await userEvent.click(screen.getByRole("button", { name: "Следующие дни рождения" }));

    expect(Element.prototype.scrollTo).toHaveBeenCalledWith({
      left: CARD_STEP,
      behavior: "smooth",
    });
  });

  it("should_step_to_the_previous_card_when_the_left_arrow_is_pressed", async () => {
    stubApi(COLLEAGUES);

    renderWithProviders(<BirthdayCarousel />);
    layOutTrack(await findTrack(), 1);
    vi.mocked(Element.prototype.scrollTo).mockClear();

    await userEvent.click(screen.getByRole("button", { name: "Предыдущие дни рождения" }));

    expect(Element.prototype.scrollTo).toHaveBeenCalledWith({
      left: -CARD_STEP,
      behavior: "smooth",
    });
  });

  it("should_stay_put_at_the_end_of_the_track", async () => {
    stubApi(COLLEAGUES);

    renderWithProviders(<BirthdayCarousel />);
    // Лента стоит на последней карточке — шагать вправо некуда.
    layOutTrack(await findTrack(), 2);
    vi.mocked(Element.prototype.scrollTo).mockClear();

    await userEvent.click(screen.getByRole("button", { name: "Следующие дни рождения" }));

    expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
  });

  it("should_open_the_details_dialog_when_a_card_is_pressed", async () => {
    stubApi(COLLEAGUES);

    renderWithProviders(<BirthdayCarousel />);
    await userEvent.click(await screen.findByRole("button", { name: /Сегодняшний Семён/ }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("should_explain_itself_when_the_login_has_no_employee_card", async () => {
    stubApi(COLLEAGUES, null);

    renderWithProviders(<BirthdayCarousel />);

    expect(await screen.findByRole("link", { name: "откройте профиль" })).toHaveAttribute(
      "href",
      "/profile",
    );
  });

  it("should_show_a_placeholder_in_the_middle_when_nobody_celebrates_today", async () => {
    stubApi([
      account({ id: 1, fullName: "Прошедший Пётр", birthDate: "1990-07-09" }),
      account({ id: 2, fullName: "Будущий Борис", birthDate: "1994-07-23" }),
    ]);

    renderWithProviders(<BirthdayCarousel />);

    expect(await screen.findByText("Никто не празднует день рождения")).toBeInTheDocument();
    // Заглушка стоит между прошедшим и предстоящим, а не с краю.
    const track = await findTrack();
    const label = (slide: Element) => {
      const text = slide.textContent ?? "";
      if (text.includes("Никто не празднует")) return "сегодня";
      // В начало текста попадают инициалы аватара, поэтому ищем вхождением.
      return text.includes("Прошедший Пётр") ? "прошедший" : "будущий";
    };

    expect(Array.from(track.children).map(label)).toEqual(["прошедший", "сегодня", "будущий"]);
  });

  it("should_omit_the_placeholder_when_someone_celebrates_today", async () => {
    stubApi(COLLEAGUES);

    renderWithProviders(<BirthdayCarousel />);
    await screen.findByText("Сегодня");

    expect(screen.queryByText("Никто не празднует день рождения")).not.toBeInTheDocument();
  });

  it("should_put_the_placeholder_last_when_every_birthday_has_passed", async () => {
    stubApi([account({ id: 1, fullName: "Прошедший Пётр", birthDate: "1990-07-09" })]);

    renderWithProviders(<BirthdayCarousel />);
    await screen.findByText("Никто не празднует день рождения");

    const track = await findTrack();
    expect(track.children).toHaveLength(2);
    expect(track.children[1].textContent).toContain("Никто не празднует");
  });

  it("should_say_so_when_nobody_has_a_birth_date", async () => {
    stubApi([account({ id: 1, fullName: "Без даты" })]);

    renderWithProviders(<BirthdayCarousel />);

    expect(await screen.findByText(/Дни рождения появятся/)).toBeInTheDocument();
  });
});
