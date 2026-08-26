#!/usr/bin/env python3
"""Файл Word со списком для рассылки: ФИО, ПИН для входа, номер.

Скрипт — форматтер, а не выгрузчик: строки он читает со стандартного ввода, в
базу не ходит и не знает ни адресов сервера, ни паролей. Поэтому его безопасно
держать в репозитории, а сам файл со списком там оказаться не должен — в нём
персональные данные и рабочие идентификаторы тридцати с лишним человек.

Источник данных — прод: рассылка нужна по тем ПИНам, которые реально назначены
сотрудникам, а локальная база даёт свои значения и другой состав.

    ssh mak@10.80.10.128 'cd ~/control_like && docker compose exec -T postgres \
      psql -U postgres -d control_like -tA -F"|" -c "
        SELECT \"fullName\", pin, phone FROM account
        WHERE pin LIKE '"'"'0%'"'"' ORDER BY \"fullName\";"' \
      | python3 scripts/export-logins.py ~/Desktop/Вход\\ в\\ систему.docx
"""

import sys
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt

PASSWORD = '123456'


def read_rows(stream) -> list[tuple[str, str, str]]:
    """Строки вида `ФИО|ПИН|номер`. Пустые и битые пропускаем с предупреждением."""
    rows: list[tuple[str, str, str]] = []
    for number, line in enumerate(stream, start=1):
        line = line.strip()
        if not line:
            continue
        parts = line.split('|')
        if len(parts) != 3:
            print(f'строка {number} пропущена, ожидалось 3 поля: {line!r}',
                  file=sys.stderr)
            continue
        full_name, pin, phone = (part.strip() for part in parts)
        if not pin:
            print(f'строка {number} пропущена, пустой ПИН: {line!r}',
                  file=sys.stderr)
            continue
        rows.append((full_name or '—', pin, phone or '—'))
    return rows


def build(rows: list[tuple[str, str, str]], target: Path) -> None:
    document = Document()

    heading = document.add_heading('Вход в систему ССИ', level=1)
    heading.alignment = WD_ALIGN_PARAGRAPH.CENTER

    document.add_paragraph('Адрес: https://ssi-dev.com')
    # Пароль общий, поэтому он в шапке, а не колонкой: в таблице он повторился
    # бы столько раз, сколько строк, и потерялся бы среди цифр.
    document.add_paragraph(f'Пароль у всех одинаковый: {PASSWORD}')

    document.add_paragraph('Что сделать после входа:')
    for step in (
        'Придумать свой пароль — система попросит сразу.',
        'Указать настоящий ПИН (14 цифр из паспорта). ПИН в таблице временный, '
        'он собран из вашего номера телефона и нужен только для первого входа.',
        'Заполнить недостающие данные профиля, если система их спросит.',
    ):
        document.add_paragraph(step, style='List Number')

    table = document.add_table(rows=1, cols=4)
    table.style = 'Table Grid'
    for cell, title in zip(table.rows[0].cells, ('№', 'ФИО', 'ПИН для входа', 'Номер')):
        cell.text = title
        cell.paragraphs[0].runs[0].bold = True

    for index, (full_name, pin, phone) in enumerate(rows, start=1):
        cells = table.add_row().cells
        cells[0].text = str(index)
        cells[1].text = full_name
        # Моноширинный шрифт: четырнадцать цифр подряд иначе трудно сверять.
        run = cells[2].paragraphs[0].add_run(pin)
        run.font.name = 'Courier New'
        run.font.size = Pt(11)
        cells[3].text = phone

    document.save(target)


def main() -> int:
    if len(sys.argv) != 2:
        print('использование: … | export-logins.py <путь к .docx>', file=sys.stderr)
        return 2

    rows = read_rows(sys.stdin)
    if not rows:
        # Пустой файл выглядел бы как «никому ничего не нужно» — это неправда,
        # это сломанная выборка.
        print('на входе нет ни одной строки — файл не создан', file=sys.stderr)
        return 1

    target = Path(sys.argv[1]).expanduser()
    build(rows, target)
    print(f'{target} — {len(rows)} сотрудников')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
