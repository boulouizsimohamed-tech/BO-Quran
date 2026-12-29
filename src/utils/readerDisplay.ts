export interface ReaderDisplayPreferences {
  brightness: number | null;
  warmth: number;
  showSideElements: boolean;
  showStatusBar: boolean;
  showBottomControls: boolean;
  showPageTurn: boolean;
}
export const DEFAULT_READER_DISPLAY: ReaderDisplayPreferences = {
  brightness: null, warmth: 0.5, showSideElements: true,
  showStatusBar: true, showBottomControls: true, showPageTurn: false,
};
export function validReaderDisplay(value: unknown): value is ReaderDisplayPreferences {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (v.brightness === null || (typeof v.brightness === 'number' && Number.isFinite(v.brightness) && v.brightness >= 0 && v.brightness <= 1)) &&
    typeof v.warmth === 'number' && Number.isFinite(v.warmth) && v.warmth >= 0 && v.warmth <= 1 &&
    ['showSideElements', 'showStatusBar', 'showBottomControls', 'showPageTurn'].every((key) => typeof v[key] === 'boolean');
}
/** Height is deliberately absent: landscape never shrinks a page to fit vertically. */
export function landscapeReaderFont(width: number, widestNativeLine: number, referenceFont: number): number {
  const lineFit = widestNativeLine > 0 ? (width - 8) / widestNativeLine * referenceFont : 36;
  return Math.floor(Math.max(28, Math.min(40, width / 22, lineFit)) * 4) / 4;
}
