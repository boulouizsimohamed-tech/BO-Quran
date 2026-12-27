import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const GITHUB_REPO = 'boulouizsimohamed-tech/BO-Quran';
const GITHUB_RELEASES_LATEST_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const GITHUB_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'BO-Quran-App',
};
const FALLBACK_VERSION = '1.0.2';

const UPDATE_STATE_KEY = 'sakinah:v1:update-check-state';
/** Background startup checks run at most once per 24 hours. */
export const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface UpdateApkAsset {
  name: string;
  downloadUrl: string;
  /** Size in bytes (0 when GitHub does not report it). */
  size: number;
}

export interface UpdateInfo {
  /** Normalised version without a leading "v" (e.g. "1.0.2"). */
  version: string;
  tagName: string;
  title: string;
  notes: string;
  publishedAt: string | null;
  /** GitHub release page (also used as download fallback when no APK exists). */
  htmlUrl: string;
  /** Direct Android APK asset, preferring arm64 when several are attached. */
  apk: UpdateApkAsset | null;
  /** Direct APK URL, falling back to the release page when no APK is attached. */
  downloadUrl: string;
}

export interface StoredUpdateState {
  lastCheckTimestamp: number;
  dismissedVersion: string | null;
}

let cachedLatestUpdate: UpdateInfo | null = null;
type UpdateChangeListener = (knownUpdate: UpdateInfo | null) => void;
const updateChangeListeners = new Set<UpdateChangeListener>();

function notifyUpdateChange(): void {
  const knownUpdate = getKnownAvailableUpdate();
  updateChangeListeners.forEach((listener) => {
    try {
      listener(knownUpdate);
    } catch {
      // A listener must never break the update check itself.
    }
  });
}

/**
 * Subscribes to changes in the known newer release (startup fetch / manual
 * check / dismissal). Returns an unsubscribe function.
 */
