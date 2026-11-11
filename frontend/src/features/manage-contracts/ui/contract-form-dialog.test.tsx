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

const CONFIG_OPTIONS = [
  { id: 1, category: "position", value: "Бухгалтер" },
  { id: 2, category: "position", value: "Короочу" },
  { id: 3, category: "subdivision", value: "Центральный аппарат", regionId: null },
  {
    id: 4,
    category: "subdivision",
    value: "Бишкек шаарынын Ленин райондук САКБ",
    regionId: null,
  },
];

// Ответ на GET: варианты «Конфигурации» для списков должности и района,
// для остальных запросов — пустой список.
function getResponse(url: string): Response {
  return jsonResponse(url.includes("/config-options") ? CONFIG_OPTIONS : []);
}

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
      return getResponse(url);
    }),
  );
  return calls;
}

async function pick(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  option: string,
) {
  await user.click(screen.getByLabelText(label));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function fillPerson(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("ФИО"), "Пётр Петров");
  await pick(user, "Должность", "Бухгалтер");
  await pick(user, "Район", "Бишкек шаарынын Ленин райондук САКБ");
}

describe("ContractFormDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_take_the_name_by_hand_and_position_and_district_from_configuration", async () => {
    // Контрактника в системе нет — выбирать не из кого, поэтому списка
    // сотрудников в форме нет. Должность и район — из «Конфигурации».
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
      position: "Бухгалтер",
      district: "Бишкек шаарынын Ленин райондук САКБ",
      startDate: "2026-09-01",
      endDate: "2026-11-30",
    });
    expect(calls[0].body).not.toHaveProperty("pin");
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

  it("should_offer_only_configured_districts_instead_of_free_text", async () => {
    stubApi();
    renderWithProviders(
      <ContractFormDialog mode={{ kind: "create" }} trigger={<Button>Оформить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Оформить" }));

    expect(screen.getByLabelText("Район")).not.toHaveAttribute("type", "text");
    await user.click(screen.getByLabelText("Район"));
    expect(await screen.findByRole("option", { name: "Центральный аппарат" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Бишкек шаарынын Ленин райондук САКБ" })).toBeInTheDocument();
    // Должности в список района не попадают.
    expect(screen.queryByRole("option", { name: "Бухгалтер" })).not.toBeInTheDocument();
  });

  it("should_not_ask_for_a_pin", async () => {
    stubApi();
    renderWithProviders(
      <ContractFormDialog mode={{ kind: "create" }} trigger={<Button>Оформить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Оформить" }));

    expect(screen.queryByLabelText("ПИН")).not.toBeInTheDocument();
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

  it("should_prefill_the_existing_values_when_editing", async () => {
    const calls = stubApi();
    renderWithProviders(
      <ContractFormDialog mode={{ kind: "edit", contract }} trigger={<Button>Изменить</Button>} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Изменить" }));

    // «Специалист» в конфигурации нет — старое значение показано, а не потеряно.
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
          return jsonResponse({ message: "Дата окончания раньше даты начала контракта" }, 400);
        }
        return getResponse(_url);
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

    expect(await screen.findByText(/Дата окончания раньше даты начала/)).toBeInTheDocument();
  });
});
