import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  pickDate,
  pickOption,
  renderWithProviders,
} from "@/shared/lib/test-utils";
import { AboutMePage } from "./about-me-page";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const user = {
  id: 5,
  username: "ivan_tg",
  role: "user",
  createdAt: "2026-06-04T10:00:00.000Z",
};

const admin = {
  id: 1,
  username: "admin",
  role: "admin",
  createdAt: "2026-06-04T10:00:00.000Z",
};

const account = {
  id: 42,
  username: "ivanov",
  fullName: "Иван Иванов",
  pssiName: "Центральный аппарат",
  position: "IT специалист",
  pin: "20910200300383",
  birthDate: "2003-10-09",
  telegramUsername: "ivan_tg",
  telegramChatId: null,
  phone: "+996509311322",
  isActive: true,
  isSubscribed: null,
  subscriptionCheckedAt: null,
  hasAvatar: false,
  createdAt: "2026-06-04T10:00:00.000Z",
  updatedAt: "2026-06-04T10:00:00.000Z",
};

describe("AboutMePage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders the linked account and edits only the safe fields", async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({
          url,
          method: init?.method ?? "GET",
          body: init?.body ? JSON.parse(init.body as string) : undefined,
        });
        if (url.endsWith("/users/me")) return jsonResponse(user);
        if (url.endsWith("/accounts/me")) return jsonResponse(account);
        return jsonResponse({}, 404);
      }),
    );

    renderWithProviders(<AboutMePage />);

    // The heading is the person's full name, not their login.
    expect(await screen.findByRole("heading", { name: "Иван Иванов" })).toBeInTheDocument();
    // The login is still shown, de-emphasised.
    expect(screen.getByText("ivan_tg")).toBeInTheDocument();
    expect(screen.getByText("@ivanov")).toBeInTheDocument();

    // Enter edit mode and change a safe field.
    await userEvent.click(screen.getByRole("button", { name: /Редактировать/ }));
    const fullName = screen.getByLabelText("ФИО");
    await userEvent.clear(fullName);
    await userEvent.type(fullName, "Пётр Петров");
    await userEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    const patch = await waitFor(() => {
      const found = calls.find((c) => c.method === "PATCH" && c.url.endsWith("/accounts/me"));
      if (!found) throw new Error("no PATCH yet");
      return found;
    });
    const body = patch.body as Record<string, unknown>;
    expect(body.fullName).toBe("Пётр Петров");
    expect(body.pssiName).toBe("Центральный аппарат");
    expect(body.phone).toBe("+996509311322");
    // Identity / permission fields are never part of a self-edit request.
    expect(body).not.toHaveProperty("username");
    expect(body).not.toHaveProperty("telegramUsername");
    expect(body).not.toHaveProperty("isActive");
    expect(body).not.toHaveProperty("role");
  });

  // Бот сохраняет чат, а @username в Telegram необязателен — привязанный
  // сотрудник без хэндла не должен читать «—» и кнопку «Подключить».
  it("does not offer Telegram linking in the personal profile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/users/me")) return jsonResponse(user);
        if (url.endsWith("/accounts/me"))
          return jsonResponse({
            ...account,
            telegramUsername: null,
            telegramChatId: "123456789",
          });
        if (url.endsWith("/telegram/bot"))
          return jsonResponse({ link: "https://t.me/control_like_bot" });
        // Своя кнопка берёт персональную ссылку с токеном: по ней бот сразу
        // знает, кого привязывать.
        if (url.endsWith("/telegram/link"))
          return jsonResponse({
            link: "https://t.me/control_like_bot?start=tok123",
          });
        return jsonResponse({}, 404);
      }),
    );

    renderWithProviders(<AboutMePage />);

    await screen.findByRole("heading", { name: "Иван Иванов" });
    expect(screen.queryByText("Telegram")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /через бота/ })).not.toBeInTheDocument();
  });

  it('shows a "not linked" note when the login has no account', async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/users/me")) return jsonResponse(admin);
        if (url.endsWith("/accounts/me")) return jsonResponse(null);
        return jsonResponse({}, 404);
      }),
    );

    renderWithProviders(<AboutMePage />);

    expect(await screen.findByText(/Профиль не привязан к аккаунту/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Редактировать/ })).not.toBeInTheDocument();
  });

  // Фото сотрудник ставит себе сам: до этого за собственным лицом приходилось
  // идти к администратору. Право `accounts.manage` тут не нужно — аккаунт
  // сервер берёт из сессии.
  it("lets the employee set their own photo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/users/me")) return jsonResponse(user);
        if (url.endsWith("/accounts/me")) return jsonResponse(account);
        return jsonResponse({}, 404);
      }),
    );

    renderWithProviders(<AboutMePage />);
    // Управление фото живёт в форме под карандашом, а не в шапке: иначе кнопки
    // висели бы рядом с именем и у того, кто просто смотрит свою карточку.
    await userEvent.click(
      await screen.findByRole("button", { name: /Редактировать/ }),
    );

    expect(
      await screen.findByRole("button", { name: /Загрузить фото/ }),
    ).toBeInTheDocument();
  });

  // Служебному логину без карточки ставить фото некуда: сервер ответил бы 404,
  // а кнопка обещала бы работу, которой не будет.
  it("offers no photo controls to a login with no account", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/users/me")) return jsonResponse(admin);
        if (url.endsWith("/accounts/me")) return jsonResponse(null);
        return jsonResponse({}, 404);
      }),
    );

    renderWithProviders(<AboutMePage />);

    expect(await screen.findByText(/Профиль не привязан/)).toBeInTheDocument();
    // Ни кнопки правки, ни управления фото: править нечего.
    expect(
      screen.queryByRole("button", { name: /Редактировать/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Загрузить фото/ }),
    ).not.toBeInTheDocument();
  });
  // Видимость Instagram — решение о приватности: оно видно прямо в карточке и
  // сохраняется само, без «Редактировать» и «Сохранить».
  it("toggles the Instagram visibility straight from the card", async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({
          url,
          method: init?.method ?? "GET",
          body: init?.body ? JSON.parse(init.body as string) : undefined,
        });
        if (url.endsWith("/users/me")) return jsonResponse(user);
        if (url.endsWith("/accounts/me")) return jsonResponse({ ...account, showsInstagram: true });
        return jsonResponse({}, 404);
      }),
    );

    renderWithProviders(<AboutMePage />);

    const toggle = await screen.findByRole("switch", {
      name: /Показывать мой Instagram/,
    });
    expect(toggle).toBeChecked();

    await userEvent.click(toggle);

    const patch = await waitFor(() => {
      const found = calls.find((c) => c.method === "PATCH" && c.url.endsWith("/accounts/me"));
      if (!found) throw new Error("no PATCH yet");
      return found;
    });
    // Уходит только видимость: карточку целиком переключатель не переписывает.
    expect(patch.body).toEqual({ showsInstagram: false });
  });

  it("says so when the visibility could not be saved", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/users/me")) return jsonResponse(user);
        if ((init?.method ?? "GET") === "PATCH") return jsonResponse({ message: "Сервер недоступен" }, 500);
        if (url.endsWith("/accounts/me")) return jsonResponse({ ...account, showsInstagram: true });
        return jsonResponse({}, 404);
      }),
    );

    renderWithProviders(<AboutMePage />);
    await userEvent.click(
      await screen.findByRole("switch", { name: /Показывать мой Instagram/ }),
    );

    // Молчаливый откат переключателя человек прочитал бы как «сохранилось».
    expect(await screen.findByText(/Не удалось сохранить/)).toBeInTheDocument();
  });
  // Командировку сотрудник оформляет себе сам: кадровик не всегда рядом, а
  // работать в другом районе человек начинает сегодня.
  it("lets the employee record their own secondment", async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({
          url,
          method: init?.method ?? "GET",
          body: init?.body ? JSON.parse(init.body as string) : undefined,
        });
        if (url.endsWith("/users/me")) return jsonResponse(user);
        if (url.endsWith("/accounts/me")) return jsonResponse(account);
        if (url.endsWith("/config-options")) return jsonResponse([
          { id: 1, category: "subdivision", value: "ПССИ Нарын" },
          { id: 2, category: "subdivision", value: "Центральный аппарат" },
        ]);
        return jsonResponse({}, 404);
      }),
    );

    renderWithProviders(<AboutMePage />);
    const person = userEvent.setup();

    await person.click(await screen.findByRole("button", { name: /Редактировать/ }));
    await pickOption(
      person,
      screen.getByLabelText("Район командировки"),
      /^ПССИ Нарын/,
    );
    await pickDate(person, screen.getByLabelText("Дата отъезда"), "2026-09-10");
    await person.click(screen.getByRole("button", { name: /Сохранить/ }));

    const patch = await waitFor(() => {
      const found = calls.find(
        (c) => c.method === "PATCH" && c.url.endsWith("/accounts/me"),
      );
      if (!found) throw new Error("no PATCH yet");
      return found;
    });
    expect(patch.body).toMatchObject({
      secondedTo: "ПССИ Нарын",
      secondedFrom: "2026-09-10",
      // Срок не назначен — это законная бессрочная командировка.
      secondedUntil: null,
    });
  });
});
