import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickOption, renderWithProviders } from "@/shared/lib/test-utils";
import { CreateTaskDialog } from "./create-task-dialog";

const ME = { id: 1, username: "anna", role: "user", mustChangePassword: false };
const IVAN = { id: 2, username: "ivan", fullName: "Иван Иванов" };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubFetch() {
  const posted: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/auth/me")) return json(ME);
      if (url.includes("/users/assignable")) return json([IVAN, ME]);
      if (url.includes("/tasks") && init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)));
        return json({ id: 5 }, 201);
      }
      return json([], 200);
    }),
  );
  return posted;
}

async function fillAndSubmit(submitLabel: string) {
  await pickOption(
    userEvent.setup(),
    await screen.findByLabelText(/Исполнитель|Кто выдал/),
    "Иван Иванов",
  );
  await userEvent.type(screen.getByLabelText("Название"), "Собрать отчёт");
  await userEvent.click(screen.getByRole("button", { name: submitLabel }));
}

describe("CreateTaskDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_assign_to_the_picked_person_when_giving_a_task", async () => {
    const posted = stubFetch();
    renderWithProviders(<CreateTaskDialog mode="given" />);
    await userEvent.click(screen.getByRole("button", { name: /Создать задание/ }));

    await fillAndSubmit("Выдать");

    await waitFor(() => expect(posted[0]).toEqual({ assigneeId: 2, title: "Собрать отчёт" }));
  });

  it("should_name_the_picked_person_as_giver_when_recording_a_received_task", async () => {
    const posted = stubFetch();
    renderWithProviders(<CreateTaskDialog mode="received" />);
    await userEvent.click(screen.getByRole("button", { name: /Мне выдали задание/ }));

    await fillAndSubmit("Записать");

    await waitFor(() =>
      expect(posted[0]).toEqual({
        assigneeId: 1,
        assignedById: 2,
        title: "Собрать отчёт",
      }),
    );
  });

  it("should_not_offer_yourself_as_the_counterpart", async () => {
    stubFetch();
    renderWithProviders(<CreateTaskDialog mode="given" />);
    await userEvent.click(screen.getByRole("button", { name: /Создать задание/ }));

    await userEvent.click(await screen.findByLabelText("Исполнитель"));

    expect(screen.queryByRole("option", { name: /anna/ })).not.toBeInTheDocument();
    // Shows the person's full name, never their Instagram login.
    expect(screen.getByRole("option", { name: "Иван Иванов" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "ivan" })).not.toBeInTheDocument();
  });

  it("should_fall_back_to_the_login_when_a_person_has_no_full_name", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/auth/me")) return json(ME);
        if (url.includes("/users/assignable"))
          return json([{ id: 2, username: "ivan", fullName: null }, ME]);
        return json([], 200);
      }),
    );
    renderWithProviders(<CreateTaskDialog mode="given" />);
    await userEvent.click(screen.getByRole("button", { name: /Создать задание/ }));

    await userEvent.click(await screen.findByLabelText("Исполнитель"));
    expect(screen.getByRole("option", { name: "ivan" })).toBeInTheDocument();
  });

  it("should_keep_submit_disabled_until_a_person_and_a_title_are_set", async () => {
    stubFetch();
    renderWithProviders(<CreateTaskDialog mode="given" />);
    await userEvent.click(screen.getByRole("button", { name: /Создать задание/ }));

    const submit = await screen.findByRole("button", { name: "Выдать" });
    expect(submit).toBeDisabled();

    await pickOption(userEvent.setup(), screen.getByLabelText("Исполнитель"), "Иван Иванов");
    expect(submit).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Название"), "Что-то");
    expect(submit).toBeEnabled();
  });
});
