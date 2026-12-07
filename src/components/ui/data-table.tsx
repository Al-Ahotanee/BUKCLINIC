"use client";

import { useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faAngleLeft,
  faAngleRight,
  faAnglesLeft,
  faAnglesRight,
  faMagnifyingGlass,
  faSort,
  faSortDown,
  faSortUp,
  faTableList,
} from "@fortawesome/free-solid-svg-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/dashboard/stat-card";
import { faIco } from "@/lib/fa";

export type Column<T> = {
  /** Stable key for React + sorting. */
  key: string;
  header: React.ReactNode;
  /** Value used for client-side sorting (strings compare with localeCompare, numbers numerically). */
  sortValue?: (row: T) => string | number | null | undefined;
  /** Cell renderer; defaults to the column key off the row (rendered as string). */
  render?: (row: T) => React.ReactNode;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  /** CSS width for the <th>, e.g. "18%" or "140px". */
  width?: string;
  className?: string;
  headerClassName?: string;
  /** Never wrap this column's content. */
  nowrap?: boolean;
};

export type SearchBox = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label?: string;
};

type DataTableProps<T> = {
  columns: Column<T>[];
  /** Client mode: all rows (filtering, sorting and paging happen here). Server mode: only the current page. */
  rows: T[] | null;
  getRowKey: (row: T) => string | number;
  loading?: boolean;
  /** Formal empty state. */
  emptyTitle: string;
  emptyDesc?: string;
  emptyAction?: React.ReactNode;
  /** Controlled search box rendered in the toolbar (typically a server-side search). */
  search?: SearchBox;
  /** Provide to add an internal search box that filters rows on the client. */
  clientFilter?: (row: T, q: string) => boolean;
  searchPlaceholder?: string;
  /** Extra buttons on the right of the toolbar (e.g. Export CSV, Register patient). */
  toolbar?: React.ReactNode;
  /** Server-driven pagination: give page/pageCount/total and the table asks for pages. */
  server?: {
    page: number;
    pageCount: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange?: (size: number) => void;
    /** Extra note when the backend caps results (e.g. "showing newest 200"). */
    capped?: boolean;
  };
  defaultPageSize?: number;
  onRowClick?: (row: T) => void;
  /** Compact row height for dense screens. */
  dense?: boolean;
  /** Minimum table width before horizontal scroll (e.g. "900px"). */
  minWidth?: string;
  /** Test id / aria label. */
  label: string;
};

