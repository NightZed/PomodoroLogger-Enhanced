import type { UpdateInfoPayload } from '../../main/ipc/type';

/**
 * The release notes of the version the last check saw.
 *
 * Only one is kept: the What's New dialog always shows the version the app
 * asked about most recently (the pending update, or the one already running
 * when the check says "up to date"). Browsing older versions is the release
 * page's job, not this cache's.
 */
export type CachedReleaseNotes = {
    version: string;
    /** `undefined` when `latest.yml` carried no notes for that version. */
    releaseNotes?: string;
};

/** Same mechanism as `pl-update-prompted-version`: no DB, no migration. */
export const CACHE_KEY = 'pl-update-notes';

export function readCachedReleaseNotes(): CachedReleaseNotes | null {
    try {
        const raw = window.localStorage.getItem(CACHE_KEY);
        if (raw === null) {
            return null;
        }

        const parsed = JSON.parse(raw);
        if (typeof parsed?.version !== 'string') {
            return null;
        }

        return {
            version: parsed.version,
            releaseNotes: typeof parsed.releaseNotes === 'string' ? parsed.releaseNotes : undefined,
        };
    } catch {
        // A storage-disabled profile or a half-written value: an empty page is
        // fine, throwing here would take the About pane down with it.
        return null;
    }
}

export function cacheReleaseNotes(info: UpdateInfoPayload): void {
    try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify(toCachedReleaseNotes(info)));
    } catch {
        // Same as above: the dialog falls back to the empty state.
    }
}

/** The cache shape of one update payload, so callers never assemble it by hand. */
export function toCachedReleaseNotes(info: UpdateInfoPayload): CachedReleaseNotes {
    return {
        version: info.version,
        releaseNotes: info.releaseNotes,
    };
}
