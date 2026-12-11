/**
 * Development-only preview for the update chip and the update dialog.
 *
 * The real pipeline needs a packaged build with a release to talk to, so the
 * chip is otherwise impossible to look at while iterating on its layout. This
 * module drives the same `updateStatus` store the IPC events drive, and is
 * loaded only when `NODE_ENV === 'development'` (see app.tsx).
 *
 * It also takes over the download and install commands (`updateCommands`): an
 * unpackaged build has no feed, so a click on the previewed Download button
 * would fail in the main process and replace the previewed state with a real
 * error. The installing state is still not exposed as a preview step — the
 * install confirmation can be reached from the downloaded chip, but confirming
 * it leaves the store in `installing` (the command never reaches the main
 * process), so `reset()` is the way back.
 */
import { FEEDBACK_MESSAGES } from './components/feedback';
import { setUpdateCommandInterceptor } from './components/updateCommands';
import { cacheReleaseNotes } from './components/updateNotesCache';
import {
    beginDownload,
    canBeginDownload,
    closeUpdateDialog,
    getUpdateStatus,
    openUpdateDialog,
    reportAvailable,
    reportDownloaded,
    reportDownloadError,
    reportInstallError,
    reportProgress,
    resetUpdateStatus,
} from './components/updateStatus';
import type { UpdateStatus } from './components/updateStatus';
import type { UpdateInfoPayload } from '../main/ipc/type';

const PREVIEW_VERSION = '9.9.9';
const PREVIEW_SIZE = 78_100_000;
const PREVIEW_SPEED = 4_200_000;

let tick: ReturnType<typeof setInterval> | undefined;
let finish: ReturnType<typeof setTimeout> | undefined;

function stop(): void {
    if (tick !== undefined) {
        clearInterval(tick);
        tick = undefined;
    }
    if (finish !== undefined) {
        clearTimeout(finish);
        finish = undefined;
    }
}

function previewInfo(version = PREVIEW_VERSION): UpdateInfoPayload {
    return {
        version,
        releaseName: `v${version}`,
        releaseNotes: '预览用的更新说明。',
        size: PREVIEW_SIZE,
    };
}

/** The download the real `downloadUpdate` would run, one tick per second. */
function simulateDownload(info: UpdateInfoPayload): void {
    stop();
    const total = info.size ?? PREVIEW_SIZE;
    let transferred = 0;
    tick = setInterval(() => {
        transferred = Math.min(total, transferred + PREVIEW_SPEED);
        reportProgress({
            percent: (transferred / total) * 100,
            bytesPerSecond: PREVIEW_SPEED,
            transferred,
            total,
        });

        if (transferred >= total) {
            stop();
            finish = setTimeout(() => reportDownloaded(info), 450);
        }
    }, 1000);
}

