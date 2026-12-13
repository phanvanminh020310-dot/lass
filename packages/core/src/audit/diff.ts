export interface FieldDiffEntry {
  readonly old: unknown;
  readonly new: unknown;
}

export type FieldDiffMap = Record<string, FieldDiffEntry>;

function isEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a === "object") {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

export function computeFieldDiff(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): FieldDiffMap {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const diff: FieldDiffMap = {};

  for (const key of keys) {
    const oldVal = before[key];
    const newVal = after[key];
    if (!isEqual(oldVal, newVal)) {
      diff[key] = {
        old: oldVal === undefined ? null : oldVal,
        new: newVal === undefined ? null : newVal,
      };
    }
  }

  return diff;
}
