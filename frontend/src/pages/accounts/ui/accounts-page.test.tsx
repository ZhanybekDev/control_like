import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { pickDate, renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { AccountsPage } from "./accounts-page";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Admin session — the mutation controls (add button) only render for admins.
// Полный доступ: страница «Пользователи» вся под правами accounts.*
const adminUser = sessionFixture({ isSuperuser: true, role: "admin", roleName: "Администратор" });

describe("AccountsPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should show empty state when no accounts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("/auth/me") ? jsonResponse(adminUser) : jsonResponse([]),
      ),
    );
    renderWithProviders(<AccountsPage />);
    expect(
      await screen.findByText(/пока нет ни одного пользователя|no accounts yet/i),
    ).toBeInTheDocument();
  });

  it("should open the modal, create an account and close it", async () => {
    const created = {
      id: 1,
      username: "john",
      fullName: null,
      phone: "+996509311322",
      isActive: true,
      createdAt: "",
      updatedAt: "",
    };
    // Route by HTTP method instead of call order: the form now also reads the
    // accounts list, so the number of GETs is not fixed.
    let isCreated = false;
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (url.endsWith("/auth/me")) return jsonResponse(adminUser);
      if ((options?.method ?? "GET") === "POST") {
        isCreated = true;
        return jsonResponse(created);
      }
      return jsonResponse(isCreated ? [created] : []);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<AccountsPage />);
    const user = userEvent.setup();

    // Form lives in a modal — it is not in the DOM until the trigger is clicked.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(
      await screen.findByRole("button", {
        name: /добавить пользователя|add account/i,
      }),
    );

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/username/i), "john");
    // ПССИ is prefilled with the central-office default; PIN and birth date are
    // required, so the form stays invalid until they are filled.
    await user.type(within(dialog).getByLabelText(/^ПИН$/i), "20910200300383");
    // Дата только выбирается календарём — набрать её в поле нельзя.
    await pickDate(user, within(dialog).getByLabelText(/дата рождения/i), "1990-06-15");
    await user.type(within(dialog).getByLabelText(/телефон|phone/i), "+996509311322");
    await user.click(within(dialog).getByRole("button", { name: /добавить|add/i }));

    await waitFor(() => expect(screen.getByText("@john")).toBeInTheDocument());
    // Modal closes automatically after a successful create.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // The POST body must carry the new required fields (ПССИ / ПИН / дата рождения).
    const postCall = fetchMock.mock.calls.find(
      ([, options]) => (options?.method ?? "GET") === "POST",
    );
    expect(JSON.parse(postCall?.[1]?.body as string)).toMatchObject({
      username: "john",
      pssiName: "Центральный аппарат",
      pin: "20910200300383",
      birthDate: "1990-06-15",
      phone: "+996509311322",
    });
  });

  it("should keep the add button disabled while the PIN is not 14 digits", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/auth/me") ? jsonResponse(adminUser) : jsonResponse([]),
      ),
    );
    renderWithProviders(<AccountsPage />);
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", {
        name: /добавить пользователя|add account/i,
      }),
    );
    const dialog = await screen.findByRole("dialog");

    // Everything valid except the PIN (13 digits) → submit stays blocked.
    await user.type(within(dialog).getByLabelText(/username/i), "jane");
    await user.type(within(dialog).getByLabelText(/^ПИН$/i), "1234567890123");
    fireEvent.change(within(dialog).getByLabelText(/дата рождения/i), {
      target: { value: "1985-01-01" },
    });
    await user.type(within(dialog).getByLabelText(/телефон|phone/i), "+996509311322");

    expect(within(dialog).getByRole("button", { name: /добавить|add/i })).toBeDisabled();
    expect(within(dialog).getByText(/ровно 14 цифр/i)).toBeInTheDocument();
  });

  it("should block adding a login that already exists (case-insensitive)", async () => {
    const existing = {
      id: 1,
      username: "john",
      fullName: null,
      phone: "+996509311322",
      isActive: true,
      createdAt: "",
      updatedAt: "",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/auth/me") ? jsonResponse(adminUser) : jsonResponse([existing]),
      ),
    );

    renderWithProviders(<AccountsPage />);
    const user = userEvent.setup();

    await screen.findByText("@john"); // list loaded
    await user.click(
      await screen.findByRole("button", {
        name: /добавить пользователя|add account/i,
      }),
    );

    const dialog = await screen.findByRole("dialog");
    // Same login in a different case must be treated as a duplicate.
    await user.type(within(dialog).getByLabelText(/username/i), "JOHN");

    expect(within(dialog).getByText(/уже есть в списке|already in the list/i)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /добавить|add/i })).toBeDisabled();
  });
});
