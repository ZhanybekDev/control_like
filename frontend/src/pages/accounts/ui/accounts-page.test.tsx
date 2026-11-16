import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { act, screen, waitFor, within } from "@testing-library/react";
import { i18next } from "@/shared/i18n";
import { CENTRAL_OFFICE_PSSI_NAME } from "@/shared/lib";
import { pickDate, pickOption, renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { AccountsPage } from "./accounts-page";

// Window geometry is covered in the live browser; jsdom has no scrollingElement.
vi.mock('virtua', () => ({
  WindowVirtualizer: ({ data, children, as: Container, item: Item }: {
    data: unknown[]
    children: (value: unknown, index: number) => import('react').ReactNode
    as: import('react').ComponentType<{ children: import('react').ReactNode; style: import('react').CSSProperties }>
    item: import('react').ComponentType<{ children: import('react').ReactNode; style: import('react').CSSProperties; index: number }>
  }) => <Container style={{}}>{data.map((value, index) => <Item key={index} index={index} style={{}}>{children(value, index)}</Item>)}</Container>,
}))

// Регионы по умолчанию свёрнуты, а содержимое свёрнутого не монтируется вовсе
// (иначе ~500 строк строились бы при каждом входе на страницу). Чтобы увидеть
// строки, тест разворачивает регионы — как человек кнопкой «Развернуть все».
// После смены фильтра могут появиться новые, ещё свёрнутые регионы — поэтому
// хелпер жмёт кнопку, только если она предлагает развернуть.
async function expandAllRegions(user: ReturnType<typeof userEvent.setup>) {
  const toggle = await screen.findByRole('button', { name: /^(Развернуть все|Свернуть все)$/ })
  if (toggle.textContent?.includes('Развернуть')) await user.click(toggle)
}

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
  it('фильтрует по области и ищет её название, отсутствующее в названии ПССИ', async () => {
    const accounts = [
      { id: 1, username: 'central', fullName: 'В центре', pssiName: CENTRAL_OFFICE_PSSI_NAME },
      { id: 2, username: 'naryn', fullName: 'В Нарыне', pssiName: 'ПССИ Нарын' },
      { id: 3, username: 'chuy', fullName: 'В Чуйской', pssiName: 'Чүй облусунун Жайыл райондук САКБмү' },
    ].map((row) => ({ ...row, position: 'Специалист', phone: '+996509311322', isActive: true, createdAt: '', updatedAt: '' }))
    const subdivisions = [
      { id: 1, category: 'subdivision', value: 'ПССИ Нарын', regionId: 7, region: {id: 7, name: 'Нарынская область'} },
      { id: 2, category: 'subdivision', value: 'Чуй облусунун Жайыл райондук САКБмү', regionId: 8, region: {id: 8, name: 'Чуйская область'} },
    ]
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      jsonResponse(String(url).endsWith('/auth/me') ? adminUser : String(url).endsWith('/config-options') ? subdivisions : accounts),
    ))
    renderWithProviders(<AccountsPage />)
    const user = userEvent.setup()
    await expandAllRegions(user)
    expect(await screen.findByText('В центре')).toBeInTheDocument()
    await pickOption(user, screen.getByLabelText('Область'), /^Нарынская область/)
    await expandAllRegions(user)
    expect(await screen.findByText('В Нарыне')).toBeInTheDocument()
    expect(screen.queryByText('В центре')).not.toBeInTheDocument()
    expect(screen.queryByText('В Чуйской')).not.toBeInTheDocument()
    expect(screen.getByText('Список').parentElement).toHaveTextContent('1')

    await user.type(screen.getByLabelText('Поиск по пользователям'), 'Чуйская область')
    expect(screen.getByText('Ничего не найдено по заданным фильтрам.')).toBeInTheDocument()
    await pickOption(user, screen.getByLabelText('Область'), /^Все области/)
    await expandAllRegions(user)
    expect(await screen.findByText('В Чуйской')).toBeInTheDocument()
    expect(screen.queryByText('В Нарыне')).not.toBeInTheDocument()
    expect(screen.queryByText('В центре')).not.toBeInTheDocument()
    await user.clear(screen.getByLabelText('Поиск по пользователям'))
    await expandAllRegions(user)
    expect(await screen.findByText('В Нарыне')).toBeInTheDocument()
    expect(screen.getByText('В центре')).toBeInTheDocument()
  })

  it('numbers grouped rows in the visible name order', async () => {
    const accounts = [
      { id: 1, username: 'second', fullName: 'Бакиев Бакыт' },
      { id: 2, username: 'first', fullName: 'Асанов Асан' },
    ].map((account) => ({ ...account, pssiName: CENTRAL_OFFICE_PSSI_NAME, position: 'Специалист', phone: '+996509311322', isActive: true, createdAt: '', updatedAt: '' }))
    vi.stubGlobal('fetch', vi.fn(async (url: string) => jsonResponse(url.endsWith('/auth/me') ? adminUser : url.endsWith('/accounts') ? accounts : [])))
    renderWithProviders(<AccountsPage />)
    await expandAllRegions(userEvent.setup())
    await screen.findByText('Асанов Асан')
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Асанов Асан')
    expect(within(rows[0]).getAllByRole('cell')[0]).toHaveTextContent(/^1$/)
    expect(within(rows[1]).getAllByRole('cell')[0]).toHaveTextContent(/^2$/)
  })

  // Фильтры слева переживают перезаход — без очистки выбор утекал бы из теста
  // в тест.
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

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
    // ПССИ обязателен: панель слева по умолчанию показывает центральный
    // аппарат, и запись без него в таблицу не попадёт.
    const created = {
      id: 1,
      username: "john",
      fullName: null,
      pssiName: CENTRAL_OFFICE_PSSI_NAME,
      position: "Специалист",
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
    // ПССИ is prefilled with the central-office default; the birth date is
    // required, so the form stays invalid until it is filled.
    expect(within(dialog).queryByLabelText(/^ПИН$/i)).not.toBeInTheDocument();
    // Дата только выбирается календарём — набрать её в поле нельзя.
    await pickDate(user, within(dialog).getByLabelText(/дата рождения/i), "1990-06-15");
    // «+996» стоит отдельно — набирается только номер.
    await user.type(within(dialog).getByLabelText(/телефон|phone/i), "509311322");
    await user.click(within(dialog).getByRole("button", { name: /добавить|add/i }));

    await expandAllRegions(user);
    await waitFor(() => expect(screen.getByText("@john")).toBeInTheDocument());
    // Modal closes automatically after a successful create.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // The POST body must carry the required fields (ПССИ / дата рождения / телефон).
    const postCall = fetchMock.mock.calls.find(
      ([, options]) => (options?.method ?? "GET") === "POST",
    );
    expect(JSON.parse(postCall?.[1]?.body as string)).toMatchObject({
      username: "john",
      pssiName: "Центральный аппарат",
      birthDate: "1990-06-15",
      phone: "+996509311322",
    });
  });

  it("should keep the add button disabled while the phone is incomplete", async () => {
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

    // Everything valid except the phone (8 digits) → submit stays blocked.
    await user.type(within(dialog).getByLabelText(/username/i), "jane");
    await pickDate(user, within(dialog).getByLabelText(/дата рождения/i), "1985-01-01");
    await user.type(within(dialog).getByLabelText(/телефон|phone/i), "50931132");

    expect(within(dialog).getByRole("button", { name: /добавить|add/i })).toBeDisabled();
    expect(within(dialog).getByText(/\+996 \(XXX\) XX-XX-XX/i)).toBeInTheDocument();
  });

  it("should block adding a login that already exists (case-insensitive)", async () => {
    const existing = {
      id: 1,
      username: "john",
      fullName: null,
      pssiName: CENTRAL_OFFICE_PSSI_NAME,
      position: "Специалист",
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

    await expandAllRegions(user);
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
  it("should narrow the table by the subdivision and position picked on the left", async () => {
    const employee = (id: number, name: string, pssiName: string, position: string) => ({
      id,
      username: `user${id}`,
      fullName: name,
      pssiName,
      position,
      phone: "+996509311322",
      isActive: true,
      createdAt: "",
      updatedAt: "",
    });
    const accounts = [
      employee(1, "Асанов Асан", CENTRAL_OFFICE_PSSI_NAME, "Специалист"),
      employee(2, "Бакиев Бакыт", CENTRAL_OFFICE_PSSI_NAME, "Директор"),
      employee(3, "Ниязов Нияз", "ПССИ Нарын", "Специалист"),
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("/auth/me") ? jsonResponse(adminUser) : jsonResponse(accounts),
      ),
    );

    renderWithProviders(<AccountsPage />);
    const user = userEvent.setup();

    // Умолчание — центральный аппарат: нарынского сотрудника в таблице нет.
    await expandAllRegions(user);
    expect(await screen.findByText("Асанов Асан")).toBeInTheDocument();
    expect(screen.getByText("Бакиев Бакыт")).toBeInTheDocument();
    expect(screen.queryByText("Ниязов Нияз")).not.toBeInTheDocument();

    // Должность сужает выборку внутри выбранного района.
    await pickOption(user, screen.getByLabelText("Должность"), /Директор/);
    expect(screen.queryByText("Асанов Асан")).not.toBeInTheDocument();
    expect(screen.getByText("Бакиев Бакыт")).toBeInTheDocument();

    // «Все районы» + «Все должности» возвращают весь список.
    await pickOption(user, screen.getByLabelText("Должность"), /Все должности/);
    await pickOption(user, screen.getByLabelText("Район (ПССИ)"), /^Все районы/);
    await expandAllRegions(user);
    expect(await screen.findByText("Ниязов Нияз")).toBeInTheDocument();
    expect(screen.getByText("Асанов Асан")).toBeInTheDocument();
  });
  // Кадровик, отбирающий район, должен видеть, кто там работает сейчас, — и
  // понимать, почему человек оказался не там, где числится.
  it("shows a seconded employee under the host district with a badge", async () => {
    const seconded = {
      id: 9,
      username: "seconded",
      fullName: "Осмонов Осмон",
      pssiName: CENTRAL_OFFICE_PSSI_NAME,
      position: "Специалист",
      secondedTo: "ПССИ Нарын",
      secondedFrom: "2000-01-01",
      secondedUntil: null,
      phone: "+996509311322",
      isActive: true,
      createdAt: "",
      updatedAt: "",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("/auth/me")
          ? jsonResponse(adminUser)
          : String(url).endsWith("/config-options")
            ? jsonResponse([
                {
                  id: 1,
                  category: "subdivision",
                  value: CENTRAL_OFFICE_PSSI_NAME,
                },
                { id: 2, category: "subdivision", value: "ПССИ Нарын" },
              ])
            : jsonResponse([seconded]),
      ),
    );

    renderWithProviders(<AccountsPage />);
    const user = userEvent.setup();

    // Сотрудник остаётся виден своему району и принимающему.
    await expandAllRegions(user);
    expect(await screen.findByText("Осмонов Осмон")).toBeInTheDocument();

    await pickOption(user, screen.getByLabelText("Район (ПССИ)"), /^ПССИ Нарын/);
    await expandAllRegions(user);
    expect(await screen.findByText("Осмонов Осмон")).toBeInTheDocument();
    expect(screen.getByText("Откомандирован")).toBeInTheDocument();
  });

  // Производительность: свёрнутый регион и свёрнутый отдел не держат строки в
  // DOM. Раньше они только схлопывались по высоте — и все ~500 строк со
  // списками ролей строились при каждом входе на страницу.
  it("не монтирует строки свёрнутых регионов и отделов", async () => {
    const accounts = [
      { id: 1, username: "a", fullName: "Асанов Асан" },
      { id: 2, username: "b", fullName: "Бакиев Бакыт" },
    ].map((account) => ({ ...account, pssiName: CENTRAL_OFFICE_PSSI_NAME, position: "Специалист", phone: "+996509311322", isActive: true, createdAt: "", updatedAt: "" }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => jsonResponse(url.endsWith("/auth/me") ? adminUser : url.endsWith("/accounts") ? accounts : [])));
    renderWithProviders(<AccountsPage />);
    const user = userEvent.setup();

    const expand = await screen.findByRole("button", { name: "Развернуть все" });
    expect(screen.queryByText("Асанов Асан")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("row")).toHaveLength(0);
    expect(screen.queryAllByRole("combobox", { name: /^Роль:/ })).toHaveLength(0);

    await user.click(expand);
    expect(await screen.findByText("Асанов Асан")).toBeInTheDocument();
    expect(screen.getAllByRole("combobox", { name: /^Роль:/ })).toHaveLength(2);

    // Свернуть отдел внутри развёрнутого региона — его строки уходят из DOM.
    await user.click(screen.getByRole("button", { name: new RegExp(CENTRAL_OFFICE_PSSI_NAME) }));
    expect(screen.queryByText("Асанов Асан")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("combobox", { name: /^Роль:/ })).toHaveLength(0);
  });

  it("раскрывает область без её отделов — отдел открывается только по щелчку", async () => {
    const accounts = [
      { id: 1, username: "a", fullName: "Асанов Асан", pssiName: "ПССИ Нарын" },
      { id: 2, username: "b", fullName: "Бакиев Бакыт", pssiName: "ПССИ Кочкор" },
    ].map((account) => ({ ...account, position: "Специалист", phone: "+996509311322", isActive: true, createdAt: "", updatedAt: "" }));
    const subdivisions = [
      { id: 1, category: "subdivision", value: "ПССИ Нарын", regionId: 7, region: { id: 7, name: "Нарынская область" } },
      { id: 2, category: "subdivision", value: "ПССИ Кочкор", regionId: 7, region: { id: 7, name: "Нарынская область" } },
    ];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => jsonResponse(
      String(url).endsWith("/auth/me") ? adminUser
        : String(url).endsWith("/config-options") ? subdivisions
        : accounts,
    )));
    renderWithProviders(<AccountsPage />);
    const user = userEvent.setup();

    // По умолчанию фильтр стоит на Центральном аппарате — выбираем область.
    await pickOption(user, await screen.findByLabelText("Область"), /^Нарынская область/);
    await user.click(await screen.findByRole("button", { name: /Нарынская область/ }));
    const naryn = await screen.findByRole("button", { name: /ПССИ Нарын/ });
    const kochkor = screen.getByRole("button", { name: /ПССИ Кочкор/ });
    expect(naryn).toHaveAttribute("aria-expanded", "false");
    expect(kochkor).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Асанов Асан")).not.toBeInTheDocument();
    expect(screen.queryByText("Бакиев Бакыт")).not.toBeInTheDocument();

    await user.click(naryn);
    expect(await screen.findByText("Асанов Асан")).toBeInTheDocument();
    expect(screen.queryByText("Бакиев Бакыт")).not.toBeInTheDocument();
  });

  it("показывает подразделения, области и должности на языке сайта", async () => {
    const accounts = [
      { id: 1, username: "a", fullName: "Асанов Асан", pssiName: "Нарын шаардык САКБ", position: "Сот аткаруучу" },
    ].map((account) => ({ ...account, phone: "+996509311322", isActive: true, createdAt: "", updatedAt: "" }));
    const options = [
      {
        id: 1, category: "subdivision", value: "Нарын шаардык САКБ", labelRu: "ПССИ г. Нарын", labelKy: null,
        regionId: 4, region: { id: 4, name: "Нарынская область", labelRu: null, labelKy: "Нарын облусу" },
      },
      { id: 2, category: "position", value: "Сот аткаруучу", labelRu: "Судебный исполнитель", labelKy: null },
    ];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => jsonResponse(
      String(url).endsWith("/auth/me") ? adminUser
        : String(url).endsWith("/config-options") ? options
        : accounts,
    )));
    renderWithProviders(<AccountsPage />);
    const user = userEvent.setup();
    await pickOption(user, await screen.findByLabelText("Область"), /^Нарынская область/);
    await expandAllRegions(user);

    // Русский сайт: кыргызские значения справочника — переводом.
    expect(await screen.findByRole("button", { name: /ПССИ г\. Нарын/ })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Судебный исполнитель" })).toBeInTheDocument();
    expect(screen.queryByText("Сот аткаруучу")).not.toBeInTheDocument();

    // Кыргызский сайт: исходные кыргызские значения, область — переводом.
    try {
      await act(() => i18next.changeLanguage("ky"));
      expect(await screen.findByRole("button", { name: /Нарын облусу/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Нарын шаардык САКБ/ })).toBeInTheDocument();
      expect(screen.getByRole("cell", { name: "Сот аткаруучу" })).toBeInTheDocument();
    } finally {
      await act(() => i18next.changeLanguage("ru"));
    }
  });

  it("marks contractors in the employee table", async () => {
    const accounts = [
      {
        id: 1,
        username: "contractor",
        fullName: "Контрактный Сотрудник",
        pssiName: CENTRAL_OFFICE_PSSI_NAME,
        position: "Специалист",
        phone: "+996509311322",
        isActive: true,
        isContractor: true,
        createdAt: "",
        updatedAt: "",
      },
      {
        id: 2,
        username: "staff",
        fullName: "Штатный Сотрудник",
        pssiName: CENTRAL_OFFICE_PSSI_NAME,
        position: "Специалист",
        phone: "+996509311322",
        isActive: true,
        isContractor: false,
        createdAt: "",
        updatedAt: "",
      },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("/auth/me")
          ? jsonResponse(adminUser)
          : jsonResponse(accounts),
      ),
    );

    renderWithProviders(<AccountsPage />);
    await expandAllRegions(userEvent.setup());

    const contractorRow = (await screen.findByText("Контрактный Сотрудник")).closest('[role="row"]');
    const staffRow = screen.getByText("Штатный Сотрудник").closest('[role="row"]');
    expect(contractorRow).not.toBeNull();
    expect(staffRow).not.toBeNull();
    expect(within(contractorRow as HTMLElement).getByText("Контрактник")).toBeInTheDocument();
    expect(within(staffRow as HTMLElement).queryByText("Контрактник")).not.toBeInTheDocument();
  });
});
