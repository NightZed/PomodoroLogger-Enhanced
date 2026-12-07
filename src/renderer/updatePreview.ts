/**
 * Development-only preview for the update chip and the update dialog.
 *
 * The real pipeline needs a packaged build with a release to talk to, so the
 * chip is otherwise impossible to look at while iterating on its layout. This
 * module drives the same `updateStatus` store the IPC events drive, and is
 * loaded only when `NODE_ENV === 'development'` (see app.tsx). Nothing here
 * reaches the installer: the installing state is deliberately not exposed,
 * because `UpdateController` would really quit the app 1.5s later.
 */
import { FEEDBACK_MESSAGES } from './components/feedback';
import {
    beginDownload,
    closeUpdateDialog,
    getUpdateStatus,
    openUpdateDialog,
    reportAvailable,
    reportDownloaded,
    reportDownloadError,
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

const preview = {
    help(): void {
        console.info(
            [
                '更新 chip 预览（仅开发构建）：',
                '  __plUpdatePreview.available()        发现更新，标题栏出现 chip',
                '  __plUpdatePreview.dialog()           打开更新说明；dialog(false) 关闭',
                '  __plUpdatePreview.download()         模拟下载，每秒推进一次',
                '  __plUpdatePreview.progress(42)       跳到指定百分比（可选第二个参数为 B/s）',
                '  __plUpdatePreview.downloaded()       进入“重启更新”态',
                '  __plUpdatePreview.failed()           进入下载失败态',
                '  __plUpdatePreview.notify()           直接发一条完成通知，用来看系统通知外观',
                '  __plUpdatePreview.reset()            回到空闲态',
                '  __plUpdatePreview.status()           查看当前状态',
            ].join('\n')
        );
    },

    /** 等同于真实事件里的 `update-available`，但不弹说明。 */
    available(version = PREVIEW_VERSION): void {
        stop();
        reportAvailable(previewInfo(version));
    },

    /** 打开或关闭更新说明；只在 available 阶段有效。 */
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
        if (!beginDownload()) {
            console.warn('先调用 __plUpdatePreview.available()');
            return;
        }

        let transferred = 0;
        tick = setInterval(() => {
            transferred = Math.min(PREVIEW_SIZE, transferred + PREVIEW_SPEED);
            const percent = (transferred / PREVIEW_SIZE) * 100;
            reportProgress({
                percent,
                bytesPerSecond: PREVIEW_SPEED,
                transferred,
                total: PREVIEW_SIZE,
            });

            if (transferred >= PREVIEW_SIZE) {
                stop();
                finish = setTimeout(() => reportDownloaded(previewInfo()), 450);
            }
        }, 1000);
    },

    /** 跳到指定百分比，便于看进度环和速度文本。 */
    progress(percent: number, bytesPerSecond = PREVIEW_SPEED): void {
        stop();
        if (getUpdateStatus().phase === 'available') {
            beginDownload();
        }

        const current = getUpdateStatus();
        if (current.phase !== 'downloading') {
            console.warn('先调用 __plUpdatePreview.available()');
            return;
        }

        const total = current.info.size ?? PREVIEW_SIZE;
        const clamped = Math.min(100, Math.max(0, percent));
        reportProgress({
            percent: clamped,
            bytesPerSecond,
            transferred: (total * clamped) / 100,
            total,
        });
    },

    downloaded(): void {
        stop();
        if (getUpdateStatus().phase === 'available') {
            beginDownload();
        }
        reportDownloaded(previewInfo());
    },

    failed(message = '预览：模拟下载失败'): void {
        stop();
        if (getUpdateStatus().phase === 'available') {
            beginDownload();
        }
        reportDownloadError(message);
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

    Object.assign(window, { __plUpdatePreview: preview });
    console.info('更新 chip 预览已挂载：__plUpdatePreview.help()');
}
