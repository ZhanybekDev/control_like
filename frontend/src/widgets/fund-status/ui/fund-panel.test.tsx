import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { CENTRAL_OFFICE_PSSI_NAME } from "@/shared/lib";
import type { Account } from "@/entities/account";
import type { FundContribution, FundSetting } from "@/entities/fund";
import { FundPanel } from "./fund-panel";

function account(
  id: number,
  fullName: string,
  pssiName = CENTRAL_OFFICE_PSSI_NAME,
  isActive = true,
): Account {
  return {
    id,
    username: `user${id}`,
    fullName,
    pssiName,
    position: null,
    pin: null,
    birthDate: null,
    telegramUsername: null,
    telegramChatId: null,
    phone: "+996700000000",
    isActive,
    isContractor: false,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: "",
    updatedAt: "",
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubApi({
  accounts = [],
  settings = null,
  contributions = [],
  contributionsStatus = 200,
}: {
  accounts?: Account[];
  settings?: FundSetting | null;
  contributions?: FundContribution[];
  contributionsStatus?: number;
} = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/fund/contributions")) {
        return Promise.resolve(
          contributionsStatus === 200
            ? jsonResponse(contributions)
            : jsonResponse({ message: "boom" }, contributionsStatus),
        );
      }
      if (url.includes("/fund/settings")) {
        return Promise.resolve(jsonResponse(settings));
      }
      return Promise.resolve(jsonResponse(accounts));
    }),
  );
}

describe("FundPanel", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-08-05T09:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("should prompt to configure the collection when no amount is set", async () => {
    stubApi({ settings: null });
    renderWithProviders(<FundPanel />);

    expect(await screen.findByText(/Сбор не настроен/)).toBeInTheDocument();
  });

  it("should show the single shared amount once set", async () => {
    stubApi({ settings: { amount: 500, hasQr: true } });
    renderWithProviders(<FundPanel />);

    expect(await screen.findByText(/500 сом с человека/)).toBeInTheDocument();
  });

  // Сбор общий: список один на всех, без деления по подразделениям.
  it("should list everyone regardless of their unit", async () => {
    stubApi({
      accounts: [account(1, "Центральный Центр"), account(2, "Ошский Октябрь", "ПССИ Ош")],
      settings: { amount: 500, hasQr: true },
    });
    renderWithProviders(<FundPanel />);

    expect(await screen.findByText("Центральный Центр")).toBeInTheDocument();
    expect(screen.getByText("Ошский Октябрь")).toBeInTheDocument();
  });

  it("should split people into paid and unpaid", async () => {
    stubApi({
      accounts: [account(1, "Заплатил Пётр"), account(2, "Должник Дмитрий")],
      settings: { amount: 500, hasQr: true },
      contributions: [{ id: 10, accountId: 1, paidAt: "2026-08-03T09:00:00Z", hasReceipt: true }],
    });
    renderWithProviders(<FundPanel />);

    expect(await screen.findByText("Заплатил Пётр")).toBeInTheDocument();
    expect(screen.getByText("Должник Дмитрий")).toBeInTheDocument();
    expect(screen.getByText("Скинулись").parentElement).toHaveTextContent("1");
  });

  it("should exclude deactivated employees", async () => {
    stubApi({
      accounts: [
        account(1, "Активный Артём"),
        account(2, "Уволенный Ульян", CENTRAL_OFFICE_PSSI_NAME, false),
      ],
      settings: { amount: 500, hasQr: true },
    });
    renderWithProviders(<FundPanel />);

    await screen.findByText("Активный Артём");

    expect(screen.queryByText("Уволенный Ульян")).not.toBeInTheDocument();
  });

  it("should report a failure to load contributions explicitly", async () => {
    stubApi({
      settings: { amount: 500, hasQr: true },
      contributionsStatus: 500,
    });
    renderWithProviders(<FundPanel />);

    expect(await screen.findByText("Не удалось загрузить взносы.")).toBeInTheDocument();
  });
});
