import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { AppHeader } from "./app-header";

const FULL_NAME = "Иванов Иван Иванович";

function stubApi(account: { fullName: string } | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes("/accounts/me")
        ? account
        : { id: 1, username: "ivanov", role: "user", mustChangePassword: false };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
}

async function openProfileMenu() {
  await userEvent.click(await screen.findByRole("button", { name: `Меню профиля: ${FULL_NAME}` }));
  return within(await screen.findByRole("menu"));
}

describe("AppHeader", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_show_full_name_when_account_is_linked", async () => {
    stubApi({ fullName: FULL_NAME });

    renderWithProviders(<AppHeader onMenu={() => {}} />);

    expect(
      await screen.findByRole("button", { name: `Меню профиля: ${FULL_NAME}` }),
    ).toBeInTheDocument();
  });

  it("should_fall_back_to_login_when_account_is_missing", async () => {
    stubApi(null);

    renderWithProviders(<AppHeader onMenu={() => {}} />);

    expect(await screen.findByRole("button", { name: "Меню профиля: ivanov" })).toBeInTheDocument();
  });

  it("should_offer_profile_and_logout_in_the_profile_menu", async () => {
    stubApi({ fullName: FULL_NAME });

    renderWithProviders(<AppHeader onMenu={() => {}} />);
    const menu = await openProfileMenu();

    expect(menu.getByRole("menuitem", { name: "Мой профиль" })).toBeVisible();
    expect(menu.getByRole("menuitem", { name: "Выйти" })).toBeVisible();
  });

  it("should_go_to_the_profile_page_when_the_menu_item_is_chosen", async () => {
    stubApi({ fullName: FULL_NAME });

    renderWithProviders(
      <>
        <AppHeader onMenu={() => {}} />
        <Routes>
          <Route path="/profile" element={<p>Обо мне</p>} />
          <Route path="/" element={<p>Главная</p>} />
        </Routes>
      </>,
      { route: "/" },
    );
    const menu = await openProfileMenu();
    await userEvent.click(menu.getByRole("menuitem", { name: "Мой профиль" }));

    expect(await screen.findByText("Обо мне")).toBeInTheDocument();
  });

  it("should_log_out_when_the_menu_item_is_chosen", async () => {
    stubApi({ fullName: FULL_NAME });

    renderWithProviders(<AppHeader onMenu={() => {}} />);
    const menu = await openProfileMenu();
    await userEvent.click(menu.getByRole("menuitem", { name: "Выйти" }));

    expect(
      vi.mocked(fetch).mock.calls.some(([url, init]) => {
        const method = (init as RequestInit | undefined)?.method;
        return String(url).includes("/auth/logout") && method === "POST";
      }),
    ).toBe(true);
  });

  it("should_open_the_proposal_dialog_from_the_header", async () => {
    stubApi({ fullName: FULL_NAME });

    renderWithProviders(<AppHeader onMenu={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Оставить предложение" }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("should_call_onMenu_when_the_burger_is_pressed", async () => {
    stubApi(null);
    const onMenu = vi.fn();

    renderWithProviders(<AppHeader onMenu={onMenu} />);
    await userEvent.click(screen.getByRole("button", { name: "Открыть меню" }));

    expect(onMenu).toHaveBeenCalledTimes(1);
  });
});
