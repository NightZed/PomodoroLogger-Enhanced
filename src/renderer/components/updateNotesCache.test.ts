import { CACHE_KEY, cacheReleaseNotes, readCachedReleaseNotes } from './updateNotesCache';

beforeEach(() => {
    window.localStorage.clear();
});

describe('release notes cache', () => {
    it('reads back what it cached', () => {
        cacheReleaseNotes({ version: '1.2.3', releaseNotes: '## Fixed\n- a bug' });

        expect(readCachedReleaseNotes()).toEqual({
            version: '1.2.3',
            releaseNotes: '## Fixed\n- a bug',
        });
    });

    it('keeps only the newest version', () => {
        cacheReleaseNotes({ version: '1.2.3', releaseNotes: 'old' });
        cacheReleaseNotes({ version: '1.3.0', releaseNotes: 'new' });

        expect(readCachedReleaseNotes()).toEqual({ version: '1.3.0', releaseNotes: 'new' });
    });

    it('caches a version that has no release notes', () => {
        cacheReleaseNotes({ version: '1.2.3' });

        expect(readCachedReleaseNotes()).toEqual({ version: '1.2.3' });
    });

    it('ignores a damaged value instead of throwing', () => {
        window.localStorage.setItem(CACHE_KEY, '{not json');

        expect(readCachedReleaseNotes()).toBeNull();
    });

    it('ignores a value that is not shaped like the cache', () => {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify({ releaseNotes: 'no version' }));

        expect(readCachedReleaseNotes()).toBeNull();
    });

    // A storage-disabled profile (private mode) throws from both calls; the
    // dialog must fall back to its empty state instead of taking the About
    // pane down with it.
    it('returns null when storage is unavailable', () => {
        const original = window.localStorage;
        Object.defineProperty(window, 'localStorage', {
            configurable: true,
            value: {
                getItem: () => {
                    throw new Error('storage is disabled');
                },
                setItem: () => {
                    throw new Error('storage is disabled');
                },
            },
        });
        try {
            expect(() => cacheReleaseNotes({ version: '1.2.3' })).not.toThrow();
            expect(readCachedReleaseNotes()).toBeNull();
        } finally {
            Object.defineProperty(window, 'localStorage', {
                configurable: true,
                value: original,
            });
        }
    });
});
