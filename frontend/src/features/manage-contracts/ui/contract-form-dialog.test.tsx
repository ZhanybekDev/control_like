import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickDate, renderWithProviders } from "@/shared/lib/test-utils";
import { Button } from "@/shared/ui";
import type { EmploymentContract } from "@/entities/employment-contract";
import { ContractFormDialog } from "./contract-form-dialog";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const contract: EmploymentContract = {
  id: 3,
  fullName: "Иван Иванов",
  pin: "20910200300383",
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
  createdAt: "2026-06-01T00:00:00.000Z",
};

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
      return jsonResponse([]);
    }),
  );
  return calls;
}

async function fillPerson(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("ФИО"), "Пётр Петров");
  await user.type(screen.getByLabelText("ПИН"), "20910200300383");
  await user.type(screen.getByLabelText("Должность"), "Бухгалтер");
  await user.type(screen.getByLabelText("Район"), "Ленинский район");
}

describe("ContractFormDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_take_the_person_data_by_hand_without_picking_anyone", async () => {
    // Контрактника в системе нет — выбирать не из кого, поэтому список
    // сотрудников в форме отсутствует как таковой.
    const calls = stubApi();
    renderWithProviders(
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
      pin: "20910200300383",
      position: "Бухгалтер",
      district: "Ленинский район",
      startDate: "2026-09-01",
      endDate: "2026-11-30",
    });
  });

  it("should_keep_submit_disabled_until_every_required_field_is_filled", async () => {
    stubApi();
    renderWithProviders(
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

  it("should_refuse_a_pin_that_is_not_a_real_one", async () => {
    stubApi();
    renderWithProviders(
      <ContractFormDialog mode={{ kind: "create" }} trigger={<Button>Оформить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Оформить" }));

    // Четырнадцать цифр с невозможной датой рождения внутри — не ПИН.
    await user.type(screen.getByLabelText("ПИН"), "29999999999999");

    expect(screen.getByRole("button", { name: /Оформить$/ })).toBeDisabled();
  });

  it("should_not_fill_the_end_date_by_itself_when_a_start_date_is_picked", async () => {
    stubApi();
    renderWithProviders(
      <ContractFormDialog mode={{ kind: "create" }} trigger={<Button>Оформить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Оформить" }));
    await pickDate(user, screen.getByLabelText("Действует с"), "2026-06-01");

    expect(screen.getByLabelText("по")).toHaveValue("");
  });

  it("should_carry_the_person_over_when_extending", async () => {
    const calls = stubApi();
    renderWithProviders(
      <ContractFormDialog
        mode={{ kind: "extend", contract }}
        trigger={<Button>Продлить</Button>}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Продлить" }));

    // Человек тот же, перебивать ФИО и ПИН заново незачем; меняется только срок.
    expect(screen.getByLabelText("ФИО")).toHaveValue("Иван Иванов");
    expect(screen.getByLabelText("ПИН")).toHaveValue("20910200300383");
    expect(screen.getByLabelText("Действует с")).toHaveValue("01.09.2026");
    // Номер договора относится к прежнему сроку и не переносится.
    expect(screen.getByLabelText("Номер договора")).toHaveValue("");

    await user.click(screen.getByRole("button", { name: "3 мес." }));
    await user.click(screen.getByRole("button", { name: /Оформить$/ }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({
      fullName: "Иван Иванов",
      startDate: "2026-09-01",
      endDate: "2026-11-30",
    });
  });

  it("should_prefill_the_existing_values_when_editing", async () => {
    const calls = stubApi();
    renderWithProviders(
      <ContractFormDialog mode={{ kind: "edit", contract }} trigger={<Button>Изменить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Изменить" }));

    expect(screen.getByLabelText("Должность")).toHaveValue("Специалист");
    expect(screen.getByLabelText("Район")).toHaveValue("Центральный аппарат");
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
        return jsonResponse([]);
      }),
    );
    renderWithProviders(
      <ContractFormDialog mode={{ kind: "create" }} trigger={<Button>Оформить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Оформить" }));
    await fillPerson(user);
    await pickDate(user, screen.getByLabelText("Действует с"), "2026-09-01");
    await user.click(screen.getByRole("button", { name: "3 мес." }));
    await user.click(screen.getByRole("button", { name: /Оформить$/ }));

    expect(await screen.findByText(/уже есть контракт на этот период/)).toBeInTheDocument();
  });
});
