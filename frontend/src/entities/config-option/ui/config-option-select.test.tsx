import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { ConfigOptionSelect } from "./config-option-select";

const OPTIONS = [
  { id: 1, category: "subdivision", value: "Аппарат" },
  { id: 2, category: "subdivision", value: "Отдел" },
  { id: 3, category: "position", value: "Инспектор" },
  {
    id: 4,
    category: "subdivision",
    value: "Чүй облусунун Аламүдүн райондук САКБмү",
  },
];

function stubList(body: unknown = OPTIONS) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
}

describe("ConfigOptionSelect", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_offer_only_the_options_for_its_category", async () => {
    stubList();
    renderWithProviders(
      <ConfigOptionSelect
        category="subdivision"
        value=""
        onChange={() => {}}
        ariaLabel="Подразделение"
      />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText("Подразделение"));

    expect(screen.getByRole("option", { name: "Аппарат" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Отдел" })).toBeInTheDocument();
    // A different category's option must not leak in.
    expect(screen.queryByRole("option", { name: "Инспектор" })).not.toBeInTheDocument();
  });

  it("should_keep_a_stored_value_that_is_no_longer_in_the_list", async () => {
    stubList();
    renderWithProviders(
      <ConfigOptionSelect
        category="subdivision"
        value="Расформированный отдел"
        onChange={() => {}}
        ariaLabel="Подразделение"
      />,
    );

    // Значение показано на самом поле, а не потеряно молча при правке записи.
    expect(await screen.findByLabelText("Подразделение")).toHaveTextContent(
      "Расформированный отдел",
    );

    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Подразделение"));
    expect(screen.getByRole("option", { name: "Расформированный отдел" })).toBeInTheDocument();
  });

  it("should_report_the_picked_value_to_the_caller", async () => {
    stubList();
    const onChange = vi.fn();
    renderWithProviders(
      <ConfigOptionSelect
        category="subdivision"
        value=""
        onChange={onChange}
        ariaLabel="Подразделение"
      />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText("Подразделение"));
    await user.click(screen.getByRole("option", { name: "Отдел" }));

    expect(onChange).toHaveBeenCalledWith("Отдел");
  });

  it("should_show_subdivision_names_with_russian_alphabet_analogues", async () => {
    stubList();
    const onChange = vi.fn();
    renderWithProviders(
      <ConfigOptionSelect
        category="subdivision"
        value=""
        onChange={onChange}
        ariaLabel="Подразделение"
      />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText("Подразделение"));
    await user.click(
      screen.getByRole("option", {
        name: "Чуй облусунун Аламудун райондук САКБму",
      }),
    );

    expect(onChange).toHaveBeenCalledWith("Чүй облусунун Аламүдүн райондук САКБмү");
  });

  it("should_show_a_search_box_once_the_list_grows_long", async () => {
    // Порог, а не всегда: строка поиска над тремя пунктами — лишний элемент
    // управления на пути к цели.
    stubList(
      Array.from({ length: 12 }, (_, index) => ({
        id: index + 1,
        category: "subdivision",
        value: `Подразделение ${index + 1}`,
      })),
    );
    renderWithProviders(
      <ConfigOptionSelect
        category="subdivision"
        value=""
        onChange={() => {}}
        ariaLabel="Подразделение"
      />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText("Подразделение"));

    const search = screen.getByLabelText("Поиск…");
    await user.type(search, "ние 7");

    expect(screen.getByRole("option", { name: "Подразделение 7" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Подразделение 3" })).not.toBeInTheDocument();
  });

  it("should_not_show_a_search_box_for_a_short_list", async () => {
    stubList();
    renderWithProviders(
      <ConfigOptionSelect
        category="subdivision"
        value=""
        onChange={() => {}}
        ariaLabel="Подразделение"
      />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText("Подразделение"));

    expect(screen.queryByLabelText("Поиск…")).not.toBeInTheDocument();
  });
});

describe('separate regions in employee subdivision select', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('shows the region as a group heading while only a concrete PSSI can be selected', async () => {
    stubList([
      { id: 1, category: 'subdivision', value: 'Аламүдүн ПССИ', regionId: 1, region: { id: 1, name: 'Чуйская область' } },
      { id: 2, category: 'subdivision', value: 'Центральный аппарат', regionId: null },
    ]);
    const onChange = vi.fn();
    renderWithProviders(<ConfigOptionSelect category="subdivision" value="" onChange={onChange} ariaLabel="Подразделение" />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('combobox', { name: 'Подразделение' }));
    expect(screen.getByText('Чуйская область')).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Чуйская область' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Аламудун ПССИ' }));
    expect(onChange).toHaveBeenCalledWith('Аламүдүн ПССИ');
  });
});
