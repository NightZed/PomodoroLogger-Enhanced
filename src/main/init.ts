import {
    nativeImage,
    Tray,
    BrowserWindow,
    protocol,
    Menu,
    app,
    nativeTheme,
    dialog,
    net,
} from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import * as path from 'path';
import * as url from 'url';
import * as db from './db';
import logo from '../res/icon_sm.png';
import {
    BUILTIN_THEMES,
    normalizeThemeId,
    resolveStoredThemeIds,
    themeBaseOf,
} from '../renderer/theme/tokens';
import packageJson from '../../package.json';
import { AutoUpdater } from './AutoUpdater';
import { handle, handleCommand, initialize } from './ipc/ipc';
import { IpcEventName, TrayEventName, UpdateEventName, WindowEventName } from './ipc/type';
import type {
    InitialLanguageSetting,
    InitialThemeSetting,
    TrayIconPayload,
    TrayMenuItem,
} from './ipc/type';
import { encodeInitialTheme } from './ipc/initialTheme';
import { encodeInitialLanguage } from './ipc/initialLanguage';
import { encodeBuildInfo } from './ipc/buildInfo';
import { languageFromLocale, isLanguagePreference } from '../shared/i18n';
import type { LanguagePreference } from '../shared/i18n';
import { m } from './i18n';
import { assertBoolean, assertTrayIconPayload } from './ipc/validate';
import { shouldBlockQuit } from './quitGuard';
import { stopWindowDrag } from './ipc/windowDrag';
import { initActiveWin } from './activeWin';
import { openExternalUrl } from './openExternal';
import { releaseWorkerNow } from './worker/fork';
import { log, logError } from './log';

const { build } = packageJson;

protocol.registerSchemesAsPrivileged([
    {
        scheme: 'wallpaper',
        privileges: {
            standard: true,
            secure: true,
            supportFetchAPI: true,
            corsEnabled: true,
        },
    },
    {
        // Reminder sounds are played from wherever the user keeps them, so this
        // scheme resolves an arbitrary absolute path just like `wallpaper`
        // does. `stream` matters here (and not for images): an <audio> element
        // seeks inside the file with range requests.
        scheme: 'sound',
        privileges: {
            standard: true,
            secure: true,
            supportFetchAPI: true,
            corsEnabled: true,
            stream: true,
        },
    },
]);

export let win: BrowserWindow | undefined;

/**
 * What the taskbar entry should be while the window is open. The mini bar
 * asks for `setSkipTaskbar(true)` through IpcEventName.MinimizeWindow (see
 * `setSkipTaskbar`); `closeToTray` forces it on the way down and hands this
 * record back on the way up, because `BrowserWindow` has no `isSkipTaskbar`
 * getter to ask the window what it currently has.
 */
let skipTaskbarWanted = false;
/**
 * Whether `closeToTray` turned the taskbar entry off itself (i.e. the window
 * was not already skipped by mini mode) and therefore owes the window a
 * `setSkipTaskbar(skipTaskbarWanted)` on the way back up.
 */
let forcedSkipTaskbar = false;

/**
 * The single place the window's taskbar entry is controlled from, so
 * close-to-tray can restore exactly the state the window was closed with
 * (see `forcedSkipTaskbar`).
 */
export function setSkipTaskbar(on: boolean): void {
    skipTaskbarWanted = on;
    win?.setSkipTaskbar(on);
}

/**
 * Windows close-to-tray: minimize instead of hide.
 *
 * Hiding a `transparent: true` window and showing it again makes Windows
 * rebuild the window's compositor surface: the window appears for ~100ms,
 * vanishes and appears again (electron/electron#35044, #22691, #10069 --
 * Windows-only, closed as stale upstream, so there is no fix to wait for).
 * `transparent: false` windows are unaffected, but this app needs the
 * transparency, so the way out is to never hide the window: `minimize()`
 * keeps the surface alive and does not flicker (verified side by side
 * against `hide()` in the experiment that produced this).
 *
 * `setSkipTaskbar(true)` hides the taskbar entry that `hide()` used to drop
 * on its own; mini mode is left alone since it already asked for it.
 * `revealWindow` puts back whatever the window had.
 *
 * Re-measured on Electron 44, and `hide()` is not a memory win either: under
 * the same page state the renderer's private bytes came out 77.5 MB visible,
 * 77.1 MB minimized and 77.0 MB hidden -- noise. `minimize()` already reports
 * `isVisible() === false` and drops the process to Idle priority, so Chromium
 * treats it exactly like `hide()`, and the heap behind those 77 MB is page
 * state that neither call releases. Only unmounting a page gives memory back
 * (see `DestroyOnTimeoutWrapper`). So there is nothing to trade the flicker
 * for: keep `minimize()`.
 */
