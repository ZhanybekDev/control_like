import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import type { Account } from "@/entities/account";
import { AccountRoleSelect } from "./account-role-select";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Варианты в списке приходят с сервера — роли заводит администратор, и жёсткого
// перечня в компоненте больше нет.
const ROLES = [
  {
    id: 1,
    code: "user",
    name: "Сотрудник",
    isSystem: true,
    isSuperuser: false,
    isDefault: true,
    permissions: [],
    memberCount: 8,
  },
  {
    id: 2,
    code: "admin",
    name: "Администратор",
    isSystem: true,
    isSuperuser: true,
    isDefault: false,
    permissions: [],
    memberCount: 3,
  },
];

// Список ролей нужен каждому рендеру; PATCH перехватывается отдельно там, где
// он проверяется.
function stubRoles(onPatch?: (url: string, options?: RequestInit) => void): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "PATCH") {
        onPatch?.(String(url), options);
        return jsonResponse({ ...account, role: "admin" });
      }
      return jsonResponse(ROLES);
    }),
  );
}

const account: Account = {
  id: 5,
  username: "ivan",
  fullName: "Иван Иванов",
  pssiName: "ПССИ",
  position: null,
  pin: null,
  birthDate: null,
  telegramUsername: null,
  telegramChatId: null,
  phone: "+996700000000",
  isActive: true,
  isContractor: false,
  role: "user",
  isSubscribed: null,
  subscriptionCheckedAt: null,
  createdAt: "",
  updatedAt: "",
};

describe("AccountRoleSelect", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_offer_every_role_the_server_returns", async () => {
    stubRoles();
    renderWithProviders(<AccountRoleSelect account={account} currentUsername="admin" />);

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(ROLES.length));
    expect(screen.getByRole("option", { name: "Администратор" })).toBeInTheDocument();
  });

  // У аккаунта без логина роли ещё нет: показываем ту, что он получит, когда
  // логин появится, — роль по умолчанию с сервера.
  it("should_fall_back_to_the_default_role_for_an_account_with_no_login", async () => {
    stubRoles();
    renderWithProviders(
      <AccountRoleSelect account={{ ...account, role: undefined }} currentUsername="admin" />,
    );

    await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue("user"));
  });

  it("should_show_the_role_the_account_actually_holds", async () => {
    stubRoles();
    renderWithProviders(
      <AccountRoleSelect account={{ ...account, role: "admin" }} currentUsername="admin" />,
    );

    await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue("admin"));
  });

  it("should_disable_the_dropdown_for_the_current_user_no_self_demotion", () => {
    stubRoles();
    renderWithProviders(<AccountRoleSelect account={account} currentUsername="ivan" />);

    expect(screen.getByRole("combobox")).toBeDisabled();
  });

  // Администраторы в роли `admin` равны и могли бы разжаловать друг друга.
  // Владелец — исключение: его роль не меняет никто, и список заблокирован,
  // чтобы человек не упирался в отказ сервера.
  it("should_disable_the_dropdown_for_the_owner_even_for_another_admin", () => {
    stubRoles();
    renderWithProviders(
      <AccountRoleSelect
        account={{ ...account, role: "admin", isOwner: true }}
        currentUsername="somebody_else"
      />,
    );

    const select = screen.getByRole("combobox");
    expect(select).toBeDisabled();
    expect(select).toHaveAttribute(
      "title",
      "Владелец системы — эту роль не меняет никто",
    );
  });

  it("should_patch_the_account_role_on_change", async () => {
    let patched: { url: string; method?: string } | undefined;
    stubRoles((url, options) => {
      patched = { url, method: options?.method };
    });

    renderWithProviders(<AccountRoleSelect account={account} currentUsername="admin" />);
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "Администратор" })).toBeInTheDocument(),
    );
    await userEvent.selectOptions(screen.getByRole("combobox"), "admin");

    await waitFor(() => expect(patched).toBeDefined());
    expect(patched?.url).toContain("/accounts/5/role");
    expect(patched?.method).toBe("PATCH");
  });
});
