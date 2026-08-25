import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { renderWithProviders, sessionFixture } from "@/shared/lib/test-utils";
import { MonitoringPostPage } from "./monitoring-post-page";

vi.mock("react-router-dom", async (orig) => {
  const actual = await orig<typeof import("react-router-dom")>();
  return { ...actual, useParams: () => ({ id: "5" }) };
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const detail = {
  id: 5,
  shortcode: "ABC",
  postUrl: "https://www.instagram.com/p/ABC/",
  caption: null,
  hasThumbnail: false,
  totalLikes: 85,
  commentCount: 0,
  likersFetched: 85,
  lastCheckedAt: null,
  checked: 3,
  notLikedCount: 2,
  unknownCount: 0,
  partial: false,
  likedCount: 1,
  results: [
    { id: 1, username: "alice", fullName: "Алиса Иванова", status: "not_liked" },
    { id: 3, username: "carol", fullName: null, status: "not_liked" },
    { id: 2, username: "bob", fullName: "Борис Петров", status: "liked" },
  ],
  comments: [
    {
      id: 3,
      username: "carol",
      fullName: null,
      text: "Отличный пост!",
      commentedAt: "2026-06-18T09:00:00.000Z",
    },
  ],
};

const history = [
  {
    id: 1,
    totalLikes: 85,
    commentCount: 0,
    delta: null,
    capturedAt: "2026-06-18T08:30:00.000Z",
  },
];

// Страница мониторинга целиком под правом monitoring.*; сессия без него
// показала бы её в режиме чтения, и половина проверок здесь не имела бы смысла.
const SESSION = sessionFixture({
  role: "admin",
  roleName: "Администратор",
  isSuperuser: true,
});

describe("MonitoringPostPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("collapses participants into a summary row and opens the breakdown modal on click", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/auth/me")) return jsonResponse(SESSION);
        return String(url).endsWith("/monitoring/5/history")
          ? jsonResponse(history)
          : jsonResponse(detail);
      }),
    );

    renderWithProviders(<MonitoringPostPage />);
    const user = userEvent.setup();

    // Summary shows "liked N of M"; the per-account table is hidden until opened.
    const trigger = await screen.findByRole("button", { name: /участники/i });
    expect(screen.queryByText("@alice")).not.toBeInTheDocument();

    await user.click(trigger);

    expect(await screen.findByText("@alice")).toBeInTheDocument();
    expect(screen.getByText("@bob")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /кто поставил лайк/i })).toBeInTheDocument();
  });

  it("opens comments in a modal with who commented and what they wrote", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/auth/me")) return jsonResponse(SESSION);
        return String(url).endsWith("/monitoring/5/history")
          ? jsonResponse(history)
          : jsonResponse(detail);
      }),
    );

    renderWithProviders(<MonitoringPostPage />);
    const user = userEvent.setup();

    // The comment is hidden until the comments modal is opened.
    const trigger = await screen.findByRole("button", { name: /комментарии/i });
    expect(screen.queryByText("Отличный пост!")).not.toBeInTheDocument();

    await user.click(trigger);

    expect(await screen.findByText("Отличный пост!")).toBeInTheDocument();
    expect(screen.getByText("@carol")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /кто оставил комментарий/i })).toBeInTheDocument();
  });

  it("copies non-commenters as a numbered ФИО list from the comments modal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/auth/me")) return jsonResponse(SESSION);
        return String(url).endsWith("/monitoring/5/history")
          ? jsonResponse(history)
          : jsonResponse(detail);
      }),
    );
    renderWithProviders(<MonitoringPostPage />);
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");

    await user.click(await screen.findByRole("button", { name: /комментарии/i }));

    // carol commented; alice & bob did not. Both have ФИО → two names.
    const copyButton = await screen.findByRole("button", {
      name: /скопировать не оставивших комментарий \(2\)/i,
    });

    await user.click(copyButton);

    expect(writeText).toHaveBeenCalledWith(
      [
        "Доброго дня, коллеги",
        "",
        "https://www.instagram.com/p/ABC/",
        "",
        "Просьба оставить комментарий под этим постом тем, кто не оставил:",
        "1) Алиса Иванова",
        "2) Борис Петров",
      ].join("\n"),
    );
  });

  it("copies non-likers as a numbered ФИО list, skipping accounts without a name", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/auth/me")) return jsonResponse(SESSION);
        return String(url).endsWith("/monitoring/5/history")
          ? jsonResponse(history)
          : jsonResponse(detail);
      }),
    );
    renderWithProviders(<MonitoringPostPage />);
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");

    await user.click(await screen.findByRole("button", { name: /участники/i }));

    // Two non-likers, but carol has no ФИО → only one name in the list.
    const copyButton = await screen.findByRole("button", {
      name: /скопировать не лайкнувших \(1\)/i,
    });
    expect(screen.getByText(/1 без ФИО — не вошли в список/i)).toBeInTheDocument();

    await user.click(copyButton);

    expect(writeText).toHaveBeenCalledWith(
      [
        "Доброго дня, коллеги",
        "",
        "https://www.instagram.com/p/ABC/",
        "",
        "Просьба лайкнуть этот пост тем, кто не лайкнул:",
        "1) Алиса Иванова",
      ].join("\n"),
    );
    expect(await screen.findByRole("button", { name: /скопировано/i })).toBeInTheDocument();
  });

  it("shows «Неизвестно» and excludes unknown accounts from the reminder list", async () => {
    // Partial fetch (100 of 200): dave is not among the fetched likers, so his
    // like can't be confirmed — status «unknown», kept out of the copy list.
    const partialDetail = {
      ...detail,
      totalLikes: 200,
      likersFetched: 100,
      partial: true,
      notLikedCount: 1,
      unknownCount: 1,
      likedCount: 1,
      results: [
        {
          id: 1,
          username: "alice",
          fullName: "Алиса Иванова",
          status: "not_liked",
        },
        { id: 4, username: "dave", fullName: "Давид Ким", status: "unknown" },
        {
          id: 2,
          username: "bob",
          fullName: "Борис Петров",
          status: "liked",
        },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/auth/me")) return jsonResponse(SESSION);
        return String(url).endsWith("/monitoring/5/history")
          ? jsonResponse(history)
          : jsonResponse(partialDetail);
      }),
    );

    renderWithProviders(<MonitoringPostPage />);
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");

    await user.click(await screen.findByRole("button", { name: /участники/i }));

    // dave (unknown) renders «Неизвестно» and is NOT in the copy count.
    expect(await screen.findByText("Неизвестно")).toBeInTheDocument();
    const copyButton = await screen.findByRole("button", {
      name: /скопировать не лайкнувших \(1\)/i,
    });

    await user.click(copyButton);

    // Only alice (confirmed not_liked). dave excluded despite having a ФИО.
    expect(writeText).toHaveBeenCalledWith(
      [
        "Доброго дня, коллеги",
        "",
        "https://www.instagram.com/p/ABC/",
        "",
        "Просьба лайкнуть этот пост тем, кто не лайкнул:",
        "1) Алиса Иванова",
      ].join("\n"),
    );
  });
});
