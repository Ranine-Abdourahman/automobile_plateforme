import { z } from "zod";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
/** Deep offsets are slow and never useful to a person: narrow the search instead. */
export const MAX_PAGE = 10_000;

/** Page parameters as received from a query string or a form. */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});

export type Pagination = z.infer<typeof paginationSchema>;

export type Page<Item> = {
  items: Item[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

export function toSkipTake(pagination: Pagination): { skip: number; take: number } {
  return { skip: (pagination.page - 1) * pagination.pageSize, take: pagination.pageSize };
}

export function buildPage<Item>(items: Item[], total: number, pagination: Pagination): Page<Item> {
  return {
    items,
    total,
    page: pagination.page,
    pageSize: pagination.pageSize,
    pageCount: Math.ceil(total / pagination.pageSize),
  };
}
