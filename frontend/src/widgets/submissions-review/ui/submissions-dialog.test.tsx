import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/shared/lib/test-utils";

// The review body has its own test; stub it so this focuses on the trigger.
vi.mock("./submissions-review", () => ({
  SubmissionsReview: () => <div>Тело списка заявок</div>,
}));

import { SubmissionsDialog } from "./submissions-dialog";

const SUBMISSIONS = [
  { id: 1, status: "pending" },
  { id: 2, status: "approved" },
];

function stub() {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(SUBMISSIONS), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
}

describe("SubmissionsDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("should_badge_the_pending_count_and_open_the_review_modal", async () => {
    stub();
    renderWithProviders(<SubmissionsDialog />);

    const button = await screen.findByRole("button", { name: /Заявки/ });
    // One of the two submissions is pending.
    await waitFor(() => expect(button).toHaveTextContent("1"));

    await userEvent.click(button);

    expect(await screen.findByText("Тело списка заявок")).toBeInTheDocument();
  });
});