function closeToTray(): void {
    if (!win) {
        return;
    }

    // The tray state is settled HERE, not from a `minimize` event: a minimize
    // the user asked for is ordinary window behaviour (pages keep their usual
    // grace, the aggregation child keeps its idle timer), while only the close
    // path means "gone to the tray". Both end up as `minimize()` on Windows,
    // so the event cannot tell them apart -- the intention can.
    applyTrayState(true);

    if (!skipTaskbarWanted) {
        win.setSkipTaskbar(true);
        forcedSkipTaskbar = true;
    }

    // Windows minimizes instead of hiding, see the flicker note above.
    if (process.platform === 'win32') {
        win.minimize();
    } else {
        win.hide();
    }
}

/**
 * Bring the window back from the tray: a tray left click, the tray's Open
 * entry, a second instance, the session-reminder notification. `show()` alone
 * does not un-minimize a window that `closeToTray` put away, so restore
 * first, hand back the taskbar entry, then show + focus. On macOS/Linux the
 * window was hidden (not minimized), so the restore is skipped and this is
 * show + focus.
 */
export function revealWindow(): void {
    if (!win) {
        return;
    }

    // The window is coming back from the tray, whatever put it there.
    applyTrayState(false);

    if (win.isMinimized()) {
        win.restore();
    }

    if (forcedSkipTaskbar) {
        win.setSkipTaskbar(skipTaskbarWanted);
        forcedSkipTaskbar = false;
    }

    win.show();
    win.focus();
}

/**
 * Update events can be emitted before the renderer registered its listeners
 * (`win.loadURL` is asynchronous), so they are queued until the page is loaded.
 */
let rendererReady = false;
const pendingUpdateEvents: { type: string; info: any }[] = [];

function flushUpdateEvents() {
    rendererReady = true;
    while (pendingUpdateEvents.length > 0 && win) {
        const { type, info } = pendingUpdateEvents.shift()!;
        win.webContents.send(type, info);
    }
}

/**
 * Tells the renderer whether the window is maximized, so its caption buttons can
 * show maximize or restore (see `WindowEventName.MaximizedChanged`).
 *
 * On Windows a transparent window is not a real maximized window: Electron
 * emulates the state by resizing the window to the display work area (see
 * `NativeWindowViews::Maximize`), which is why the window's `resize` event
 * reports the state as well -- the explicit toggles emit `maximize` and
 * `unmaximize` on top of that. Only changes travel: `resize` fires on every
 * frame of a manual edge resize.
 *
 * `undefined` means "send unconditionally", which is also what a new window (or
 * a reload) needs: the pushed events only report changes.
 */
let lastNotifiedMaximized: boolean | undefined;

function notifyWindowState(): void {
    if (!win) {
        return;
    }

    const maximized = win.isMaximized();
    if (maximized === lastNotifiedMaximized) {
        return;
    }

    lastNotifiedMaximized = maximized;
    win.webContents.send(WindowEventName.MaximizedChanged, maximized);
}

/**
 * Whether the user sent the window to the tray by CLOSING it (see
 * `closeToTray` / `revealWindow`).
 *
 * Deliberately not "the window is not visible": a plain minimize (`Win+Down`,
 * the caption button) leaves the window off screen too, but the user is coming
 * straight back and expects the page they left untouched. Only the close path
 * means "nobody is looking for a while", which is what both the page-unload
 * grace and the aggregation child's release are about.
 *
 * This is the ONLY place the state is settled. The renderer reads it through
 * `WindowEventName.TrayChanged` / `windowState()`. It used to read
 * `document.visibilityState`, which also reports `hidden` for a window merely
 * covered by another one -- a third case that must not unload anything either.
 */
let trayState = false;

