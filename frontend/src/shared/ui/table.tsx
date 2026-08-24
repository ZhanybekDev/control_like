import * as React from "react"

import { cn } from "@/shared/lib/utils"

function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        // Чередование фона: сплошное полотно из тридцати одинаковых строк глаз
        // теряет, и взгляд соскальзывает на соседнюю. Оттенок нарочно едва
        // заметный — он должен помогать вести строку, а не рябить.
        //
        // Зебра стоит на самой строке, а не селектором из `tbody`: там она
        // получила бы специфичность выше, чем `hover`, и подсветка на чётных
        // строках перестала бы срабатывать.
        "border-b transition-colors even:bg-muted/25 hover:bg-muted/60 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-2 text-left align-middle font-medium text-muted-foreground whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

/**
 * Заголовок колонки с номером строки.
 *
 * Отдельные компоненты, а не набор классов в каждой таблице: номер выглядит
 * одинаково в пяти реестрах, и править его вид приходилось бы в пяти местах.
 */
function TableRowNumberHead({
  className,
  ...props
}: React.ComponentProps<"th">) {
  return (
    <TableHead
      className={cn("w-12 border-r text-center", className)}
      {...props}
    >
      №
    </TableHead>
  )
}

/** Ячейка с номером строки: по центру и отделена от данных линией. */
function TableRowNumberCell({
  className,
  children,
  ...props
}: React.ComponentProps<"td">) {
  return (
    <TableCell
      className={cn(
        "border-r text-center tabular-nums text-muted-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </TableCell>
  )
}

export {
  Table,
  TableRowNumberHead,
  TableRowNumberCell,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