export function subscribeToUpdateChange(listener: UpdateChangeListener): () => void {
  updateChangeListeners.add(listener);
  return () => {
    updateChangeListeners.delete(listener);
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeVersionTag(version: string): string {
  return version.trim().replace(/^[vV]\s*/, '');
}

/**
 * Compares two semver-like version strings, stripping a leading "v"/"V" and
 * ignoring prerelease/build suffixes safely (so "v1.0.2-beta" equals "1.0.2").
 * Returns 1 when remote is newer, -1 when older, 0 when equal.
 */
export function compareVersions(remote: string, current: string): number {
  const parse = (value: string): number[] => {
    const core = normalizeVersionTag(value).split(/[-+]/)[0] ?? '';
    return core.split('.').map((part) => {
      const match = part.match(/^\d+/);
      return match ? Number(match[0]) || 0 : 0;
    });
  };
  const left = parse(remote);
  const right = parse(current);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

/** Current installed app version from app config, with a safe fallback. */
export function getCurrentAppVersion(): string {
  const version = Constants.expoConfig?.version;
  return typeof version === 'string' && version.trim().length > 0
    ? version.trim()
    : FALLBACK_VERSION;
}

function parseRelease(payload: unknown): UpdateInfo | null {
  if (!isRecord(payload)) return null;
  const tagName = readString(payload.tag_name);
  const title = readString(payload.name) || tagName;
  const htmlUrl = readString(payload.html_url);
  if (!htmlUrl) return null;

  const version = normalizeVersionTag(tagName || title);
  if (!version) return null;

  const rawAssets = Array.isArray(payload.assets) ? payload.assets : [];
  const apkCandidates: UpdateApkAsset[] = [];
  for (const item of rawAssets) {
    if (!isRecord(item)) continue;
    const name = readString(item.name);
    const downloadUrl = readString(item.browser_download_url);
    if (!name || !downloadUrl || !/\.apk$/i.test(name)) continue;
    const size =
      typeof item.size === 'number' && Number.isFinite(item.size) && item.size > 0
        ? item.size
        : 0;
    apkCandidates.push({ name, downloadUrl, size });
  }

  const preferredApk =
    apkCandidates.find((asset) => /arm64|aarch64/i.test(asset.name)) ??
    apkCandidates[0] ??
    null;

  return {
    version,
    tagName: tagName || `v${version}`,
    title: title || `BO Quran v${version}`,
    notes: readString(payload.body),
    publishedAt: readString(payload.published_at) || null,
    htmlUrl,
    apk: preferredApk,
    downloadUrl: preferredApk?.downloadUrl ?? htmlUrl,
  };
}

/** Fetches the latest GitHub release. Throws on network / API errors. */
export async function fetchLatestUpdate(): Promise<UpdateInfo> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(GITHUB_RELEASES_LATEST_URL, {
      headers: GITHUB_HEADERS,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`GitHub release request failed (${response.status})`);
    }
    const payload: unknown = await response.json();
    const info = parseRelease(payload);
    if (!info) throw new Error('Invalid GitHub release payload');
    cachedLatestUpdate = info;
    notifyUpdateChange();
    return info;
  } finally {
    clearTimeout(timeout);
  }
}

async function readStoredState(): Promise<StoredUpdateState> {
  try {
    const raw = await AsyncStorage.getItem(UPDATE_STATE_KEY);
    if (!raw) return { lastCheckTimestamp: 0, dismissedVersion: null };
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return { lastCheckTimestamp: 0, dismissedVersion: null };
    const lastCheckTimestamp =
      typeof parsed.lastCheckTimestamp === 'number' &&
      Number.isFinite(parsed.lastCheckTimestamp) &&
      parsed.lastCheckTimestamp > 0
        ? parsed.lastCheckTimestamp
        : 0;
    const dismissedVersion =
      typeof parsed.dismissedVersion === 'string' && parsed.dismissedVersion.trim().length > 0
        ? normalizeVersionTag(parsed.dismissedVersion)
        : null;
    return { lastCheckTimestamp, dismissedVersion };
  } catch {
    return { lastCheckTimestamp: 0, dismissedVersion: null };
  }
}

async function writeStoredState(state: StoredUpdateState): Promise<void> {
  try {
    await AsyncStorage.setItem(UPDATE_STATE_KEY, JSON.stringify(state));
  } catch {
    // Update bookkeeping is best-effort and must never surface an error.
  }
}

export async function getStoredUpdateState(): Promise<StoredUpdateState> {
  return readStoredState();
}

export async function markUpdateChecked(timestamp: number = Date.now()): Promise<void> {
  const state = await readStoredState();
  await writeStoredState({ ...state, lastCheckTimestamp: timestamp });
}

export async function dismissUpdateVersion(version: string): Promise<void> {
  const normalized = normalizeVersionTag(version);
  const state = await readStoredState();
  await writeStoredState({
    ...state,
    dismissedVersion: normalized,
  });
  if (cachedLatestUpdate && compareVersions(cachedLatestUpdate.version, normalized) <= 0) {
    cachedLatestUpdate = null;
    notifyUpdateChange();
  }
}

export async function isUpdateDismissed(version: string): Promise<boolean> {
  const state = await readStoredState();
  if (!state.dismissedVersion) return false;
  return compareVersions(version, state.dismissedVersion) <= 0;
}

/** Latest release fetched in this session if it is newer than the app. */
export function getKnownAvailableUpdate(): UpdateInfo | null {
  if (!cachedLatestUpdate) return null;
  return compareVersions(cachedLatestUpdate.version, getCurrentAppVersion()) > 0
    ? cachedLatestUpdate
    : null;
}

/**
 * Manual "Check for updates": always hits the API, records the check time,
 * and returns the latest release (throws on failure so the UI can show an error).
 */
export async function checkForUpdatesNow(): Promise<UpdateInfo> {
  const info = await fetchLatestUpdate();
  await markUpdateChecked();
  return info;
}

/**
 * Silent startup check throttled to once every 24 hours. Never throws; returns
 * the newer release only when one exists and the user has not dismissed it.
 */
export async function checkForUpdateOnStartup(): Promise<UpdateInfo | null> {
  try {
    const state = await readStoredState();
    const now = Date.now();
    if (
      state.lastCheckTimestamp > 0 &&
      now - state.lastCheckTimestamp < UPDATE_CHECK_INTERVAL_MS
    ) {
      return null;
    }
    // Record the attempt before awaiting the network so offline launches are
    // throttled too and never retry noisily on every start.
    await writeStoredState({ ...state, lastCheckTimestamp: now });

    const info = await fetchLatestUpdate();
    if (compareVersions(info.version, getCurrentAppVersion()) <= 0) return null;
    if (state.dismissedVersion && compareVersions(info.version, state.dismissedVersion) <= 0) {
      return null;
    }
    return info;
  } catch {
    return null;
  }
}