/** Read by `windowState()` (see `IpcEventName.WindowState`). */
export function isWindowInTray(): boolean {
    return trayState;
}

function applyTrayState(next: boolean): void {
    if (next === trayState) {
        // `revealWindow` runs on every tray entry click, and the close path can
        // be reached twice (a second close while already away); only changes
        // are worth broadcasting.
        return;
    }

    trayState = next;
    log('app', 'info', `window ${next ? 'entered' : 'left'} the tray`);
    if (next) {
        // The child still holds the year of records it aggregated, and nobody
        // is going to ask for more while the window is away. A request already
        // in flight is left to finish; the child goes when its reply lands.
        releaseWorkerNow();
    }

    win?.webContents.send(WindowEventName.TrayChanged, next);
}

let windowDiagnosticsInstalled = false;

/**
 * How long the window counts as "still being resized" after the last `resize`
 * event. Long enough to bridge the gaps between the WM_SIZE messages of one
 * drag, short enough that the rounded border is back before the user looks at
 * the window again.
 */
const RESIZE_IDLE_MS = 120;

/** The renderer has been told `resizing = true` and not yet `false`. */
let resizeNotified = false;
let resizeIdleTimer: NodeJS.Timeout | undefined;

/**
 * How long `notifyResizing` ignores `resize` events after the app resized the
 * window itself. Comfortably longer than a one-shot `setContentSize` needs to
 * reach the renderer, and short enough that a user drag starting right after a
 * mode switch only loses the first frames of the square-corner optimization.
 */
const RESIZE_SUPPRESS_MS = 300;
let resizeSuppressedUntil = 0;

/**
 * Marks the window resizes that the app itself performs next (display-mode
 * switches, the maximize button) so they stay out of the square-corner
 * optimization. A live drag hides the two-step border change inside the
 * gesture, but a one-shot `setContentSize` makes both steps visible -- the
 * corners square on the switch and pop back RESIZE_IDLE_MS later -- which
 * reads as a jump (v1.4.0 did not have this and does not jump).
 */
export function suppressResizingNotification(): void {
    resizeSuppressedUntil = Date.now() + RESIZE_SUPPRESS_MS;
}

/**
 * Tells the renderer to drop the window's rounded border while the user drags
 * an edge.
 *
 * A rounded 1px frame on the element that clips the whole application costs an
 * extra full-window composite pass per frame: measured with software rendering
 * (hardware acceleration off) at 3.33 megapixels, one presented frame went from
 * 9.2 ms to 6.4 ms and from 55 to 35 quads when the border radius and the border
 * were dropped. A live resize asks for a frame every ~8 ms, so the window cannot
 * keep up at large sizes and visibly trails the cursor; without the extra pass it
 * does.
 *
 * `resize` is the trigger, not `will-resize`: the latter only fires for a resize
 * the user performs, which would leave the flag depending on two event sources
 * staying in sync -- and cannot be exercised by a scripted `MoveWindow`, so the
 * whole path would be unverifiable. The cost of using `resize` is that
 * programmatic resizes (mode switches, the maximize button) would square the
 * corners too; a one-shot resize makes both border steps visible as a jump, so
 * those handlers call `suppressResizingNotification` first and the events inside
 * the suppression window are ignored here.
 */
function notifyResizing(): void {
    if (!win || win.isDestroyed()) {
        return;
    }

    if (Date.now() < resizeSuppressedUntil) {
        return;
    }

    if (!resizeNotified) {
        resizeNotified = true;
        win.webContents.send(WindowEventName.ResizingChanged, true);
    }

    if (resizeIdleTimer) {
        clearTimeout(resizeIdleTimer);
    }

    resizeIdleTimer = setTimeout(() => {
        resizeIdleTimer = undefined;
        resizeNotified = false;
        if (win && !win.isDestroyed()) {
            win.webContents.send(WindowEventName.ResizingChanged, false);
        }
    }, RESIZE_IDLE_MS);
}

/**
 * Failures that happen before any JavaScript can react: a page that never
 * loaded, a preload script that threw, a renderer that stopped answering or
 * died (OOM, GPU/sandbox crash, native fault). The renderer cannot report any
 * of these itself -- if the renderer is gone, nothing in it runs -- so the main
 * process is the only witness. They all go to `crash.log`.
 */
