"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from "@/components/ui/pagination";

export function PageTurn({
  page,
  pages,
  onTurn,
}: {
  page: number;
  pages: number;
  onTurn: (page: number) => void;
}) {
  if (pages < 2) return null;
  return (
    <Pagination className="mx-0 w-auto">
      <PaginationContent className="gap-2">
        {page > 1 ? (
          <PaginationItem>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => onTurn(page - 1)}
            >
              <ChevronLeft data-icon="inline-start" />
              Back
            </Button>
          </PaginationItem>
        ) : null}
        {page < pages ? (
          <PaginationItem>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => onTurn(page + 1)}
            >
              Next
              <ChevronRight data-icon="inline-end" />
            </Button>
          </PaginationItem>
        ) : null}
      </PaginationContent>
    </Pagination>
  );
}
