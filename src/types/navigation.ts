/** Active reading session (mounted as an overlay above the always-mounted home). */
export interface ReadingRoute {
  name: 'reading';
  surahNumber: number;
  startAyah: number;
  /** Preferred page index to open (bookmark); ignored if it no longer holds the verse. */
  startPageIndex?: number;
  /** Unique per reading session; lets the reader remount with a transition. */
  sessionId: number;
}

/** Settings screen (mounted as an overlay above the always-mounted home). */
export interface SettingsRoute {
  name: 'settings';
}

/** In-app navigation state. Home stays mounted underneath the reader/settings. */
export type Route = { name: 'home' } | ReadingRoute | SettingsRoute;
