export function summarize(rows) {
  // Keep the arrival sequence independent of the order rendered in the table.
  const quoted = rows.filter(row => row.status === 'quoted');
  const ordered = [...rows].sort((a, b) =>
    ((a.price ?? Infinity) - (b.price ?? Infinity)) ||
    ((a.sequence ?? Infinity) - (b.sequence ?? Infinity)) ||
    a.provider.localeCompare(b.provider));
  return {
    ordered,
    firstMs: quoted.length ? Math.min(...quoted.map(row => row.elapsedMs)) : null,
    lowest: ordered[0]?.price ?? null,
    finished: rows.filter(row => row.sequence != null).length,
    available: quoted.length
  };
}
