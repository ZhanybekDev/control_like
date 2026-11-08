import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickDate, renderWithProviders } from "@/shared/lib/test-utils";
import { Button, ToastProvider } from "@/shared/ui";
import type { ReactElement } from "react";
import type { EmploymentContract } from "@/entities/employment-contract";
import { ContractFormDialog } from "./contract-form-dialog";


// Договоры сообщают об итоге тостом: без провайдера useToast бросает.
const renderWithToasts = (ui: ReactElement) =>
  renderWithProviders(<ToastProvider>{ui}</ToastProvider>);
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const contract: EmploymentContract = {
  id: 3,
  fullName: "Иван Иванов",
  position: "Специалист",
  district: "Центральный аппарат",
  number: "К-1",
  startDate: "2026-06-01",
  endDate: "2026-08-31",
  terminatedOn: null,
  terminationReason: null,
  note: null,
  status: "expiring",
  daysLeft: 14,
  extensions: [],
  createdAt: "2026-06-01T00:00:00.000Z",
};

// Должность и район выбираются из справочника, а не вводятся руками.
const configOptions = [
  { id: 1, category: "position", value: "Бухгалтер" },
  { id: 2, category: "position", value: "Специалист" },
  { id: 3, category: "subdivision", value: "Ленинский район" },
  { id: 4, category: "subdivision", value: "Центральный аппарат" },
];

function stubApi() {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      if ((options?.method ?? "GET") !== "GET") {
        calls.push({
          url,
          body: options?.body ? JSON.parse(String(options.body)) : null,
        });
        return jsonResponse(contract);
      }
      return jsonResponse(configOptions);
    }),
  );
  return calls;
}

async function fillPerson(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("ФИО"), "Пётр Петров");
  await user.click(screen.getByLabelText("Должность"));
  await user.click(await screen.findByText("Бухгалтер"));
  await user.click(screen.getByLabelText("Район"));
  await user.click(await screen.findByText("Ленинский район"));
}

describe("ContractFormDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_take_the_person_data_by_hand_without_picking_anyone", async () => {
    // Контрактника в системе нет — выбирать не из кого, поэтому список
    // сотрудников в форме отсутствует как таковой.
    const calls = stubApi();
    renderWithToasts(
      <ContractFormDialog mode={{ kind: "create" }} trigger={<Button>Оформить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Оформить" }));

    expect(screen.queryByLabelText("Сотрудник")).not.toBeInTheDocument();

    await fillPerson(user);
    await pickDate(user, screen.getByLabelText("Действует с"), "2026-09-01");
    await user.click(screen.getByRole("button", { name: "3 мес." }));
    await user.click(screen.getByRole("button", { name: /Оформить$/ }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({
      fullName: "Пётр Петров",
      position: "Бухгалтер",
      district: "Ленинский район",
      startDate: "2026-09-01",
      endDate: "2026-11-30",
    });
  });

  it("should_keep_submit_disabled_until_every_required_field_is_filled", async () => {
    stubApi();
    renderWithToasts(
      <ContractFormDialog mode={{ kind: "create" }} trigger={<Button>Оформить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Оформить" }));

    const submit = screen.getByRole("button", { name: /Оформить$/ });
    expect(submit).toBeDisabled();

    await fillPerson(user);
    // Даты ещё не заданы — кнопка обязана остаться закрытой.
    expect(submit).toBeDisabled();

    await pickDate(user, screen.getByLabelText("Действует с"), "2026-09-01");
    await user.click(screen.getByRole("button", { name: "3 мес." }));
    expect(submit).toBeEnabled();
  });

  it("should_not_fill_the_end_date_by_itself_when_a_start_date_is_picked", async () => {
    stubApi();
    renderWithToasts(
      <ContractFormDialog mode={{ kind: "create" }} trigger={<Button>Оформить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Оформить" }));
    await pickDate(user, screen.getByLabelText("Действует с"), "2026-06-01");

    expect(screen.getByLabelText("по")).toHaveValue("");
  });

  it("should_prefill_the_existing_values_when_editing", async () => {
    const calls = stubApi();
    renderWithToasts(
      <ContractFormDialog mode={{ kind: "edit", contract }} trigger={<Button>Изменить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Изменить" }));

    expect(screen.getByLabelText("Должность")).toHaveTextContent("Специалист");
    expect(screen.getByLabelText("Район")).toHaveTextContent("Центральный аппарат");
    expect(screen.getByLabelText("по")).toHaveValue("31.08.2026");

    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].url).toContain("/contracts/3");
  });

  it("should_show_the_server_error_instead_of_closing_silently", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, options?: RequestInit) => {
        if ((options?.method ?? "GET") !== "GET") {
          return jsonResponse({ message: "У сотрудника уже есть контракт на этот период" }, 409);
        }
        return jsonResponse(configOptions);
      }),
    );
    renderWithToasts(
      <ContractFormDialog mode={{ kind: "create" }} trigger={<Button>Оформить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Оформить" }));
    await fillPerson(user);
    await pickDate(user, screen.getByLabelText("Действует с"), "2026-09-01");
    await user.click(screen.getByRole("button", { name: "3 мес." }));
    await user.click(screen.getByRole("button", { name: /Оформить$/ }));

    // Ту же ошибку дублирует тост, но речь о самой форме: она остаётся открытой
    // и объясняет, почему не сохранила.
    expect(
      await within(screen.getByRole("dialog")).findByText(/уже есть контракт на этот период/),
    ).toBeInTheDocument();
  });
});
