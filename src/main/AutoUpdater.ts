import { autoUpdater, UpdateInfo } from 'electron-updater';
import { GithubOptions } from 'builder-util-runtime';
import {
    UpdateErrorPayload,
    UpdateEventName,
    UpdateInfoPayload,
    UpdatePhase,
    UpdateProgressPayload,
    UpdateStatePayload,
} from './ipc/type';
import { m } from './i18n';
import { log, logError } from './log';

/**
 * How long a check may stay pending before it is abandoned. The renderer has
 * the same 10s bound (see `Setting.tsx`); the main process needs its own so a
 * retry is not swallowed by the `checking` guard while the old request hangs.
 */
const CHECK_TIMEOUT_MS = 10_000;

/**
 * How far back the reported download speed looks. electron-updater's own
 * `bytesPerSecond` is the average since the download began, so a speed change
 * (or a reconnect) takes the whole download to show up; a short window gives
 * the chip the current rate instead.
 */
const SPEED_WINDOW_MS = 5_000;

/** The progress a download starts with, before the first progress event. */
const ZERO_PROGRESS: UpdateProgressPayload = {
    percent: 0,
    bytesPerSecond: 0,
    transferred: 0,
    total: 0,
};

/**
 * Thin wrapper around electron-updater.
 *
 * electron-updater emits a single `error` event for both the check phase and the
 * download phase, so the failing phase is tracked here and forwarded to the
 * renderer together with the error, which lets the UI show a meaningful message
 * ("check failed" vs "download failed") instead of always blaming the download.
 */
export class AutoUpdater {
    private phase: UpdatePhase = 'check';
    private checking = false;
    private manualCheck = false;
    /**
     * Set when a check was abandoned after `CHECK_TIMEOUT_MS`. The request
     * itself cannot be cancelled (Electron's net API offers no abort here), so
     * its late answer has to be ignored instead of reopening the UI or the
     * app-wide notice for a check the user already saw fail.
     */
    private staleCheck = false;
    private checkTimer?: ReturnType<typeof setTimeout>;
    private checkGeneration = 0;
    /** `{ at, transferred }` samples used for the current download speed. */
    private progressSamples: Array<{ at: number; transferred: number }> = [];
    /**
     * One download at a time. electron-updater already returns its in-flight
     * promise, but the phase and the samples still have to be reset once, and
     * a duplicate click must not restart them.
     */
    private downloading = false;
    /**
     * electron-updater reports install failures through the shared `error`
     * event. `quitAndInstall` reads this after the synchronous attempt so the
     * caller knows whether the app is really quitting.
     */
    private installFailed = false;
    /**
     * The latest state, kept so a renderer that reloads can ask for it instead
     * of waiting for an event that may never come (the download runs in this
     * process, and `update-downloaded` is sent exactly once).
     */
    private state: UpdateStatePayload | null = null;
    private readonly sendStatusToWindow: (type: string, info: any) => void;

    constructor(sendStatusToWindow: (type: string, info: any) => void) {
        this.sendStatusToWindow = sendStatusToWindow;
        this.init();
    }

    init() {
        autoUpdater.autoDownload = false;
        autoUpdater.autoInstallOnAppQuit = true;
        // Route electron-updater diagnostics through console so failures are traceable.
        autoUpdater.logger = console;

        // Windows 同时发布 x64 与 arm64，两者使用独立的更新清单：
        // x64 → latest.yml，arm64 → latest-arm64.yml。electron-updater 在
        // Windows 上不会按 process.arch 选文件（只有 Linux 的 channel 名带
        // -arm64 后缀），所以必须让 arm64 客户端主动请求另一个 channel。
        autoUpdater.channel = process.arch === 'arm64' ? 'latest-arm64' : 'latest';
        // channel setter 会强制把 allowDowngrade 置为 true；恢复默认，
        // 避免远程清单版本落后时把用户降级。
        autoUpdater.allowDowngrade = false;

        autoUpdater.on('checking-for-update', () => {
            if (this.staleCheck) {
                return;
            }
            // The check is the phase that can hang on an unreachable GitHub:
            // without a start line the log cannot tell a slow check from a
            // stuck one, and the two timestamps are what make a CPU spike
            // attributable.
            log('app', 'info', 'updater: check started');
            console.log('Checking for update...');
        });
        autoUpdater.on('update-available', (info) => {
            if (this.staleCheck) {
                return;
            }
            log('app', 'info', `updater: check found ${info.version}`);
            console.log('update available');
            const payload = toUpdateInfoPayload(info);
            // A re-check after the same version finished downloading must not
            // downgrade the snapshot back to "available": a reload would then
            // lose the "restart to update" chip.
            const alreadyDownloaded =
                this.state?.phase === 'downloaded' && this.state.info.version === payload.version;
            if (!alreadyDownloaded) {
                this.state = { phase: 'available', info: payload };
            }
            this.sendStatusToWindow(UpdateEventName.Available, payload);
        });
        autoUpdater.on('update-not-available', (info) => {
            if (this.staleCheck) {
                return;
            }
            log('app', 'info', `updater: check finished, ${info.version} is the latest`);
            console.log('update not available');
            this.state = null;
            this.sendStatusToWindow(
                UpdateEventName.NotAvailable,
                m('native.updater.notAvailable', info.version)
            );
        });

        autoUpdater.on('error', (err) => {
            // NOTE: electron-updater emits `error` once per failure, and the same
            // event is used for both the check phase and the download phase.
            // Sending it twice used to show two identical notifications.
            this.reportError(err);
        });
        autoUpdater.on('download-progress', (progressObj) => {
            let log_message = 'Download speed: ' + progressObj.bytesPerSecond;
            log_message = log_message + ' - Downloaded ' + progressObj.percent + '%';
            log_message =
                log_message + ' (' + progressObj.transferred + '/' + progressObj.total + ')';
            console.log(log_message);
            const progress: UpdateProgressPayload = {
                percent: progressObj.percent,
                bytesPerSecond: this.speedOf(progressObj.transferred, progressObj.bytesPerSecond),
                transferred: progressObj.transferred,
                total: progressObj.total,
            };
            const info = this.state?.info;
            if (info) {
                this.state = { phase: 'downloading', info, progress };
            }
            this.sendStatusToWindow(UpdateEventName.Progress, progress);
        });
        autoUpdater.on('update-downloaded', (info) => {
            console.log(info);
            this.downloading = false;
            this.progressSamples = [];
            const payload = toUpdateInfoPayload(info);
            this.state = { phase: 'downloaded', info: payload };
            this.sendStatusToWindow(UpdateEventName.Downloaded, payload);
        });
    }

