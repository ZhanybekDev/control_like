import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { ProposalsReview } from "./proposals-review";

const PROPOSALS = [
  {
    id: 1,
    description: "Добавьте тёмную тему",
    status: "in_progress",
    createdAt: "2026-07-02T10:00:00.000Z",
    author: { id: 2, username: "ivan", fullName: "Иван Иванов" },
  },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stub() {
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
      if (method === "PATCH") return json({ ...PROPOSALS[0], status: "accepted" });
      return json(PROPOSALS);
    }),
  );
  return calls;
}

describe("ProposalsReview", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_show_the_proposal_with_its_author", async () => {
    stub();
    renderWithProviders(<ProposalsReview />);

    expect(await screen.findByText("Добавьте тёмную тему")).toBeInTheDocument();
    // Author shown by full name, not login.
    expect(screen.getByText(/Иван Иванов/)).toBeInTheDocument();
  });

  it("should_change_a_proposal_status", async () => {
    const calls = stub();
    renderWithProviders(<ProposalsReview />);

    const select = await screen.findByLabelText("Статус предложения #1");
    await userEvent.selectOptions(select, "accepted");

    await waitFor(() => {
      const patch = calls.find((c) => c.method === "PATCH");
      expect(patch?.url).toContain("/proposals/1");
      expect(patch?.body).toEqual({ status: "accepted" });
    });
  });
});
