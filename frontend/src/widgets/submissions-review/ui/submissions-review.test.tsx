import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { SubmissionsReview } from "./submissions-review";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const submission = {
  id: 7,
  fullName: "Иванов Иван",
  whatsapp: "+996509311322",
  pssiName: "Маркетинг",
  position: "SMM",
  birthDate: "1990-06-15",
  telegramUsername: "ivan_tg",
  instagramUsername: "john.doe",
  status: "pending",
  createdAt: "2026-06-18T09:00:00.000Z",
  updatedAt: "2026-06-18T09:00:00.000Z",
};

// Модерация заявок закрыта правом accounts.manage: без него виджет показал бы
// список без кнопок, и проверять было бы нечего.
const ADMIN_SESSION = sessionFixture({
  role: "admin",
  roleName: "Администратор",
  isSuperuser: true,
});

describe("SubmissionsReview", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should render a pending submission with all fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("/auth/me") ? jsonResponse(ADMIN_SESSION) : jsonResponse([submission]),
      ),
    );
    renderWithProviders(<SubmissionsReview />);

    expect(await screen.findByText("Иванов Иван")).toBeInTheDocument();
    expect(screen.getByText("@john.doe")).toBeInTheDocument();
    expect(screen.getByText("+996509311322")).toBeInTheDocument();
    expect(screen.getByText("Маркетинг")).toBeInTheDocument();
    expect(screen.getByText("SMM")).toBeInTheDocument();
    expect(screen.getByText("15.06.1990")).toBeInTheDocument();
    expect(screen.getByText("@ivan_tg")).toBeInTheDocument();
    expect(screen.queryByText(/ПИН/)).not.toBeInTheDocument();
    expect(screen.getByText(/на модерации/i)).toBeInTheDocument();
  });

  it("should let an admin moderate a request that never confirmed Telegram", async () => {
    const unconfirmed = {
      ...submission,
      id: 9,
      status: "awaiting_telegram",
      telegramUsername: null,
    };
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).endsWith("/auth/me")) {
        return jsonResponse(ADMIN_SESSION);
      }
      return jsonResponse([unconfirmed]);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<SubmissionsReview />);

    expect(await screen.findByText("Без Telegram")).toBeInTheDocument();
    expect(screen.getByText(/не подтвердил Telegram/i)).toBeInTheDocument();
    // Actionable: the applicant was told their request is being reviewed.
    expect(await screen.findByRole("button", { name: /принять/i })).toBeInTheDocument();
  });

  it("should approve a submission via the approve endpoint", async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      // Moderation actions only render for admins.
      if (String(url).endsWith("/auth/me")) {
        return jsonResponse(ADMIN_SESSION);
      }
      if (String(url).endsWith("/submissions/7/approve")) {
        return jsonResponse({ id: 42, username: "john.doe" });
      }
      if ((options?.method ?? "GET") === "GET") {
        return jsonResponse([submission]);
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<SubmissionsReview />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /принять/i }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, opts]) =>
            String(url).endsWith("/submissions/7/approve") &&
            (opts as RequestInit | undefined)?.method === "POST",
        ),
      ).toBe(true),
    );
  });

  const approveFailingWith = (body: unknown) =>
    vi.fn(async (url: string, options?: RequestInit) => {
      if (String(url).endsWith("/auth/me")) {
        return jsonResponse(ADMIN_SESSION);
      }
      if (String(url).endsWith("/submissions/7/approve") && options?.method === "POST") {
        return jsonResponse(body, 409);
      }
      return jsonResponse([submission]);
    });

  // Instagram-логин заявки совпал с чужим ключом логина (Telegram-хэндлом
  // сотрудника или логином без карточки): модератор должен понять, что занят
  // логин, а не искать карточку с таким Instagram.
  it("should explain a login key taken by another employee", async () => {
    vi.stubGlobal(
      "fetch",
      approveFailingWith({
        statusCode: 409,
        code: "LOGIN_TAKEN",
        message: 'Логин "john.doe" уже занят другим сотрудником',
      }),
    );

    renderWithProviders(<SubmissionsReview />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /принять/i }));

    expect(
      await screen.findByText(
        "Этот логин уже занят другим сотрудником (его Instagram- или Telegram-логином).",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/уже добавлен/i)).not.toBeInTheDocument();
  });

  it("should keep the duplicate message for a conflict without a code", async () => {
    vi.stubGlobal(
      "fetch",
      approveFailingWith({ statusCode: 409, message: 'Account "john.doe" already exists' }),
    );

    renderWithProviders(<SubmissionsReview />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /принять/i }));

    expect(
      await screen.findByText("Пользователь с таким username уже добавлен."),
    ).toBeInTheDocument();
  });
});