function installWindowDiagnostics(window: BrowserWindow): void {
    const contents = window.webContents;

    contents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
        if (!isMainFrame) {
            return;
        }
        logError('crash', `renderer: did-fail-load ${code} ${description} ${url}`, description);
    });

    contents.on('preload-error', (_event, preloadPath, error) => {
        logError('crash', `renderer: preload failed (${preloadPath})`, error);
    });

    // A page that stops answering is recoverable, but it explains a frozen
    // window in a later bug report.
    contents.on('unresponsive', () => {
        log('crash', 'warn', 'renderer: unresponsive');
    });

    if (windowDiagnosticsInstalled) {
        return;
    }
    windowDiagnosticsInstalled = true;

    // App-level, so the record survives the window being destroyed.
    app.on('render-process-gone', (_event, _contents, details) => {
        log(
            'crash',
            'error',
            `renderer process gone: reason=${details.reason} exitCode=${details.exitCode}`
        );
    });

    app.on('child-process-gone', (_event, details) => {
        log('app', 'warn', `child process gone: type=${details.type} reason=${details.reason}`);
    });
}

// In development, isolate userData to prevent locking conflicts with installed / production app
if (process.env.NODE_ENV !== 'production') {
    const devUserData = path.join(app.getPath('appData'), `${build.productName}-Dev`);
    app.setPath('userData', devUserData);
}

export const gotTheLock = process.env.NODE_ENV !== 'production' || app.requestSingleInstanceLock();

if (!gotTheLock) {
    app.quit();
} else {
    app.on('second-instance', (_event, _commandLine, _workingDirectory) => {
        // Someone tried to run a second instance, we should show and focus
        // our window (un-minimize it first if it is away in the tray).
        revealWindow();
    });
}

const mGlobal: typeof global & {
    tray?: Tray;
    learner?: any;
} = global;
if (process.platform === 'win32') {
    // Windows groups taskbar buttons by AppUserModelID and resolves a button's
    // icon and "Properties" target through the Start-menu shortcut that owns
    // that ID. It must therefore match electron-builder's `appId`, which NSIS
    // writes onto the installed shortcut. The value used here used to be
    // `com.electron.time-logger`, inherited from the upstream project: the
    // installed app then claimed an ID owned by an `Electron.lnk` that a dev
    // run had registered, so the taskbar showed electron.exe's icon and path.
    // The dev suffix keeps development runs from ever merging with the
    // installed app again.
    app.setAppUserModelId(app.isPackaged ? build.appId : `${build.appId}.dev`);
}

/**
 * Settings are synchronously readable before the window exists. On the first
 * start after the upgrade this falls back to the old NeDB file; once the
 * migration has run it reads the SQLite settings table. Keeping this sync is
 * what lets the window pick the right background color (and the right
 * `prefers-color-scheme`) before anything is painted.
 *
 * The theme and the language share one read: `readSettingsSync` opens and
 * closes a read-only connection when the long-lived one does not exist yet.
 */
function readInitialSettings(): {
    theme: InitialThemeSetting;
    language: InitialLanguageSetting;
} {
    const settings = db.readSettingsSync();

    const storedLanguage = settings.language;
    const preference: LanguagePreference = isLanguagePreference(storedLanguage)
        ? storedLanguage
        : 'system';

    const paletteIds = resolveStoredThemeIds({
        themeId: settings.themeId,
        lightThemeId: settings.lightThemeId,
        darkThemeId: settings.darkThemeId,
    });

    return {
        theme: {
            themeId: normalizeThemeId(settings.themeId),
            lightThemeId: paletteIds.lightThemeId,
            darkThemeId: paletteIds.darkThemeId,
            // Following the OS is the factory default, so only an explicit
            // `false` in the settings table turns it off. A first start (no
            // row yet) and every install that never touched the theme follow
            // the system.
            followSystemTheme: settings.followSystemTheme !== false,
        },
        language: {
            language: preference,
            systemLanguage: languageFromLocale(readSystemLocale()),
        },
    };
}

/** `app.getLocale()` throws before `ready`; fall back to English. */
function readSystemLocale(): string {
    try {
        return app.getLocale();
    } catch {
        return 'en';
    }
}