const PAGE_SIZES = [10, 25, 50, 100];

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  loading,
  emptyTitle,
  emptyDesc,
  emptyAction,
  search,
  clientFilter,
  searchPlaceholder,
  toolbar,
  server,
  defaultPageSize = 10,
  onRowClick,
  dense,
  minWidth,
  label,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(defaultPageSize);
  const [q, setQ] = useState("");

  // A column with a sortValue is sortable by default; set sortable: false to opt out.
  const sortable = (c: Column<T>) => c.sortable !== false && !!c.sortValue;

  // ---- client mode pipeline -------------------------------------------------
  const filtered = useMemo(() => {
    if (!clientFilter || !q.trim()) return rows ?? [];
    return (rows ?? []).filter((r) => clientFilter(r, q.trim().toLowerCase()));
  }, [rows, clientFilter, q]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return filtered;
    const mult = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const va = col.sortValue!(a);
      const vb = col.sortValue!(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * mult;
      return String(va).localeCompare(String(vb), undefined, { numeric: true }) * mult;
    });
  }, [filtered, sort, columns]);

  const clientTotal = sorted.length;
  const pageCount = server ? server.pageCount : Math.max(1, Math.ceil(clientTotal / size));
  const current = server ? (rows ?? []) : sorted.slice(page * size, page * size + size);
  const total = server ? server.total : clientTotal;

  // Reset the local page when the query, page size or sort changes (client mode).
  // React's "adjust state during render" pattern instead of a cascading effect.
  const resetKey = `${q}|${size}|${sort?.key ?? ""}|${sort?.dir ?? ""}`;
  const [lastResetKey, setLastResetKey] = useState(resetKey);
  if (lastResetKey !== resetKey) {
    setLastResetKey(resetKey);
    setPage(0);
  }

  const rangeStart = total === 0 ? 0 : (server ? server.page : page) * size + 1;
  const rangeEnd = (server ? server.page : page) * size + current.length;

  const showSearch = !!search || !!clientFilter;
  const searchValue = search ? search.value : q;
  const onSearch = search ? search.onChange : setQ;

  function toggleSort(col: Column<T>) {
    if (!sortable(col)) return;
    setSort((s) => (s?.key !== col.key ? { key: col.key, dir: "asc" } : s.dir === "asc" ? { key: col.key, dir: "desc" } : null));
  }

  const pad = dense ? "px-3 py-1.5" : "px-3 py-2.5";

  return (
    <div className="space-y-3">
      {(showSearch || toolbar) && (
        <div className="flex flex-wrap items-center gap-2">
          {showSearch ? (
            <div className="relative min-w-56 max-w-sm flex-1">
              <FontAwesomeIcon icon={faMagnifyingGlass} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground" />
              <Input
                value={searchValue}
                onChange={(e) => onSearch(e.target.value)}
                placeholder={search?.placeholder ?? searchPlaceholder ?? "Search…"}
                className="h-10 pl-9"
                aria-label={search?.label ?? "Search table"}
              />
            </div>
          ) : (
            <div className="flex-1" />
          )}
          {toolbar}
        </div>
      )}

      {loading ? (
        <div className="space-y-2 rounded-xl border p-3">
          <Skeleton className="h-6 w-full" />
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : total === 0 ? (
        <EmptyState icon={faIco(faTableList)} title={emptyTitle} desc={emptyDesc} action={emptyAction} />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
            <table className="w-full text-left text-sm" style={minWidth ? { minWidth } : undefined} aria-label={label}>
              <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {columns.map((c) => {
                    const canSort = sortable(c);
                    const active = sort?.key === c.key;
                    return (
                      <th
                        key={c.key}
                        scope="col"
                        aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : canSort ? "none" : undefined}
                        style={{ width: c.width }}
                        className={cn(
                          "border-b px-3 py-2.5 font-semibold",
                          c.align === "right" && "text-right",
                          c.align === "center" && "text-center",
                          !c.align && "text-left",
                          c.headerClassName
                        )}
                      >
                        {canSort ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(c)}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded transition-colors hover:text-foreground",
                              active && "text-foreground",
                              c.align === "right" && "flex-row-reverse"
                            )}
                            aria-label={`Sort by ${typeof c.header === "string" ? c.header : c.key}`}
                          >
                            {c.header}
                            <FontAwesomeIcon
                              icon={!active ? faSort : sort!.dir === "asc" ? faSortUp : faSortDown}
                              className={cn("text-[9px] transition-opacity", !active && "opacity-30")}
                            />
                          </button>
                        ) : (
                          c.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {current.map((row) => (
                  <tr
                    key={getRowKey(row)}
                    tabIndex={onRowClick ? 0 : undefined}
                    role={onRowClick ? "button" : undefined}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={
                      onRowClick
                        ? (e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onRowClick(row);
                            }
                          }
                        : undefined
                    }
                    className={cn(
                      "border-b border-border/60 transition-colors last:border-0",
                      "odd:bg-background even:bg-muted/30",
                      onRowClick && "cursor-pointer hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
                    )}
                  >
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        className={cn(
                          pad,
                          c.align === "right" && "text-right",
                          c.align === "center" && "text-center",
                          c.nowrap && "whitespace-nowrap",
                          c.className
                        )}
                      >
                        {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <p aria-live="polite">
              Showing <span className="font-medium text-foreground tabular-nums">{rangeStart.toLocaleString()}</span>–
              <span className="font-medium text-foreground tabular-nums">{rangeEnd.toLocaleString()}</span> of{" "}
              <span className="font-semibold text-foreground tabular-nums">{total.toLocaleString()}</span>
              {server?.capped ? " (newest first)" : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5">
                <span className="sr-only">Rows per page</span>
                <select
                  value={server && server.onPageSizeChange ? undefined : size}
                  onChange={(e) => {
                    const s = Number(e.target.value);
                    if (server?.onPageSizeChange) server.onPageSizeChange(s);
                    else setSize(s);
                  }}
                  className="h-8 rounded-md border bg-background px-2 text-xs"
                  aria-label="Rows per page"
                >
                  {PAGE_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s} / page
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="First page"
                  disabled={(server ? server.page : page) === 0}
                  onClick={() => (server ? server.onPageChange(0) : setPage(0))}
                >
                  <FontAwesomeIcon icon={faAnglesLeft} className="text-[10px]" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="Previous page"
                  disabled={(server ? server.page : page) === 0}
                  onClick={() => (server ? server.onPageChange(server.page - 1) : setPage((p) => Math.max(0, p - 1)))}
                >
                  <FontAwesomeIcon icon={faAngleLeft} className="text-[10px]" />
                </Button>
                <span className="min-w-16 text-center">
                  Page <span className="font-semibold text-foreground tabular-nums">{(server ? server.page : page) + 1}</span> of{" "}
                  <span className="font-semibold text-foreground tabular-nums">{pageCount.toLocaleString()}</span>
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="Next page"
                  disabled={(server ? server.page : page) >= pageCount - 1}
                  onClick={() => (server ? server.onPageChange(server.page + 1) : setPage((p) => Math.min(pageCount - 1, p + 1)))}
                >
                  <FontAwesomeIcon icon={faAngleRight} className="text-[10px]" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="Last page"
                  disabled={(server ? server.page : page) >= pageCount - 1}
                  onClick={() => (server ? server.onPageChange(pageCount - 1) : setPage(pageCount - 1))}
                >
                  <FontAwesomeIcon icon={faAnglesRight} className="text-[10px]" />
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
