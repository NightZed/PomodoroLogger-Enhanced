/**
 * The databases the renderer may reach through `window.api.dbRequest`.
 *
 * Single source of truth for the main-process repository layer, the main IPC
 * whitelist (`src/main/db/ipc.ts`) and the renderer's IPC proxies. The preload
 * script only consumes the `DbName` type, not the runtime list.
 */

export const dbNames = [
    'sessionDB',
    'settingDB',
    'kanbanDB',
    'cardsDB',
    'listsDB',
    'moveDB',
] as const;

export type DbName = (typeof dbNames)[number];
