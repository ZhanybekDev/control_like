import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { SidebarContent } from "./sidebar-content";

// Links shown to every authenticated user.
const NAV_LABELS = ["Главная", "Мой профиль", "Задания", "Календарь", "О программе"];
// Пункты, которые видно только с соответствующим правом.
const GATED_LABELS = ["Пользователи", "Мониторинг", "Конфигурация", "Видеоотчёты"];
const GATED_PERMISSIONS = [
  "accounts.view",
  "monitoring.view",
  "configuration.view",
  "videoReports.view",
];

function stubSession(permissions: string[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(sessionFixture({ permissions })), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
}

describe("SidebarContent", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_render_a_link_for_every_nav_item", () => {
    renderWithProviders(<SidebarContent />);

    for (const label of NAV_LABELS) {
      expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
    }
  });

  it("should_hide_gated_links_from_a_user_without_the_permission", () => {
    renderWithProviders(<SidebarContent />);

    for (const label of GATED_LABELS) {
      expect(screen.queryByRole("link", { name: label })).not.toBeInTheDocument();
    }
  });

  it("should_show_a_gated_link_once_its_permission_is_granted", async () => {
    stubSession(GATED_PERMISSIONS);
    renderWithProviders(<SidebarContent />);

    // Дожидаемся сессии, затем каждый пункт с выданным правом на месте.
    expect(await screen.findByRole("link", { name: "Конфигурация" })).toBeInTheDocument();
    for (const label of GATED_LABELS) {
      expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
    }
  });

  // Полный доступ отвечает «да» на любое право, включая те, которых у роли нет
  // в списке, — иначе администратор не увидел бы страницу, добавленную позже.
  it("should_show_every_gated_link_to_a_superuser_role", async () => {
    stubSession([]);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(sessionFixture({ isSuperuser: true, permissions: [] })), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    renderWithProviders(<SidebarContent />);

    expect(await screen.findByRole("link", { name: "Роли и доступы" })).toBeInTheDocument();
    for (const label of GATED_LABELS) {
      expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
    }
  });

  it("should_mark_only_the_current_route_as_active", () => {
    // MemoryRouter defaults to '/', so "Главная" is the active page.
    renderWithProviders(<SidebarContent />);

    expect(screen.getByRole("link", { name: "Главная" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Задания" })).not.toHaveAttribute("aria-current");
  });
});
