"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, getPageSize, setPageSize, subscribePageSize } from "@/lib/page-size";
import type { PagedResult } from "@/lib/types";

/**
 * The pages to offer: the first two, the last two, and the ones either side of the current
 * page, with a gap (null) where pages are skipped. 1 2 … 49 50 51 … 99 100.
 */
export function pageNumbers(current: number, total: number): (number | null)[] {
  const wanted = new Set([1, 2, total - 1, total, current - 1, current, current + 1]);
  const pages = [...wanted].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  pages.forEach((page, index) => {
    const previous = pages[index - 1];
    if (previous !== undefined && page - previous === 2) out.push(page - 1);
    else if (previous !== undefined && page - previous > 2) out.push(null);
    out.push(page);
  });
  return out;
}

export function PaginationBar<T>({
  result,
  onPageChange,
}: {
  result: PagedResult<T> | undefined;
  onPageChange: (page: number) => void;
}) {
  const queryClient = useQueryClient();
  const size = useSyncExternalStore(subscribePageSize, getPageSize, () => DEFAULT_PAGE_SIZE);
  const [target, setTarget] = useState("");
  const goId = useId();

  if (!result || result.totalCount === 0) return null;

  const totalPages = Math.max(result.totalPages, 1);
  const start = (result.page - 1) * result.pageSize + 1;
  const end = Math.min(result.page * result.pageSize, result.totalCount);

  function changeSize(value: number) {
    setPageSize(value);
    onPageChange(1);
    // Every paged list follows the choice; the ones on screen are asked again.
    void queryClient.invalidateQueries();
  }

  function go() {
    const page = Number(target);
    if (Number.isInteger(page) && page >= 1 && page <= totalPages) onPageChange(page);
    setTarget("");
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <span>
          {start}–{end} sur {result.totalCount}
        </span>
        <div className="flex items-center gap-2">
          <Select value={String(size)} onValueChange={(value) => value && changeSize(Number(value))}>
            <SelectTrigger size="sm" className="w-20" aria-label="Nombre par page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span>par page</span>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Page précédente"
            disabled={result.page <= 1}
            onClick={() => onPageChange(result.page - 1)}
          >
            <ChevronLeft />
          </Button>
          {pageNumbers(result.page, totalPages).map((page, index) =>
            page === null ? (
              <span key={`gap-${index}`} className="px-1 text-sm text-muted-foreground" aria-hidden>
                …
              </span>
            ) : (
              <Button
                key={page}
                variant={page === result.page ? "default" : "ghost"}
                size="sm"
                className="min-w-8 px-2 tabular-nums"
                aria-label={`Page ${page}`}
                aria-current={page === result.page ? "page" : undefined}
                onClick={() => page !== result.page && onPageChange(page)}
              >
                {page}
              </Button>
            ),
          )}
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Page suivante"
            disabled={result.page >= totalPages}
            onClick={() => onPageChange(result.page + 1)}
          >
            <ChevronRight />
          </Button>
          <form
            className="ml-2 flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              go();
            }}
          >
            <label htmlFor={goId} className="text-sm text-muted-foreground">
              Aller à
            </label>
            <Input
              id={goId}
              inputMode="numeric"
              className="h-8 w-16"
              placeholder={String(result.page)}
              value={target}
              onChange={(event) => setTarget(event.target.value.replace(/\D/g, ""))}
            />
          </form>
        </div>
      )}
    </div>
  );
}
