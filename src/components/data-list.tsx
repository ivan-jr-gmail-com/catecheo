import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export type DataListColumn<Row> = {
  id: string;
  header: string;
  cell: (row: Row) => ReactNode;
  primary?: boolean;
};

export function DataList<Row>({
  caption,
  columns,
  rows,
  getRowKey,
  emptyLabel,
}: {
  caption: string;
  columns: DataListColumn<Row>[];
  rows: Row[];
  getRowKey: (row: Row) => string;
  emptyLabel: string;
}) {
  if (rows.length === 0) {
    return <p className="text-base text-muted-foreground">{emptyLabel}</p>;
  }

  const primary = columns.find((column) => column.primary) ?? columns[0];
  if (!primary) {
    return <p className="text-base text-muted-foreground">{emptyLabel}</p>;
  }
  const details = columns.filter((column) => column !== primary);

  return (
    <>
      <div className="grid gap-3 lg:hidden">
        {rows.map((row) => (
          <Card key={getRowKey(row)} className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle>
                <h3 className="text-base font-semibold leading-6">
                  {primary.cell(row)}
                </h3>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <dl className="grid gap-3">
                {details.map((column) => (
                  <div key={column.id} className="grid gap-1">
                    <dt className="text-sm text-muted-foreground">
                      {column.header}
                    </dt>
                    <dd className="min-w-0 break-words text-base">{column.cell(row)}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full border-collapse text-left text-base">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b">
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className="px-3 py-3 font-medium"
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={getRowKey(row)} className="border-b">
                {columns.map((column) => (
                  <td key={column.id} className="min-w-0 break-words px-3 py-3 align-top">
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
