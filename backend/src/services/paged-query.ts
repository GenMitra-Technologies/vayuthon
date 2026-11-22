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
    if (!data?.length) return rows;
    rows.push(...data);
    total ??= count;
    if (total == null ? data.length < pageSize : rows.length >= total) return rows;
  }
}