    /** The latest state, or `null` when there is nothing to restore. */
    getState(): UpdateStatePayload | null {
        return this.state;
    }

    /**
     * @param manual whether the user triggered the check explicitly (Settings page).
     *               Errors of an automatic background check are only logged, because
     *               a transient network failure is not worth a notification.
     */
    checkUpdate(manual = false) {
        if (this.checking) {
            console.log('Update check already in progress, skip');
            return;
        }

        // `AppUpdater.isUpdaterActive` makes electron-updater resolve without
        // emitting anything in an unpackaged app, so the renderer would wait for
        // its 10s safety timeout without ever being told why. Report the skip
        // instead: `skipped` keeps the app wide error notice quiet, while the
        // page that asked for the check explains it. Background checks never get
        // here (init.ts skips them in development).
        if (manual && !this.isPackaged()) {
            this.sendStatusToWindow(UpdateEventName.Error, {
                phase: 'check',
                // Reported when a manual check is skipped because the app is
                // not packaged: electron-updater refuses to run in that case,
                // and staying silent would leave the user staring at a
                // spinning button.
                message: m('native.updater.notPackaged'),
                skipped: true,
            } as UpdateErrorPayload);
            return;
        }

        const data = {
            provider: 'github',
            owner: 'nightzed',
            repo: 'PomodoroLogger-Enhanced',
        } as GithubOptions;

        this.phase = 'check';
        this.manualCheck = manual;
        this.checking = true;
        this.staleCheck = false;
        const generation = (this.checkGeneration += 1);
        autoUpdater.setFeedURL(data);
        // electron-updater re-throws after emitting `error`, swallow it here to avoid
        // an unhandled rejection in the main process.
        autoUpdater
            .checkForUpdates()
            .catch(() => undefined)
            .then(() => {
                if (generation !== this.checkGeneration) {
                    return;
                }
                clearTimeout(this.checkTimer);
                this.checkTimer = undefined;
                this.checking = false;
            });

        // Electron's net stack has no connect timeout of its own: behind a dead
        // proxy the promise above can stay pending for a minute, and every
        // retry would be swallowed by the `checking` guard in the meantime.
        // Abandon the attempt here so the next click starts a real request;
        // `staleCheck` makes the late answer land nowhere.
        clearTimeout(this.checkTimer);
        this.checkTimer = setTimeout(() => {
            if (generation !== this.checkGeneration) {
                return;
            }
            this.staleCheck = true;
            this.checking = false;
            this.checkTimer = undefined;
            log('app', 'warn', `updater: gave up after ${CHECK_TIMEOUT_MS / 1000}s`);
        }, CHECK_TIMEOUT_MS);
    }

    download() {
        if (this.downloading) {
            console.log('Update download already in progress, skip');
            return;
        }

        this.phase = 'download';
        this.downloading = true;
        this.progressSamples = [];
        const info = this.state?.info;
        if (info) {
            this.state = {
                phase: 'downloading',
                info,
                progress: { ...ZERO_PROGRESS },
            };
        }
        autoUpdater.autoInstallOnAppQuit = true;
        autoUpdater.downloadUpdate().catch(() => undefined);
    }

