const DEFAULT_PAGE_SIZE = 1000;

/**
 * Fetches all PostgREST pages using `.range()` so queries never silently truncate at 1,000 rows.
 */
export async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>,
  errorMessage = 'Không thể tải dữ liệu.',
  pageSize = DEFAULT_PAGE_SIZE
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const res = await fetchPage(from, from + pageSize - 1);
    if (res?.error) {
      throw new Error(res.error.message || errorMessage);
    }
    const page = Array.isArray(res?.data) ? (res.data as T[]) : [];
    rows.push(...page);
    if (page.length < pageSize) {
      break;
    }
  }
  return rows;
}
