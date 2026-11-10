import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { MonitoredThumbnail } from "./monitored-thumbnail";

// IntersectionObserver, которым тест управляет сам: `reveal()` сообщает, что
// элемент подошёл к экрану.
function stubIntersectionObserver() {
  const callbacks: IntersectionObserverCallback[] = [];
  class FakeObserver {
    constructor(callback: IntersectionObserverCallback) {
      callbacks.push(callback);
    }
    observe() {}
    disconnect() {}
    unobserve() {}
  }
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  return {
    reveal: () =>
      act(() => {
        for (const callback of callbacks)
          callback(
            [{ isIntersecting: true } as IntersectionObserverEntry],
            {} as IntersectionObserver,
          );
      }),
  };
}

describe("MonitoredThumbnail", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("не качает превью, пока карточка далеко от экрана, и качает при приближении", async () => {
    const io = stubIntersectionObserver();
    const fetchMock = vi.fn(async () => new Response(new Blob(["jpeg"], { type: "image/jpeg" })));
    vi.stubGlobal("fetch", fetchMock);
    // В jsdom нет blob URL; файлы vitest изолированы, подмена не утекает.
    URL.createObjectURL = () => "blob:thumb";
    URL.revokeObjectURL = () => {};

    const { container } = render(<MonitoredThumbnail id={7} hasThumbnail />);

    expect(fetchMock).not.toHaveBeenCalled();

    io.reveal();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toMatch(/\/monitoring\/7\/thumbnail$/);
    await vi.waitFor(() => expect(container.querySelector("img")).toHaveAttribute("src", "blob:thumb"));
  });

  it("не ходит за превью, которого у поста нет", () => {
    const io = stubIntersectionObserver();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<MonitoredThumbnail id={7} hasThumbnail={false} />);
    io.reveal();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