    /**
     * The current download rate over `SPEED_WINDOW_MS`.
     *
     * `fallback` is electron-updater's average-since-start value, used for the
     * first sample (no window yet) and when the host sends the file again from
     * zero. `bytesPerSecond` in the payload is therefore the current speed, not
     * the cumulative average.
     */
    private speedOf(transferred: number, fallback: number): number {
        const now = Date.now();
        this.progressSamples.push({ at: now, transferred });
        while (
            this.progressSamples.length > 1 &&
            now - this.progressSamples[0].at > SPEED_WINDOW_MS
        ) {
            this.progressSamples.shift();
        }

        const oldest = this.progressSamples[0];
        const newest = this.progressSamples[this.progressSamples.length - 1];
        if (newest.transferred < oldest.transferred) {
            this.progressSamples = [{ at: now, transferred }];
            return fallback;
        }

        const seconds = (newest.at - oldest.at) / 1000;
        return seconds <= 0
            ? fallback
            : Math.max(0, Math.round((newest.transferred - oldest.transferred) / seconds));
    }

    /**
     * Quit the app and run the downloaded installer.
     *
     * The install is non-silent so the NSIS one-click installer shows its native
     * progress banner during installation; electron-updater forces `isForceRunAfter`
     * to true for non-silent installs (`BaseUpdater.quitAndInstall`:
     * `isSilent ? isForceRunAfter : true`), so the updated app starts automatically
     * once the installer finishes. There is no in-app progress for this phase: the
     * app must quit before its files can be replaced, and a silent installer
     * (`quitAndInstall(true, true)`) exposes no progress callback at all.
     */
    quitAndInstall(): boolean {
        this.phase = 'install';
        this.installFailed = false;
        autoUpdater.quitAndInstall(false);
        return !this.installFailed;
    }

    /**
     * Whether the running app is a packaged build.
     *
     * `electron` cannot be loaded outside of the Electron runtime (unit tests),
     * so it is resolved lazily; when it is unavailable the check runs as before.
     */
    private isPackaged(): boolean {
        try {
            return require('electron').app?.isPackaged !== false;
        } catch (e) {
            return true;
        }
    }

    private reportError(err: any) {
        // `console` is gone in a packaged Windows build, so the phase and the
        // reason have to reach app.log: the UI message only names the phase and
        // a background check never surfaces at all.
        logError('app', `updater: ${this.phase} phase failed`, err);

        if (this.phase === 'install') {
            this.installFailed = true;
        }

        if (this.phase === 'download') {
            this.downloading = false;
            this.progressSamples = [];
        }
        console.error('[updater] error in', this.phase, 'phase:', err);

        if (this.staleCheck && this.phase === 'check') {
            // The renderer already showed this attempt as failed when it hit the
            // same 10s bound; surfacing the late answer would only duplicate it.
            return;
        }

        if (this.phase === 'check' && !this.manualCheck) {
            // Background check on startup: never bother the user. This also covers
            // the window between semantic-release creating a release and the build
            // workflow uploading its artifacts (latest.yml / latest-mac.yml), where
            // a perfectly up to date app would otherwise report a failure.
            return;
        }

        const isChannelFileMissing = err?.code === 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND';
        const message = isChannelFileMissing
            ? m('native.updater.artifactsMissing')
            : (err?.message ?? String(err));
        const failedPhase: UpdatePhase = this.phase;
        const info = this.state?.info;
        if (info && failedPhase !== 'check') {
            // A failed check is not a chip state: the release may simply not be
            // published yet, and the available/downloaded state is still valid.
            this.state = {
                phase: 'error',
                info,
                failedPhase,
                message,
            };
        }
        const payload: UpdateErrorPayload = {
            phase: this.phase,
            message,
        };
        this.sendStatusToWindow(UpdateEventName.Error, payload);
    }
}

/**
 * The part of electron-updater's `UpdateInfo` the renderer needs: the version,
 * the release notes, and the installer size. The size lets the available chip
 * show `78.1 MB` before the first progress event; a differential download's
 * progress total may differ from it, so the progress payload keeps its own.
 */
function toUpdateInfoPayload(info: UpdateInfo): UpdateInfoPayload {
    const size = info.files?.[0]?.size;
    return {
        version: info.version,
        releaseName: info.releaseName ?? undefined,
        releaseNotes: formatReleaseNotes(info.releaseNotes),
        ...(size === undefined ? {} : { size }),
    };
}

/**
 * electron-updater returns release notes either as a plain string, as a single
 * `{ version, note }` object or as an array of them (`fullChangelog`).
 */
function formatReleaseNotes(releaseNotes: UpdateInfo['releaseNotes']): string | undefined {
    if (releaseNotes == null) {
        return undefined;
    }

    if (typeof releaseNotes === 'string') {
        return releaseNotes;
    }

    if (Array.isArray(releaseNotes)) {
        const notes = releaseNotes.map((it: any) => it?.note).filter((it: any) => Boolean(it));
        return notes.length > 0 ? notes.join('\n\n') : undefined;
    }

    return (releaseNotes as any).note;
}
