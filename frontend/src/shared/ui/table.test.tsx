import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowNumberCell,
  TableRowNumberHead,
} from "./table";

function renderRows(count: number) {
  render(
    <Table>
      <TableHeader>
        <TableRow>
          <TableRowNumberHead />
          <TableHead>Сотрудник</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {Array.from({ length: count }, (_, index) => (
          <TableRow key={index}>
            <TableRowNumberCell>{index + 1}</TableRowNumberCell>
            <TableCell>Сотрудник {index + 1}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>,
  );
}

describe("нумерация строк", () => {
  it("should_center_the_number_and_separate_it_with_a_line", () => {
    renderRows(1);

    const cell = screen.getByText("1");
    expect(cell.className).toContain("text-center");
    // Линия между номером и данными — правая граница ячейки.
    expect(cell.className).toContain("border-r");

    const head = screen.getByText("№");
    expect(head.className).toContain("text-center");
    expect(head.className).toContain("border-r");
  });

  it("should_shade_every_second_row", () => {
    // Сплошное полотно одинаковых строк глаз теряет, и взгляд соскальзывает на
    // соседнюю строку.
    renderRows(4);

    const rows = screen.getAllByRole("row").slice(1); // без заголовка
    expect(rows[0].className).toContain("even:bg-muted");
    // Зебра живёт на строке, а не селектором из tbody: иначе её специфичность
    // выше hover, и подсветка на чётных строках перестала бы срабатывать.
    expect(rows[0].className).toContain("hover:bg-muted");
  });
});
