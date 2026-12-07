export function parseCampaignIds(raw: string): { ids: number[] | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ids: null };
  const parts = trimmed.split(",").map((s) => s.trim());
  const ids: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      return { ids: null, error: "Invalid campaign IDs: use comma-separated positive integers" };
    }
    const num = Number(part);
    if (!Number.isSafeInteger(num) || num <= 0) {
      return { ids: null, error: "Invalid campaign IDs: use comma-separated positive integers" };
    }
    ids.push(num);
  }
  return { ids };
}
