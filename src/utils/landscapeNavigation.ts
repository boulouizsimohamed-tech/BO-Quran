import type { MushafRow } from './mushafLines';

export interface LandscapeAnchor { pageIndex: number; rowIndex: number }
export interface LandscapeCellFrame { y: number; height: number }
export function previousLandscapeStart(start: number): number { return Math.max(0, start - 12); }

/** Source-row anchor, not an invented word coordinate or ayah highlight. */
export function landscapeVerseRow(rows: readonly MushafRow[], surah: number, ayah: number): number {
  const key = `${surah}:${ayah}`;
  let row = rows.findIndex((line) => line.tokens?.some((token) => token.verseKey === key));
  if (row < 0) return 0;
  if (ayah === 1) {
    while (row > 0 && rows[row - 1].kind !== 'text') row -= 1;
  }
  return row;
}

/** Native cell and row offsets are authoritative; no estimated word/page heights. */
export function landscapeAnchorAtOffset(
  cells: ReadonlyMap<number, LandscapeCellFrame>,
  rows: ReadonlyMap<number, ReadonlyMap<number, number>>,
  offset: number,
): LandscapeAnchor | null {
  for (const [pageIndex, frame] of cells) {
    if (offset < frame.y || offset >= frame.y + frame.height) continue;
    const local = offset - frame.y;
    let rowIndex = 0;
    for (const [index, y] of rows.get(pageIndex) ?? []) if (y <= local + 1) rowIndex = Math.max(rowIndex, index);
    return { pageIndex, rowIndex };
  }
  return null;
}

export function landscapeAnchorOffset(
  anchor: LandscapeAnchor,
  cells: ReadonlyMap<number, LandscapeCellFrame>,
  rows: ReadonlyMap<number, ReadonlyMap<number, number>>,
): number | null {
  const cell = cells.get(anchor.pageIndex);
  const line = rows.get(anchor.pageIndex)?.get(anchor.rowIndex);
  if (!cell || line === undefined) return null;
  return cell.y + (anchor.rowIndex === 0 ? 0 : line);
}
