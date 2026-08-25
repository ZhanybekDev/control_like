import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import type { Task, TaskStatus } from "@/entities/task";
import { TasksPage } from "./tasks-page";

const ME = { id: 1, username: "anna", role: "user", mustChangePassword: false };
const IVAN = { id: 2, username: "ivan" };

function task(over: Partial<Task> & { id: number }): Task {
  return {
    title: `Задание ${over.id}`,
    description: "",
    deadline: null,
    status: "Новое" as TaskStatus,
    createdAt: "2026-07-20T10:00:00.000Z",
    updatedAt: "2026-07-20T10:00:00.000Z",
    assignee: IVAN,
    createdBy: { id: ME.id, username: ME.username },
    assignedBy: { id: ME.id, username: ME.username },
    ...over,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubFetch(inbox: Task[], outbox: Task[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/me")) return json(ME);
      if (url.includes("/users/assignable")) return json([IVAN]);
      if (url.includes("box=inbox")) return json(inbox);
      if (url.includes("box=outbox")) return json(outbox);
      return json({ message: `unexpected ${url}` }, 500);
    }),
  );
}

describe("TasksPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_show_the_inbox_tasks_by_default", async () => {
    stubFetch([task({ id: 1, title: "Собрать отчёт" })], []);
    renderWithProviders(<TasksPage />);

    expect(await screen.findByText("Собрать отчёт")).toBeInTheDocument();
  });

  it("should_count_only_unaccepted_tasks_in_the_tab_badge", async () => {
    stubFetch(
      [
        task({ id: 1, status: "Новое" }),
        task({ id: 2, status: "Принято" }),
        task({ id: 3, status: "Выполнено" }),
      ],
      [],
    );
    renderWithProviders(<TasksPage />);

    const inboxTab = await screen.findByRole("tab", { name: /Мои задания/ });
    await waitFor(() => expect(inboxTab).toHaveTextContent("2"));
  });

  it("should_filter_the_list_by_status", async () => {
    stubFetch(
      [
        task({ id: 1, title: "Новая штука", status: "Новое" }),
        task({ id: 2, title: "Уже в работе", status: "В работе" }),
      ],
      [],
    );
    renderWithProviders(<TasksPage />);
    await screen.findByText("Новая штука");

    await userEvent.click(screen.getByRole("button", { name: "В работе" }));

    expect(screen.getByText("Уже в работе")).toBeInTheDocument();
    expect(screen.queryByText("Новая штука")).not.toBeInTheDocument();
  });

  it("should_show_an_empty_state_when_nothing_was_assigned", async () => {
    stubFetch([], []);
    renderWithProviders(<TasksPage />);

    expect(await screen.findByText("Вам пока не выдали ни одного задания.")).toBeInTheDocument();
  });

  it("should_show_the_error_state_when_the_list_fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/auth/me")) return json(ME);
        if (url.includes("/users/assignable")) return json([IVAN]);
        return json({ message: "Всё сломалось" }, 500);
      }),
    );
    renderWithProviders(<TasksPage />);

    expect(await screen.findByText("Всё сломалось")).toBeInTheDocument();
  });

  it("should_keep_the_chosen_status_filter_across_a_tab_switch", async () => {
    // Radix unmounts the inactive tab, so a filter owned by the tab body would
    // silently reset every time the user looks at the other box.
    stubFetch(
      [task({ id: 1, title: "Входящее в работе", status: "В работе" })],
      [task({ id: 2, title: "Выданное новое", status: "Новое" })],
    );
    renderWithProviders(<TasksPage />);
    await screen.findByText("Входящее в работе");

    await userEvent.click(screen.getByRole("button", { name: "В работе" }));
    await userEvent.click(screen.getByRole("tab", { name: /Выданные мной/ }));

    expect(await screen.findByText("Нет заданий со статусом «В работе».")).toBeInTheDocument();
    expect(screen.queryByText("Выданное новое")).not.toBeInTheDocument();
  });
});
