import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";

// jsdom has no IndexedDB, so the store is stood in for. These tests are about
// the form's behaviour around a draft — restore, autosave, wipe — not about
// idb-keyval.
const store = new Map<string, unknown>();
const idb = {
  get: vi.fn(async (key: string) => store.get(key)),
  set: vi.fn(async (key: string, value: unknown) => {
    store.set(key, value);
  }),
  del: vi.fn(async (key: string) => {
    store.delete(key);
  }),
};

vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  get: (key: string) => idb.get(key),
  set: (key: string, value: unknown) => idb.set(key, value),
  del: (key: string) => idb.del(key),
}));

const { SubmitCvForm } = await import("./submit-cv-form");
const { emptyCvForm } = await import("../model/schema");
type CvFormValues = ReturnType<typeof emptyCvForm>;

const OPTIONS = [
  { id: 1, category: "city", value: "Бишкек" },
  { id: 2, category: "position", value: "Специалист контакт-центра" },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubApi() {
  const posts: RequestInit[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "POST") {
        posts.push(init as RequestInit);
        return json({ id: 1 }, 201);
      }
      return json(OPTIONS);
    }),
  );
  return posts;
}

// What a previous visit would have left behind.
const savedDraft = (overrides: Record<string, unknown> = {}) => ({
  savedAt: Date.now(),
  values: { ...emptyCvForm(), lastName: "Иванова", ...overrides },
});

beforeEach(() => {
  store.clear();
  idb.get.mockClear();
  idb.set.mockClear();
  idb.del.mockClear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.stubGlobal("scrollTo", vi.fn());
});

afterEach(() => vi.unstubAllGlobals());

