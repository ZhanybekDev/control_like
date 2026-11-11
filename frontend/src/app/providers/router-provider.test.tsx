import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/shared/ui";
import { RouterProvider } from "./router-provider";

// Через настоящий RouterProvider: проверяется не только сама страница, но и то,
// что неизвестный адрес до неё доходит, а не рисует пустой экран.
function renderAt(path: string) {
  window.history.pushState({}, "", path);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 401 })),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider />
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

describe("RouterProvider — неизвестный адрес", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.pushState({}, "", "/");
  });

  it("explains that the page does not exist and offers the way to the home page", async () => {
    renderAt("/cv");

    expect(await screen.findByText("Такой страницы нет")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Перейти на главную/ })).toHaveAttribute(
      "href",
      "/",
    );
  });

  // Старая публичная ссылка может попасть к человеку без учётки — ему нужно
  // объяснение, а не форма входа.
  it("shows the page without sending an anonymous visitor to the login form", async () => {
    renderAt("/apply");

    expect(await screen.findByText("Такой страницы нет")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/apply");
    expect(screen.queryByLabelText("Пароль")).not.toBeInTheDocument();
  });
});
