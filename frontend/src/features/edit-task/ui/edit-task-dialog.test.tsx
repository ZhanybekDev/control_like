import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clearDate, renderWithProviders } from "@/shared/lib/test-utils";
import type { Task } from "@/entities/task";
import { EditTaskDialog } from "./edit-task-dialog";

const ANNA = { id: 1, username: "anna" };
const IVAN = { id: 2, username: "ivan" };

function task(over: Partial<Task> = {}): Task {
  return {
    id: 7,
    title: "Отчёт",
    description: "По неделе",
    deadline: null,
    status: "Новое",
    createdAt: "2026-07-20T10:00:00.000Z",
    updatedAt: "2026-07-20T10:00:00.000Z",
    assignee: IVAN,
    createdBy: ANNA,
    assignedBy: ANNA,
    ...over,
  };
}

function stubFetch() {
  const patched: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PATCH") patched.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify(task()), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  return patched;
}

async function open() {
  await userEvent.click(screen.getByRole("button", { name: /Изменить/ }));
}

describe("EditTaskDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_send_only_the_fields_that_changed", async () => {
    const patched = stubFetch();
    renderWithProviders(<EditTaskDialog task={task()} />);
    await open();

    const title = screen.getByLabelText("Название");
    await userEvent.clear(title);
    await userEvent.type(title, "Отчёт за июль");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(patched[0]).toEqual({ title: "Отчёт за июль" }));
  });

  it("should_clear_a_deadline_by_sending_null", async () => {
    const patched = stubFetch();
    renderWithProviders(<EditTaskDialog task={task({ deadline: "2026-08-01T00:00:00.000Z" })} />);
    await open();

    // Поле только для чтения: дату стирают крестиком в календаре.
    await clearDate(userEvent.setup(), screen.getByLabelText("Срок"));
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    // Building a Date from an empty string would throw instead of clearing it.
    await waitFor(() => expect(patched[0]).toEqual({ deadline: null }));
  });

  it("should_not_send_anything_when_nothing_changed", async () => {
    const patched = stubFetch();
    renderWithProviders(<EditTaskDialog task={task()} />);
    await open();

    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    expect(patched).toHaveLength(0);
  });

  it("should_reseed_the_form_from_the_task_each_time_it_opens", async () => {
    const patched = stubFetch();
    const { rerender } = renderWithProviders(<EditTaskDialog task={task()} />);

    // Opened and abandoned before anyone else touched the task.
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Отмена" }));

    // Somebody else renamed it; the page refetched and passed the new task down.
    rerender(<EditTaskDialog task={task({ title: "Отчёт за июль" })} />);
    await open();

    expect(screen.getByLabelText("Название")).toHaveValue("Отчёт за июль");

    // Saving a description change must not carry the stale title back with it.
    const description = screen.getByLabelText("Описание");
    await userEvent.clear(description);
    await userEvent.type(description, "Уточнил");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(patched[0]).toEqual({ description: "Уточнил" }));
  });

  it("should_keep_submit_disabled_without_a_title", async () => {
    stubFetch();
    renderWithProviders(<EditTaskDialog task={task()} />);
    await open();

    await userEvent.clear(screen.getByLabelText("Название"));
    expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled();
  });

  it("should_surface_a_failed_save", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "Задание уже принято" }), {
            status: 403,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    renderWithProviders(<EditTaskDialog task={task()} />);
    await open();

    const title = screen.getByLabelText("Название");
    await userEvent.clear(title);
    await userEvent.type(title, "Другое");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(await screen.findByText("Задание уже принято")).toBeInTheDocument();
  });

  it("should_not_resend_an_untouched_field_when_the_task_changes_while_open", async () => {
    const patched = stubFetch();
    const { rerender } = renderWithProviders(<EditTaskDialog task={task()} />);
    await open();

    // The user is typing a description when the other owner renames the task
    // and the page refetches underneath them.
    const description = screen.getByLabelText("Описание");
    await userEvent.clear(description);
    await userEvent.type(description, "Уточнил");
    rerender(<EditTaskDialog task={task({ title: "Отчёт за июль" })} />);

    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    // Only the field they actually touched travels; the rename survives.
    await waitFor(() => expect(patched[0]).toEqual({ description: "Уточнил" }));
  });
});
