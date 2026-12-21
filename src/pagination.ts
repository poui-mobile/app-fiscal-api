export type PageResult<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  from: number;
  to: number;
};

export function paginateItems<T>(
  items: T[],
  pageQuery?: string,
  pageSizeQuery?: string,
): PageResult<T> {
  const total = items.length;
  if (pageQuery == null && pageSizeQuery == null) {
    return {
      items,
      total,
      page: 1,
      pageSize: total || 1,
      totalPages: 1,
      from: total ? 1 : 0,
      to: total,
    };
  }

  const pageSize = Math.min(Math.max(Number(pageSizeQuery) || 10, 1), 100);
  const totalPages = Math.max(1, Math.ceil(total / pageSize) || 1);
  const page = Math.min(Math.max(Number(pageQuery) || 1, 1), totalPages);
  const start = (page - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    items: slice,
    total,
    page,
    pageSize,
    totalPages,
    from: total === 0 ? 0 : start + 1,
    to: start + slice.length,
  };
}
