import { describe, expect, it, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/shared/lib/test-utils";
import { MonitoredPostTimeline } from "./monitored-post-timeline";
import { monitoringApi } from "../api/monitoring-api";
import type { MonitoredPostHistoryItem } from "../model/types";

const history: MonitoredPostHistoryItem[] = [
  { id: 1, totalLikes: 100, commentCount: 1, delta: null, capturedAt: "2026-06-01T10:00:00Z" },
  { id: 2, totalLikes: 130, commentCount: 2, delta: 30, capturedAt: "2026-06-02T10:00:00Z" },
  { id: 3, totalLikes: 110, commentCount: 3, delta: -20, capturedAt: "2026-06-03T10:00:00Z" },
];

describe("MonitoredPostTimeline", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should render a positive delta as neutral and a negative delta in red", async () => {
    vi.spyOn(monitoringApi, "history").mockResolvedValue(history);

    renderWithProviders(<MonitoredPostTimeline postId={1} />);

    const up = await screen.findByText("+30");
    const down = await screen.findByText("−20");
    // Monochrome theme: positive is neutral, only negatives keep the red accent.
    expect(up.className).toContain("text-foreground");
    expect(down.className).toContain("destructive");
  });

  it("should label the first point as the baseline", async () => {
    vi.spyOn(monitoringApi, "history").mockResolvedValue(history);

    renderWithProviders(<MonitoredPostTimeline postId={1} />);

    expect(await screen.findByText("старт")).toBeInTheDocument();
  });

  it("should show an empty message when there is no history", async () => {
    vi.spyOn(monitoringApi, "history").mockResolvedValue([]);

    renderWithProviders(<MonitoredPostTimeline postId={1} />);

    expect(
      await screen.findByText("История появится после первого обновления данных."),
    ).toBeInTheDocument();
  });
});
