interface Page<T> {
  data: T[] | null;
  count?: number | null;
  error: { message: string } | null;
}

export async function readAllPages<T>(
  read: (from: number, to: number) => PromiseLike<Page<T>>,
  resource: string,
): Promise<T[]> {
  const pageSize = 250;
  const rows: T[] = [];
  let total: number | null | undefined;
  while (true) {
    const { data, count, error } = await read(rows.length, rows.length + pageSize - 1);
    if (error) throw new Error(`Database error listing ${resource}: ${error.message}`);
    const incomplete = () => new Error(`Incomplete page listing ${resource}.`);
    if (!Array.isArray(data)) throw incomplete();
    if (count != null) {
      if (!Number.isSafeInteger(count) || count < 0 || (total != null && count !== total)) throw incomplete();
      total ??= count;
    }
    if (!data.length) {
      if (total != null && rows.length !== total) throw incomplete();
      return rows;
    }
    rows.push(...data);
    if (total != null && rows.length > total) throw incomplete();
    if (total == null ? data.length < pageSize : rows.length === total) return rows;
  }
}