const createWindow = async () => {
    const initialSettings = readInitialSettings();
    const initialTheme = initialSettings.theme;
    nativeTheme.themeSource = initialTheme.followSystemTheme
        ? 'system'
        : themeBaseOf(initialTheme.themeId);
    // The splash is painted by the HTML before the renderer bundle runs; hand
    // over the active palette's page background so it matches the theme
    // (including the pastel and warm presets) instead of the fixed light/dark
    // fallback colors. With follow-system on, `shouldUseDarkColors` already
    // reflects the OS preference after the `themeSource` assignment above.
    const initialPaletteId = initialTheme.followSystemTheme
        ? nativeTheme.shouldUseDarkColors
            ? initialTheme.darkThemeId
            : initialTheme.lightThemeId
        : initialTheme.themeId;
    const splashBackground =
        BUILTIN_THEMES.find((theme) => theme.id === normalizeThemeId(initialPaletteId))?.tokens
            .bg ?? BUILTIN_THEMES[0].tokens.bg;

    win = new BrowserWindow({
        width: 1440,
        height: 960,
        // Content-size minimums: the mini bar occupies exactly 200x90 of
        // content (see ipc.ts setContentSize), so the window must never be
        // resizable below that or the bar would be clipped.
        minWidth: 200,
        minHeight: 90,
        // Frameless: the title bar is drawn by the renderer (WindowControls on
        // the right of the tabs row; mini mode has none). thickFrame keeps its
        // default (true), so Windows still has invisible resize borders.
        frame: false,
        transparent: true,
        useContentSize: true,
        backgroundColor: '#00000000',
        icon: nativeImage.createFromPath(path.join(__dirname, logo)),
        title: m('app.title'),
        webPreferences: {
            // Renderer code only reaches the main process through the narrow
            // preload bridge (see src/main/preload.ts). Workers are pure web
            // workers now; no Node globals are available to either side.
            nodeIntegration: false,
            nodeIntegrationInWorker: false,
            contextIsolation: true,
            sandbox: true,
            preload: path.join(__dirname, 'preload.js'),
            // Read by the preload script and exposed as `window.api.initialTheme`
            // and `window.api.initialLanguage`, so the renderer's first paint
            // agrees with what the main process already set up instead of
            // flipping the theme / language and back.
            // `isPackaged` rides along for the same reason: the settings page
            // must know on its first render which options this build offers.
            additionalArguments: [
                encodeInitialTheme({ ...initialTheme, splashBackground }),
                encodeInitialLanguage(initialSettings.language),
                encodeBuildInfo(app.isPackaged),
            ],
        },
    });

    win.removeMenu();
    if (process.env.NODE_ENV === 'production') {
        win.removeMenu();
    }

    if (process.env.NODE_ENV === 'development') {
        win.loadURL(`http://localhost:2003`);
        win.webContents.openDevTools({ mode: 'detach' });
    } else {
        win.loadURL(
            url.format({
                pathname: path.join(__dirname, 'index.html'),
                protocol: 'file:',
                slashes: true,
            })
        );
    }

    rendererReady = false;
    // Re-sent unconditionally once the page is loaded: the pushed events only
    // report changes, and the renderer registers its listener before this fires
    // (the bundle runs before `onload`).
    win.webContents.once('did-finish-load', () => {
        lastNotifiedMaximized = undefined;
        flushUpdateEvents();
        notifyWindowState();
    });

    const handleRedirect = (e: any, url: string) => {
        if (url !== win?.webContents.getURL()) {
            e.preventDefault();
            openExternalUrl(url);
        }
    };

    installWindowDiagnostics(win);
    win.webContents.on('will-navigate', handleRedirect);
    // `new-window` was removed in Electron 22. Popups are denied and their
    // target URL is handed over to the default browser instead.
    win.webContents.setWindowOpenHandler((details) => {
        if (details.url !== win?.webContents.getURL()) {
            openExternalUrl(details.url);
        }

        return { action: 'deny' };
    });

    // Caption button state; see notifyWindowState. The `resize` event is the one
    // that reports the emulated maximize state of a transparent window, the
    // other three the explicit toggles.
    win.on('maximize', notifyWindowState);
    win.on('unmaximize', notifyWindowState);
    win.on('restore', notifyWindowState);
    win.on('resize', notifyWindowState);
    // Same event as the caption-state notification above, different consumer:
    // the renderer squares off its corners while the window is being resized.
    win.on('resize', notifyResizing);

    // A drag that outlives the window's focus (alt+tab in the middle of the
    // gesture) must not keep the window glued to the cursor. The renderer
    // reports the end of its gesture; these cover the case where it cannot.
    win.on('blur', stopWindowDrag);
    win.on('hide', stopWindowDrag);

    // The tray state is NOT driven from window events: `minimize`/`hide` also
    // fire for a plain minimize the user asked for, which must behave like any
    // other window resize as far as the pages are concerned. It is settled by
    // `closeToTray` / `revealWindow` instead, see `applyTrayState`.

    // `Alt+F4` is handled by the system before the page sees a keydown, so the
    // renderer cannot prepare its content the way the close button does.
    // Catching it here turns it into the same renderer-driven close: the page
    // drops the stats panel, paints, then asks for the close (see
    // `windowHideIntent.ts`). If the input never arrives -- some platform took
    // it first -- the plain `close` handler below still works, only without
    // that extra paint.
    win.webContents.on('before-input-event', (event, input) => {
        if (input.type === 'keyDown' && input.alt && input.key === 'F4') {
            event.preventDefault();
            win?.webContents.send(WindowEventName.CloseRequested);
        }
    });

    // No `Event` annotation: since Electron 39 the handler receives Electron's
    // own structural `Event` type, which is not the DOM `Event` from `lib.dom`.
    // Closing sends the window to the tray instead of destroying it: minimize
    // on Windows (not hide -- see why above), plain hide on the other platforms.
    win.on('close', (event) => {
        if (quitting) {
            // `app.quit()` is already under way. Sending the window to the
            // tray here would cancel it -- `close` cancels a quit just like it
            // cancels a user close.
            return;
        }

        if (win) {
            event.preventDefault();
            closeToTray();
        }
    });

    handleCommand(IpcEventName.Quit, () => {
        if (process.env.NODE_ENV === 'development') {
            console.log('receive quit-app');
            return;
        }

        // Through `app.quit()` so `before-quit` can refuse while a finished
        // session is still waiting for its confirmation; `app.exit()` skips
        // that hook entirely. The window reference stays: the refusal has to
        // be able to bring the ending mask back.
        app.quit();
    });
    /**
     * The renderer is the only side that knows whether a finished pomodoro is
     * still staged in memory; the quit guard reads it in `before-quit`.
     */
    handleCommand(
        IpcEventName.SetUnconfirmedSession,
        (has: boolean) => {
            unconfirmedSession = has;
        },
        [(value) => assertBoolean(value, 'unconfirmed session')]
    );

    handleCommand(IpcEventName.Restart, restart);

    // 方案一 + 附带清理: the renderer draws the icon at the physical size it
    // will be SHOWN at (16 logical px x display scale, see `trayCanvasSize`),
    // so the image is declared with that `scaleFactor` and the shell never
    // re-scales it -- no blur. Memory direct `setImage(dataURL-backed
    // nativeImage)` instead of the old write-tray@2x.png-then-read-path round
    // trip, which added file IO latency to every icon update.
    handleCommand(
        IpcEventName.SetTray,
        (payload: TrayIconPayload) => {
            const scaleFactor = payload.scaleFactor > 0 ? payload.scaleFactor : 1;
            const image = nativeImage.createFromBuffer(
                nativeImage.createFromDataURL(payload.src).toPNG(),
                { scaleFactor }
            );
            mGlobal.tray?.setImage(image);
        },
        [(value) => assertTrayIconPayload(value)]
    );

    if (process.platform === 'darwin') {
        let forceQuit = false;
        app.on('before-quit', () => {
            forceQuit = true;
        });

        win.on('close', (event) => {
            if (!forceQuit) {
                event.preventDefault();
                return;
            }

            win = undefined;
            app.exit();
        });
    }

    setTimeout(initActiveWin, 2000);
};
app.on('ready', async () => {
    if (!gotTheLock) {
        return;
    }
    protocol.registerFileProtocol('wallpaper', (request, callback) => {
        try {
            const wallpaperPath = new URL(request.url).searchParams.get('path');
            if (!wallpaperPath) {
                callback({ error: -6 });
                return;
            }
            callback({ path: wallpaperPath });
        } catch (error) {
            logError('app', 'wallpaper protocol: cannot resolve the path', error);
            callback({ error: -2 });
        }
    });
    /**
     * Serves the audio file a reminder setting points at. `net.fetch` instead
     * of `registerFileProtocol` because it answers range requests, which the
     * media stack uses to seek.
     *
     * The path is not restricted to a directory: the user picks the file
     * anywhere, and nothing but the chosen setting ever produces this URL.
     */
    protocol.handle('sound', (request) => {
        try {
            const soundPath = new URL(request.url).searchParams.get('path');
            if (!soundPath) {
                return new Response(null, { status: 400 });
            }
            return net.fetch(url.pathToFileURL(soundPath).toString());
        } catch (error) {
            logError('app', 'sound protocol: cannot resolve the path', error);
            return new Response(null, { status: 400 });
        }
    });

    const img = nativeImage.createFromPath(path.join(__dirname, logo));
    img.resize({ width: 16, height: 16 });
    mGlobal.tray = new Tray(img);
    const menuItems = [
        {
            label: m('native.tray.quit'),
            type: 'normal',
            click: () => {
                app.quit();
            },
        },
    ];

    // @ts-ignore
    const contextMenu = Menu.buildFromTemplate(menuItems);
    mGlobal.tray.setToolTip(m('app.title'));
    if (process.platform === 'darwin') {
        mGlobal.tray.on('click', async () => {
            if (!win) {
                await createWindow();
            } else {
                revealWindow();
            }
        });
    } else {
        mGlobal.tray.setContextMenu(contextMenu);
        if (process.platform === 'win32') {
            // Windows: a single left click opens the window; the right button
            // keeps opening the menu (`setContextMenu`). Electron emits
            // `click` from WM_LBUTTONDOWN on this platform (see
            // NotifyIconHost::WndProc), so the window appears on press. A
            // double-click needs no handler of its own: the first press
            // already opens the window and the second press is a harmless
            // repeat (`revealWindow` is idempotent).
            mGlobal.tray.on('click', async () => {
                if (!win) {
                    await createWindow();
                } else {
                    revealWindow();
                }
            });
        }
    }

    try {
        await db.loadDBs(['settingDB']);
    } catch (error) {
        dialog.showErrorBox(
            m('native.dialog.migrationTitle'),
            m('native.dialog.migrationBody', String(error))
        );
        app.exit(1);
        return;
    }

    await createWindow();

    void (async () => {
        try {
            const settings = await db.DBs.settingDB.findOne({ name: 'setting' });
            if (settings != null && 'autoUpdate' in settings && !settings.autoUpdate) {
                return;
            }

            // An unpackaged app cannot install an update and electron-updater
            // would still hit the network, so only check when running a
            // packaged build.
            if (!app.isPackaged) {
                console.log('[updater] skip update check: application is not packaged');
                return;
            }

            autoUpdaterCheck.checkUpdate();
        } catch (error) {
            console.error(error);
        }
    })();
});

