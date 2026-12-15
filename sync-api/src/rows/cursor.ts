export function pullCursor(param: string | null): number {
  const value = Number(param ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

export const PULL_PAGE_SIZE = 200;
