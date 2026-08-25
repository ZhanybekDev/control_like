import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import type { TaskComment } from "@/entities/task";
import { TaskComments } from "./task-comments";

const ANNA = { id: 1, username: "anna" };
const IVAN = { id: 2, username: "ivan" };

function comment(over: Partial<TaskComment> & { id: number }): TaskComment {
  return {
    text: "Как продвигается?",
    createdAt: "2026-07-22T09:00:00.000Z",
    author: ANNA,
    ...over,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubFetch(existing: TaskComment[]) {
  const posted: unknown[] = [];
  const deleted: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)));
        return json(comment({ id: 2 }));
      }
      if (init?.method === "DELETE") {
        deleted.push(url);
        return new Response(null, { status: 204 });
      }
      return json(existing);
    }),
  );
  return { posted, deleted };
}

describe("TaskComments", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_render_the_thread", async () => {
    stubFetch([comment({ id: 1 })]);
    renderWithProviders(<TaskComments taskId={7} viewerId={ANNA.id} />);

    expect(await screen.findByText("Как продвигается?")).toBeInTheDocument();
    expect(screen.getByText("anna")).toBeInTheDocument();
  });

  it("should_show_an_empty_state_when_nobody_wrote", async () => {
    stubFetch([]);
    renderWithProviders(<TaskComments taskId={7} viewerId={ANNA.id} />);

    expect(await screen.findByText("Пока никто не написал.")).toBeInTheDocument();
  });

  it("should_submit_on_ctrl_enter", async () => {
    const { posted } = stubFetch([]);
    renderWithProviders(<TaskComments taskId={7} viewerId={ANNA.id} />);

    const box = await screen.findByLabelText("Комментарий");
    await userEvent.type(box, "Уже почти{Control>}{Enter}{/Control}");

    await waitFor(() => expect(posted[0]).toEqual({ text: "Уже почти" }));
  });

  it("should_block_sending_empty_or_whitespace_only_text", async () => {
    stubFetch([]);
    renderWithProviders(<TaskComments taskId={7} viewerId={ANNA.id} />);

    const send = await screen.findByRole("button", { name: /Отправить/ });
    expect(send).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Комментарий"), "   ");
    expect(send).toBeDisabled();
  });

  it("should_offer_delete_only_on_your_own_comments", async () => {
    stubFetch([comment({ id: 1, author: ANNA }), comment({ id: 2, author: IVAN, text: "Ответ" })]);
    renderWithProviders(<TaskComments taskId={7} viewerId={ANNA.id} />);

    await screen.findByText("Ответ");
    expect(screen.getAllByLabelText("Удалить комментарий")).toHaveLength(1);
  });

  it("should_delete_your_own_comment", async () => {
    const { deleted } = stubFetch([comment({ id: 1, author: ANNA })]);
    renderWithProviders(<TaskComments taskId={7} viewerId={ANNA.id} />);

    await userEvent.click(await screen.findByLabelText("Удалить комментарий"));
    await waitFor(() => expect(deleted[0]).toContain("/tasks/7/comments/1"));
  });

  it("should_surface_a_failed_deletion_instead_of_silently_leaving_it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "DELETE")
          return json({ message: "Удалить можно только свой комментарий" }, 403);
        return json([comment({ id: 1, author: ANNA })]);
      }),
    );
    renderWithProviders(<TaskComments taskId={7} viewerId={ANNA.id} />);

    await userEvent.click(await screen.findByLabelText("Удалить комментарий"));

    expect(await screen.findByText("Удалить можно только свой комментарий")).toBeInTheDocument();
  });
});
