/**
 * The databases the renderer may reach through `window.api.dbRequest`.
 *
 * Shared by the main-process repository layer, the preload whitelist and the
 * renderer's IPC proxies so the list has a single source of truth.
 */

export type DbName = 'sessionDB' | 'settingDB' | 'kanbanDB' | 'cardsDB' | 'listsDB' | 'moveDB';

export const dbNames: DbName[] = [
    'sessionDB',
    'settingDB',
    'kanbanDB',
    'cardsDB',
    'listsDB',
    'moveDB',
];
