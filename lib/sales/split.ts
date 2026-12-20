export function leadSplit(row: {
  leads: number;
  contacted?: number;
  replied?: number;
}) {
  const contacted = Math.min(row.leads, row.contacted ?? 0);
  const replied = Math.min(contacted, row.replied ?? 0);
  return {
    replied,
    quiet: contacted - replied,
    waiting: row.leads - contacted,
  };
}