describe("SubmitCvForm draft", () => {
  it("should_restore_the_answers_left_by_a_previous_visit", async () => {
    stubApi();
    store.set("apply", savedDraft());

    renderWithProviders(<SubmitCvForm />);

    // Restored through the loader, so the field is never rendered empty first.
    expect(await screen.findByDisplayValue("Иванова")).toBeInTheDocument();
    expect(await screen.findByText(/Черновик сохранён/)).toBeInTheDocument();
  });

  it("should_show_the_photo_from_a_restored_draft_not_an_empty_box", async () => {
    stubApi();
    store.set(
      "apply",
      savedDraft({
        photo: new File(["bytes"], "photo.jpg", { type: "image/jpeg" }),
      }),
    );

    renderWithProviders(<SubmitCvForm />);

    // A restored photo was never picked in this session, so the preview has to
    // come from the value — otherwise it reads as "your photo was lost".
    // Сама миниатюра декоративная: имя несёт кнопка, открывающая фото крупно.
    const zoom = await screen.findByRole("button", {
      name: "Загруженная фотография",
    });
    // `aria-hidden` снимает с картинки роль, поэтому берём её из DOM кнопки.
    const image = zoom.querySelector("img");
    expect(image).not.toBeNull();
    // A data URL, so nothing has to be revoked — StrictMode re-running the
    // effect would kill an object URL before the <img> ever loaded it.
    expect(image?.getAttribute("src")).toMatch(/^data:image\/jpeg/);
    expect(screen.queryByText("Фото")).not.toBeInTheDocument();
  });

  it("should_start_empty_when_there_is_no_draft", async () => {
    stubApi();
    renderWithProviders(<SubmitCvForm />);

    expect(await screen.findByLabelText(/Фамилия/)).toHaveValue("");
    expect(screen.getByText(/Ответы сохраняются в этом браузере/)).toBeInTheDocument();
  });

  it("should_save_what_was_typed_so_a_reload_finds_it", async () => {
    stubApi();
    const user = userEvent.setup();
    renderWithProviders(<SubmitCvForm />);

    await user.type(await screen.findByLabelText(/Фамилия/), "Петрова");

    await waitFor(() => expect(idb.set).toHaveBeenCalled(), { timeout: 3000 });
    const [, stored] = idb.set.mock.calls.at(-1) as [string, { values: { lastName: string } }];
    expect(stored.values.lastName).toBe("Петрова");
  });

  // The page is public and may be filled in on a shared computer, so the one
  // thing not written to that computer's disk is the identity document.
  it("should_never_write_the_passport_to_the_store", async () => {
    stubApi();
    const user = userEvent.setup();
    renderWithProviders(<SubmitCvForm />);

    await user.type(await screen.findByLabelText(/Паспорт: серия и номер/), "ID 7654321");
    await user.type(await screen.findByLabelText(/Кем выдан/), "МКК 50-08");

    await waitFor(() => expect(idb.set).toHaveBeenCalled(), { timeout: 3000 });
    for (const call of idb.set.mock.calls) {
      const [, record] = call as [string, { values: CvFormValues }];
      expect(record.values.personal.passportNumber).toBe("");
      expect(record.values.personal.passportIssuedBy).toBe("");
    }
    // The field itself still holds what was typed — only the copy on disk is
    // blank, and the form says so under the box.
    expect(screen.getByLabelText(/Паспорт: серия и номер/)).toHaveValue("ID 7654321");
    expect(screen.getAllByText("Не сохраняется в черновике")).toHaveLength(2);
  });

  it("should_wipe_the_draft_and_the_fields_on_request", async () => {
    stubApi();
    const user = userEvent.setup();
    store.set("apply", savedDraft());
    renderWithProviders(<SubmitCvForm />);

    await screen.findByDisplayValue("Иванова");
    await user.click(screen.getByRole("button", { name: "Очистить черновик" }));

    // The page is public and may be a shared computer: clearing must remove
    // the stored copy, not just blank the inputs.
    await waitFor(() => expect(idb.del).toHaveBeenCalled());
    expect(screen.queryByDisplayValue("Иванова")).not.toBeInTheDocument();
  });

  it("should_forget_a_draft_older_than_a_week", async () => {
    stubApi();
    store.set("apply", {
      savedAt: Date.now() - 8 * 24 * 60 * 60 * 1000,
      values: { ...emptyCvForm(), lastName: "Старая" },
    });

    renderWithProviders(<SubmitCvForm />);

    expect(await screen.findByLabelText(/Фамилия/)).toHaveValue("");
    expect(screen.queryByDisplayValue("Старая")).not.toBeInTheDocument();
  });

  it("should_wipe_the_stored_copy_once_the_answers_reach_the_server", async () => {
    const posts = stubApi();
    const user = userEvent.setup();
    // A draft that is already complete, so one click submits it.
    store.set("apply", {
      savedAt: Date.now(),
      values: {
        ...emptyCvForm(),
        photo: new File(["bytes"], "photo.jpg", { type: "image/jpeg" }),
        lastName: "Иванова",
        firstName: "Айгерим",
        birthDate: "2000-05-14",
        city: "Бишкек",
        // Черновик, сохранённый до маски «+996 (XXX) XX-XX-XX», уходит так же.
        phone: "+996 509 311 322",
        vacancy: "Специалист контакт-центра",
        personal: { ...emptyCvForm().personal, gender: "female" },
        education: [
          {
            institution: "КНУ им. Баласагына",
            speciality: "",
            form: "",
            startDate: "2018-09-01",
            endDate: "2022-06-30",
            stillStudying: false,
          },
        ],
        languages: [{ language: "Кыргызский", level: 5 }],
        experience: [
          {
            organization: "Колл-центр X",
            startDate: "",
            endDate: "",
            position: "",
            achievements: "",
            leaveReason: "",
          },
        ],
        motivation: {
          attraction: "",
          favouriteTasks: { selected: ["Работа с клиентами"], other: "" },
          plans: "",
          dislikes: { selected: ["Низкая зарплата"], other: "" },
        },
        selfRatings: emptyCvForm().selfRatings.map((row) => ({
          ...row,
          score: 4,
        })),
        family: [
          {
            relation: "Мать",
            fullName: "Иванова Гулмира",
            birthDate: "1975-03-02",
            workplace: "",
          },
        ],
        relativesConvicted: "no",
        consent: true,
      },
    });

    renderWithProviders(<SubmitCvForm />);
    await screen.findByDisplayValue("Иванова");
    await user.click(screen.getByRole("button", { name: "Отправить анкету" }));

    expect(await screen.findByText("Анкета отправлена")).toBeInTheDocument();
    expect(posts).toHaveLength(1);
    // Personal data must not linger in a browser that may be shared.
    await waitFor(() => expect(idb.del).toHaveBeenCalled());
  });

  // A draft written before «Раздел 2» existed has none of its keys. The form
  // must still mount on it — losing a half-filled questionnaire because a
  // question was added is the worst possible outcome for the candidate.
  it("should_restore_a_draft_saved_before_the_new_sections_existed", async () => {
    stubApi();
    const old: Partial<CvFormValues> = { ...emptyCvForm(), lastName: "Иванова" };
    delete old.personal;
    delete old.serviceRecord;
    store.set("apply", { savedAt: Date.now(), values: old });

    renderWithProviders(<SubmitCvForm />);

    expect(await screen.findByDisplayValue("Иванова")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Пол\*?$/)).toHaveValue("");
    expect(screen.getByLabelText(/^Партийность$/)).toHaveValue("");
  });

  it("should_say_plainly_when_the_browser_refuses_to_store_anything", async () => {
    stubApi();
    idb.get.mockRejectedValueOnce(new Error("storage disabled"));

    renderWithProviders(<SubmitCvForm />);

    expect(await screen.findByText(/Браузер заблокировал хранилище/)).toBeInTheDocument();
    // The form is still usable — only the promise of a draft is withdrawn.
    expect(screen.getByLabelText(/Фамилия/)).toBeInTheDocument();
  });
});
