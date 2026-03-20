export const normalizeEmail = (value: string) => value.trim().toLowerCase();

export const normalizeText = (value: string | null | undefined) =>
  (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const normalizeDistinctList = (values: string[] = []) => {
  const seen = new Set<string>();
  const output: string[] = [];
  values.forEach((value) => {
    const cleaned = value.trim();
    const key = normalizeText(cleaned);
    if (!cleaned || !key || seen.has(key)) return;
    seen.add(key);
    output.push(cleaned);
  });
  return output;
};

export const clampNullableInt = (value: number | null | undefined, min: number, max: number) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, Math.round(value)));
};
