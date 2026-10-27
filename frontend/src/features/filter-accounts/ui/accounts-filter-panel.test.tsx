import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/react";
import { CENTRAL_OFFICE_PSSI_NAME } from "@/shared/lib";
import { pickOption, renderWithProviders } from "@/shared/lib/test-utils";
import { AccountsFilterPanel } from "./accounts-filter-panel";
import { useAccountsFilters } from "../model/use-accounts-filters";

const ACCOUNTS = [
  {
    id: 1,
    username: "a",
    fullName: "Первый",
    pssiName: CENTRAL_OFFICE_PSSI_NAME,
    position: "Специалист",
    phone: "+996509311322",
    isActive: true,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: 2,
    username: "b",
    fullName: "Второй",
    pssiName: CENTRAL_OFFICE_PSSI_NAME,
    position: "Директор",
    phone: "+996509311322",
    isActive: true,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: 3,
    username: "c",
    fullName: "Третий",
    pssiName: "ПССИ Нарын",
    position: "Специалист",
    phone: "+996509311322",
    isActive: true,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: "",
    updatedAt: "",
  },
];

// Панель — управляемая: состояние ей даёт хук, он же его и сохраняет. Проверять
// их вместе имеет смысл именно поэтому: «запомнил выбор» — это их общий контракт.
function Harness() {
  const { filters, setRegion, setSubdivision, setPosition, setSecondedTo } = useAccountsFilters();
  return (
    <AccountsFilterPanel
      filters={filters}
      onRegionChange={setRegion}
      onSubdivisionChange={setSubdivision}
      onPositionChange={setPosition}
      onSecondedToChange={setSecondedTo}
    />
  );
}

describe("AccountsFilterPanel", () => {
  it('сбрасывает район при выборе области и сохраняет область при перезаходе', async () => {
    const first = renderWithProviders(<Harness />)
    const user = userEvent.setup()
    await pickOption(user, await screen.findByLabelText('Область'), /^Нарынская область/)
    expect(screen.getByLabelText('Район (ПССИ)')).toHaveTextContent('Все районы')
    await user.click(screen.getByLabelText('Должность'))
    expect(screen.getByRole('option', { name: /Специалист 1/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Директор 0/ })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(screen.getByLabelText('Район (ПССИ)'))
    expect(screen.getByRole('option', { name: /^ПССИ Нарын/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: new RegExp(CENTRAL_OFFICE_PSSI_NAME) })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    first.unmount()
    renderWithProviders(<Harness />)
    await waitFor(() => expect(screen.getByLabelText('Область')).toHaveTextContent('Нарынская область'))
    expect(screen.getByLabelText('Район (ПССИ)')).toHaveTextContent('Все районы')
  })

  it("сохраняет район и должность из прежнего формата настроек", async () => {
    localStorage.setItem('control-like:accounts-filters', JSON.stringify({subdivision: 'ПССИ Нарын', position: 'Специалист'}));
    renderWithProviders(<Harness />);
    await screen.findByText('Все направления');
    expect(await screen.findByLabelText('Район (ПССИ)')).toHaveTextContent('ПССИ Нарын');
    expect(screen.getByLabelText('Куда откомандирован')).toHaveTextContent('Все направления');
    expect(screen.getByLabelText('Должность')).toHaveTextContent('Специалист');
    expect(screen.getByLabelText('Область')).toHaveTextContent('Все области');
  });

  it("запоминает назначение, сохраняя фильтр родного района", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
      {...ACCOUNTS[0], secondedTo: 'ПССИ Нарын', secondedFrom: '2000-01-01', secondedUntil: null},
    ]), {status: 200, headers: {'Content-Type': 'application/json'}})));
    const first = renderWithProviders(<Harness />);
    const user = userEvent.setup();
    await screen.findByText('Все направления');
    await pickOption(user, screen.getByLabelText('Куда откомандирован'), /^ПССИ Нарын/);
    expect(screen.getByLabelText('Район (ПССИ)')).toHaveTextContent(CENTRAL_OFFICE_PSSI_NAME);
    expect(screen.getByLabelText('Должность')).toHaveTextContent('Все должности');
    first.unmount();
    renderWithProviders(<Harness />);
    expect(screen.getByLabelText('Куда откомандирован')).toHaveTextContent('ПССИ Нарын');
    expect(screen.getByLabelText('Район (ПССИ)')).toHaveTextContent(CENTRAL_OFFICE_PSSI_NAME);
  });
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (input: RequestInfo | URL) =>
          new Response(
            JSON.stringify(
              String(input).endsWith("/config-options")
                ? [
                    { id: 1, category: "subdivision", value: CENTRAL_OFFICE_PSSI_NAME },
                    { id: 2, category: "subdivision", value: "ПССИ Нарын", regionId: 7, region: {id: 7, name: "Нарынская область"} },
                  ]
                : ACCOUNTS,
            ),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          ),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("should_start_on_the_central_office_and_all_positions", async () => {
    renderWithProviders(<Harness />);
    expect(await screen.findByLabelText("Район (ПССИ)")).toHaveTextContent(
      CENTRAL_OFFICE_PSSI_NAME,
    );
    expect(await screen.findByLabelText("Должность")).toHaveTextContent("Все должности");
  });

  it("should_replace_the_picked_position_instead_of_adding_to_it", async () => {
    renderWithProviders(<Harness />);
    const user = userEvent.setup();

    await pickOption(user, await screen.findByLabelText("Должность"), /^Специалист/);
    expect(screen.getByLabelText("Должность")).toHaveTextContent("Специалист");

    // Второй выбор вытесняет первый — накопить пару должностей нельзя.
    await pickOption(user, screen.getByLabelText("Должность"), /^Директор/);
    expect(screen.getByLabelText("Должность")).toHaveTextContent("Директор");
    expect(screen.getByLabelText("Должность")).not.toHaveTextContent("Специалист");
  });

  it("should_count_positions_of_the_picked_subdivision_only", async () => {
    renderWithProviders(<Harness />);
    const user = userEvent.setup();

    await pickOption(user, await screen.findByLabelText("Район (ПССИ)"), /^ПССИ Нарын/);

    // В Нарыне один специалист и ни одного директора — строка директора
    // остаётся в списке с нулём, а не исчезает.
    await user.click(screen.getByLabelText("Должность"));
    expect(await screen.findByRole("option", { name: /Специалист 1/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Директор 0/ })).toBeInTheDocument();
  });

  it("should_remember_the_last_choice_across_a_remount", async () => {
    const first = renderWithProviders(<Harness />);
    const user = userEvent.setup();

    await pickOption(user, await screen.findByLabelText("Район (ПССИ)"), /^ПССИ Нарын/);
    await pickOption(user, screen.getByLabelText("Должность"), /^Специалист/);
    first.unmount();

    renderWithProviders(<Harness />);
    expect(await screen.findByLabelText("Должность")).toHaveTextContent("Специалист");
    expect(screen.getByLabelText("Район (ПССИ)")).toHaveTextContent("ПССИ Нарын");
  });

  it("should_drop_the_position_filter_when_all_positions_is_picked", async () => {
    renderWithProviders(<Harness />);
    const user = userEvent.setup();

    await pickOption(user, await screen.findByLabelText("Должность"), /^Специалист/);
    await pickOption(user, screen.getByLabelText("Должность"), /^Все должности/);

    expect(screen.getByLabelText("Должность")).toHaveTextContent("Все должности");
  });
});
