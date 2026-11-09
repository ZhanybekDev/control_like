import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/shared/lib/test-utils";
import type { Account } from "@/entities/account";

// Справочники и фото тянут свои запросы — здесь проверяется только телефон.
vi.mock("@/entities/config-option", () => ({
  ConfigOptionSelect: ({
    id,
    value,
    ariaLabel,
    onChange,
  }: {
    id?: string;
    value: string;
    ariaLabel?: string;
    onChange: (value: string) => void;
  }) => (
    <select
      id={id}
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value={value}>{value}</option>
    </select>
  ),
}));

vi.mock("@/features/edit-my-avatar", () => ({
  MyAvatarEditor: () => null,
}));

import { EditMyProfileDialog } from "./edit-my-profile-dialog";

const account: Account = {
  id: 7,
  username: "john.doe",
  fullName: "Иван Иванов",
  pssiName: "Центральный аппарат",
  position: "SMM-специалист",
  birthDate: "1990-06-15",
  telegramUsername: null,
  telegramChatId: null,
  phone: "+996509311322",
  isActive: true,
  isContractor: false,
  isSubscribed: null,
  subscriptionCheckedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

async function openDialog(phone: string) {
  renderWithProviders(
    <EditMyProfileDialog account={{ ...account, phone }} trigger={<button>Открыть</button>} />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Открыть" }));
}

describe("EditMyProfileDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("prefills a canonical phone in the mask", async () => {
    vi.stubGlobal("fetch", vi.fn());
    await openDialog("+996509311322");

    expect(screen.getByLabelText("WhatsApp")).toHaveValue("(509) 31-13-22");
    expect(screen.queryByText(/не в формате \+996/)).not.toBeInTheDocument();
  });

  // «+79161234567» маской стал бы правдоподобным кыргызским номером, и
  // сохранение профиля молча переписало бы ключ входа.
  it("does not guess a stored phone outside +996 and blocks a silent overwrite", async () => {
    vi.stubGlobal("fetch", vi.fn());
    await openDialog("+79161234567");

    expect(screen.getByLabelText("WhatsApp")).toHaveValue("");
    expect(
      screen.getByText("Сохранённый номер «+79161234567» не в формате +996 — введите номер заново."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /сохранить/i })).toBeDisabled();
  });
});