export function restart(): void {
    if (process.env.NODE_ENV === 'development') {
        console.log('receive restart-app');
        return;
    }

    win = undefined;
    app.relaunch();
    app.exit();
}

function update() {
    const sendStatusToWindow = (type: string, info: any) => {
        if (type === UpdateEventName.Progress) {
            const { percent } = info;
            if (win && typeof percent === 'number') {
                win.setProgressBar(percent / 100);
            }
        }

        if (type === UpdateEventName.Downloaded || type === UpdateEventName.Error) {
            if (win) {
                win.setProgressBar(-1);
            }
        }

        if (!win) {
            return;
        }

        // The renderer registers its listeners on mount, queue until it is ready.
        if (!rendererReady) {
            pendingUpdateEvents.push({ type, info });
            return;
        }

        win.webContents.send(type, info);
    };

    const autoUpdater = new AutoUpdater(sendStatusToWindow);

    // Asked by the renderer on mount. Events only report changes and are not
    // replayed after a reload, so a finished download would never reach the new
    // page without this snapshot.
    handle(IpcEventName.UpdateState, () => autoUpdater.getState());

    handleCommand(IpcEventName.DownloadUpdate, () => {
        autoUpdater.download();
    });

    handleCommand(IpcEventName.CheckUpdate, () => {
        autoUpdater.checkUpdate(true);
    });

    handleCommand(IpcEventName.InstallUpdate, () => {
        if (process.env.NODE_ENV === 'development') {
            console.log('receive install-update');
            return;
        }

        // The installer is started synchronously. Keep `win` alive for that
        // call: a synchronous failure emits its error event, and
        // `sendStatusToWindow` drops events without a window. Only a successful
        // hand-off may clear it -- the win32 `close` handler would otherwise
        // hide the window and cancel the `app.quit()` scheduled right after.
        if (autoUpdater.quitAndInstall()) {
            win = undefined;
        }
    });

    return autoUpdater;
}

