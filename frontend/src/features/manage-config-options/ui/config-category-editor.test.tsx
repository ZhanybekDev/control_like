import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { ConfigCategoryEditor } from "./config-category-editor";

const OPTIONS = [{ id: 1, category: "position", value: "Инспектор" }];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Records every mutating call so the tests can assert what was sent.
function stubApi() {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({
        url,
        method,
        body: init?.body ? JSON.parse(init.body as string) : undefined,
      });
      if (method === "POST") return json({ id: 2, category: "position", value: "Сотрудник" }, 201);
      if (method === "DELETE") return new Response(null, { status: 204 });
      return json(OPTIONS);
    }),
  );
  return calls;
}

describe("ConfigCategoryEditor", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_list_existing_options", async () => {
    stubApi();
    renderWithProviders(
      <ConfigCategoryEditor
        category="position"
        title="Должности"
        addPlaceholder="Новая должность"
      />,
    );

    expect(await screen.findByText("Инспектор")).toBeInTheDocument();
  });

  it("should_post_a_new_option", async () => {
    const calls = stubApi();
    renderWithProviders(
      <ConfigCategoryEditor
        category="position"
        title="Должности"
        addPlaceholder="Новая должность"
      />,
    );

    await userEvent.type(await screen.findByLabelText("Добавить в «Должности»"), "Сотрудник");
    await userEvent.click(screen.getByRole("button", { name: /Добавить/ }));

    await waitFor(() => {
      const post = calls.find((c) => c.method === "POST");
      expect(post?.body).toEqual({ category: "position", value: "Сотрудник" });
    });
  });

  it("should_delete_an_option_after_confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const calls = stubApi();
    renderWithProviders(
      <ConfigCategoryEditor
        category="position"
        title="Должности"
        addPlaceholder="Новая должность"
      />,
    );

    await userEvent.click(await screen.findByRole("button", { name: "Удалить «Инспектор»" }));

    await waitFor(() => {
      const del = calls.find((c) => c.method === "DELETE");
      expect(del?.url).toContain("/config-options/1");
    });
  });
});
