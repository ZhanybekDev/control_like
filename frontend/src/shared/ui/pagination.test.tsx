import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Pagination } from "./pagination";

function renderPagination(overrides: Partial<Parameters<typeof Pagination>[0]> = {}) {
  const onPageChange = vi.fn();
  const onPageSizeChange = vi.fn();
  render(
    <Pagination
      page={1}
      pageCount={4}
      pageSize={25}
      rangeStart={1}
      rangeEnd={25}
      total={100}
      onPageChange={onPageChange}
      onPageSizeChange={onPageSizeChange}
      {...overrides}
    />,
  );
  return { onPageChange, onPageSizeChange };
}

describe("Pagination", () => {
  it("should_not_use_a_native_select_for_the_page_size", async () => {
    // Нативный список рисуется средствами операционной системы и в тёмной теме
    // приложения выглядит чужим светлым окном.
    renderPagination();

    const field = screen.getByLabelText("Количество строк на странице");
    expect(field.tagName).not.toBe("SELECT");
    expect(field).toHaveAttribute("aria-haspopup", "listbox");
  });

  it("should_report_the_picked_page_size_as_a_number", async () => {
    const { onPageSizeChange } = renderPagination();
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("Количество строк на странице"));
    await user.click(screen.getByRole("option", { name: "50" }));

    // Именно число: вызывающий код кладёт его в slice, и строка сломала бы срез.
    expect(onPageSizeChange).toHaveBeenCalledWith(50);
  });

  it("should_show_the_current_size_and_the_visible_range", () => {
    renderPagination({ pageSize: 50, rangeStart: 51, rangeEnd: 100 });

    expect(screen.getByLabelText("Количество строк на странице")).toHaveTextContent("50");
    expect(screen.getByText("51–100 из 100")).toBeInTheDocument();
  });

  it("should_disable_the_edges", () => {
    renderPagination({ page: 1 });
    expect(screen.getByRole("button", { name: "Предыдущая страница" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Следующая страница" })).toBeEnabled();
  });
});