// updater instance is created once so manual check works even when auto update is off
const autoUpdaterCheck = update();

/**
 * The entries the renderer last sent, kept so a language switch can rebuild the
 * whole menu (including the `Open` / `Quit` entries owned by this process)
 * even when the renderer sends nothing new.
 */
let lastTrayItems: TrayMenuItem[] = [];

/** Replaces the tray's hover text; see `Timer.syncTrayTooltip`. */
export function setTrayTooltip(tooltip: string): void {
    mGlobal.tray?.setToolTip(tooltip);
}

/** Rebuilds the tray with the last renderer entries and the new `m()` copy. */
export function rebuildTrayMenu(): void {
    if (lastTrayItems.length > 0) {
        setMenuItems(lastTrayItems);
    }
}

/**
 * (Re)builds the tray context menu from the entries the renderer asks for (see
 * `Timer.addMenuItems`). The separator and the Open/Quit entries belong to the
 * window and are appended here, so a state dependent menu can neither grey them
 * out nor reorder them. `enabled: false` renders an entry greyed out; it is how
 * the renderer says "this action cannot run right now".
 */
export function setMenuItems(items: TrayMenuItem[]) {
    if (!mGlobal.tray) {
        return;
    }

    lastTrayItems = items;

    const menuItems: MenuItemConstructorOptions[] = items
        .filter(
            (item) =>
                item != null && typeof item.label === 'string' && typeof item.enabled === 'boolean'
        )
        // The renderer builds five entries; the cap only bounds a malformed
        // payload, it never truncates a real menu.
        .slice(0, 10)
        .map(({ key, label, enabled }) => ({
            label,
            type: 'normal',
            enabled,
            click: () => {
                if (!win || win.isDestroyed()) {
                    return;
                }

                win.webContents.send(TrayEventName.Action, key);
            },
        }));
    menuItems.push(
        {
            type: 'separator',
        },
        {
            label: m('native.tray.open'),
            type: 'normal',
            click: () => {
                revealWindow();
            },
        },
        {
            label: m('native.tray.quit'),
            type: 'normal',
            click: () => {
                // Same path as Ctrl+Q: `before-quit` refuses while a finished
                // session is unconfirmed, and that refusal needs the window.
                app.quit();
            },
        }
    );
    const contextMenu = Menu.buildFromTemplate(menuItems);
    mGlobal.tray.setContextMenu(contextMenu);
}
app.on('window-all-closed', () => {
    win = undefined;
    app.exit();
});

/**
 * Set by the renderer while a finished pomodoro waits for its confirmation.
 *
 * The staged record is only written on confirmation (see `Timer`'s
 * `onSessionConfirmed`), so quitting before that loses the session the user
 * just earned. The tray icon announces the wait; this refuses the quit and
 * brings the ending mask back instead.
 */
let unconfirmedSession = false;

/**
 * A quit is going through, so the `close` handler must not send the window to
 * the tray. `close` cancels a quit exactly like it cancels a user click on the
 * caption button, which is why the tray Quit / Ctrl+Q used `app.exit()` before:
 * it skipped this hook and everything else.
 */
let quitting = false;

app.on('before-quit', (event) => {
    const windowAlive = Boolean(win && !win.isDestroyed());
    if (shouldBlockQuit(unconfirmedSession, windowAlive)) {
        event.preventDefault();
        revealWindow();
        win?.webContents.send(WindowEventName.QuitBlocked);
        return;
    }

    quitting = true;
});
app.on('activate', () => {
    if (!win) {
        app.setName(build.productName);
        createWindow();
    } else {
        revealWindow();
    }
});
initialize();