export const preview = {
    help(): void {
        console.info(
            [
                '更新 chip 预览（仅开发构建）：',
                '  __plUpdatePreview.available()        发现更新，标题栏出现 chip（同时写入更新说明缓存）',
                '  __plUpdatePreview.dialog()           打开更新说明；dialog(false) 关闭',
                '  __plUpdatePreview.download()         模拟下载，每秒推进一次',
                '  __plUpdatePreview.progress(42)       跳到指定百分比（第二参数为 B/s，第三个为本次下载总量）',
                '  __plUpdatePreview.downloaded()       进入“重启更新”态',
                '  __plUpdatePreview.failed()           进入下载失败态',
                '  __plUpdatePreview.installFailed()    进入安装失败态（重试会走安装确认）',
                '  __plUpdatePreview.notify()           直接发一条完成通知，用来看系统通知外观',
                '  __plUpdatePreview.reset()            回到空闲态',
                '  __plUpdatePreview.status()           查看当前状态',
                '下载与安装命令由预览接管，按钮不会打到主进程；安装确认后开发环境不会重启，用 reset() 回来。',
            ].join('\n')
        );
    },

    /** 等同于真实事件里的 `update-available`，但不弹说明。 */
    available(version = PREVIEW_VERSION): void {
        stop();
        const info = previewInfo(version);
        // The real handler caches before anything else, so What's New can show
        // this version's notes even while a download of it is running.
        cacheReleaseNotes(info);
        if (!reportAvailable(info)) {
            console.warn('当前阶段不能进入 available，先调用 __plUpdatePreview.reset()');
        }
    },

    /** 打开或关闭更新说明；打开只在 available 阶段有效，关闭在任何非空闲阶段都有效。 */
    dialog(open = true): void {
        if (open) {
            openUpdateDialog();
        } else {
            closeUpdateDialog();
        }
    },

    /** 从 available 进入下载，每秒推进到 100% 后自动完成。 */
    download(): void {
        stop();
        const status = getUpdateStatus();
        if (!canBeginDownload(status)) {
            console.warn('先调用 __plUpdatePreview.available()');
            return;
        }

        const info = status.info;
        beginDownload();
        simulateDownload(info);
    },

    /**
     * 跳到指定百分比，便于看进度环和速度文本。
     * 第三个参数是本次下载的总量：差分下载时传小于 `info.size` 的值。
     */
    progress(percent: number, bytesPerSecond = PREVIEW_SPEED, total?: number): void {
        stop();
        if (canBeginDownload(getUpdateStatus())) {
            beginDownload();
        }

        const current = getUpdateStatus();
        if (current.phase !== 'downloading') {
            console.warn('先调用 __plUpdatePreview.available()');
            return;
        }

        const size = total ?? current.info.size ?? PREVIEW_SIZE;
        const clamped = Math.min(100, Math.max(0, percent));
        reportProgress({
            percent: clamped,
            bytesPerSecond,
            transferred: (size * clamped) / 100,
            total: size,
        });
    },

    downloaded(): void {
        stop();
        const status = getUpdateStatus();
        if (status.phase !== 'available' && status.phase !== 'downloading') {
            console.warn('先调用 __plUpdatePreview.available()');
            return;
        }

        reportDownloaded(status.info);
    },

    failed(message = '预览：模拟下载失败'): void {
        stop();
        if (getUpdateStatus().phase === 'available') {
            beginDownload();
        }

        if (!reportDownloadError(message)) {
            console.warn('先调用 __plUpdatePreview.available()');
        }
    },

    /** 安装失败只发生在已下载之后；从 available 进来时会先补上这一步。 */
    installFailed(message = '预览：模拟安装失败'): void {
        stop();
        const status = getUpdateStatus();
        if (status.phase === 'available' || status.phase === 'downloading') {
            reportDownloaded(status.info);
        }

        if (!reportInstallError(message)) {
            console.warn('先调用 __plUpdatePreview.available()（卡在其他阶段时先 reset()）');
        }
    },

    /** 只看系统通知的外观；真实的触发条件由 UpdateController 的测试覆盖。 */
    notify(): void {
        window.api.notify(
            FEEDBACK_MESSAGES.update.downloaded,
            FEEDBACK_MESSAGES.update.downloadedDescription
        );
    },

    reset(): void {
        stop();
        resetUpdateStatus();
    },

    status(): UpdateStatus {
        return getUpdateStatus();
    },
};

export type UpdatePreview = typeof preview;

export function installUpdatePreview(): void {
    if (process.env.NODE_ENV !== 'development') {
        return;
    }

    setUpdateCommandInterceptor({
        download(): boolean {
            const status = getUpdateStatus();
            // Both callers run right after a successful `beginDownload()`; any
            // other phase is a real request the preview must not swallow.
            if (status.phase !== 'downloading') {
                return false;
            }

            simulateDownload(status.info);
            return true;
        },
        install(): boolean {
            // `init.ts` refuses to install in development anyway; skipping the
            // command just keeps the log quiet. `installing` has no chip, so
            // `reset()` is the way back.
            console.info('开发预览：不执行安装。__plUpdatePreview.reset() 回到空闲态');
            return true;
        },
    });

    Object.assign(window, { __plUpdatePreview: preview });
    console.info('更新 chip 预览已挂载：__plUpdatePreview.help()');
}
