import * as React from 'react';
import styled from 'styled-components';
import { Hint } from '../../components/common/Hint/Hint';
import { AntdIcon as Icon } from './antdIcon';
import { FEEDBACK_MESSAGES } from './feedback';
import { useI18n } from '../i18n';
import { startDownload } from './updateFlow';
import { openInstallConfirm, openUpdateDialog, useUpdateStatus } from './updateStatus';

export interface UpdateChipProps {
    compact: boolean;
}

const formatBytes = (bytes: number | undefined): string | undefined => {
    if (bytes === undefined || !Number.isFinite(bytes)) {
        return undefined;
    }

    if (bytes >= 1_000_000) {
        return `${(bytes / 1_000_000).toFixed(1)} MB`;
    }

    return `${Math.max(0, Math.round(bytes / 1_000))} KB`;
};

const formatSpeed = (bytesPerSecond: number): string => {
    if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) {
        return '—';
    }

    if (bytesPerSecond >= 1_000_000) {
        return `${(bytesPerSecond / 1_000_000).toFixed(1)} MB/s`;
    }

    return `${Math.max(1, Math.round(bytesPerSecond / 1_000))} KB/s`;
};

const RING_RADIUS = 6;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const ProgressRing: React.FC<{ percent: number }> = ({ percent }) => (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <circle
            cx="8"
            cy="8"
            r={RING_RADIUS}
            fill="none"
            stroke="var(--pl-border)"
            strokeWidth="2"
        />
        <circle
            cx="8"
            cy="8"
            r={RING_RADIUS}
            fill="none"
            stroke="var(--pl-primary)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={RING_CIRCUMFERENCE * (1 - Math.min(100, percent) / 100)}
            transform="rotate(-90 8 8)"
        />
    </svg>
);

const Chip = styled.button<{ $compact: boolean; $error?: boolean }>`
    -webkit-app-region: no-drag;
    display: inline-flex;
    align-items: center;
    justify-content: ${({ $compact }) => ($compact ? 'center' : 'flex-start')};
    gap: ${({ $compact }) => ($compact ? '0' : '4px')};
    flex-shrink: 0;
    box-sizing: border-box;
    width: ${({ $compact }) => ($compact ? '28px' : 'auto')};
    height: 22px;
    margin-right: 6px;
    padding: ${({ $compact }) => ($compact ? '0' : '0 8px')};
    border: 0;
    border-radius: 999px;
    background-color: ${({ $error }) =>
        $error
            ? 'color-mix(in srgb, #ff4d4f 12%, transparent)'
            : 'color-mix(in srgb, var(--pl-primary) 12%, transparent)'};
    box-shadow: inset 0 0 0 1px
        ${({ $error }) =>
            $error
                ? 'color-mix(in srgb, #ff4d4f 35%, transparent)'
                : 'color-mix(in srgb, var(--pl-primary) 35%, transparent)'};
    color: ${({ $error }) => ($error ? '#ff4d4f' : 'var(--pl-primary)')};
    font-size: 11.5px;
    font-weight: 560;
    line-height: 1;
    white-space: nowrap;
    cursor: default;
    font-variant-numeric: tabular-nums;

    &:hover {
        background-color: ${({ $error }) => ($error ? '#ff4d4f' : 'var(--pl-primary)')};
        color: #fff;
    }

    .anticon {
        font-size: 11px;
    }
`;

/**
 * Visually hidden phase announcement. The downloading chip deliberately does
 * not live-announce every percent; the completed state has no notice of its
 * own, so this is the one transition a screen reader has to hear.
 */
const LiveStatus = styled.span`
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
`;

/**
 * The downloading chip is a status, not a button: no click, but it keeps
 * pointer events so the live Hint can show the size/ETA the narrow pill cannot.
 */
const DownloadChip = styled.div<{ $compact: boolean }>`
    display: inline-flex;
    align-items: center;
    justify-content: ${({ $compact }) => ($compact ? 'center' : 'flex-start')};
    gap: ${({ $compact }) => ($compact ? '0' : '4px')};
    flex-shrink: 0;
    box-sizing: border-box;
    width: ${({ $compact }) => ($compact ? '28px' : '126px')};
    height: 22px;
    margin-right: 6px;
    padding: ${({ $compact }) => ($compact ? '0' : '0 8px')};
    border-radius: 999px;
    background-color: color-mix(in srgb, var(--pl-primary) 12%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pl-primary) 35%, transparent);
    color: var(--pl-primary);
    font-size: 11.5px;
    font-weight: 560;
    line-height: 1;
    white-space: nowrap;
    cursor: default;
    overflow: hidden;
    font-variant-numeric: tabular-nums;

    span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
`;

/**
 * The title bar's update status. It is the only persistent surface of the
 * update pipeline: a download never opens a card of its own.
 */
export const UpdateChip: React.FC<UpdateChipProps> = ({ compact }) => {
    // Subscribes to language changes; FEEDBACK_MESSAGES reads the active one.
    useI18n();
    const status = useUpdateStatus();
    const { chip } = FEEDBACK_MESSAGES.update;

    if (status.phase === 'idle') {
        return null;
    }

    if (status.phase === 'available') {
        return (
            <>
                <Hint
                    label={chip.hintAvailable(status.info.version, formatBytes(status.info.size))}
                    kind="live"
                >
                    <Chip
                        type="button"
                        $compact={compact}
                        aria-label={chip.ariaAvailable(status.info.version)}
                        onClick={openUpdateDialog}
                    >
                        <Icon type="cloud-download" />
                        {!compact ? <span>{chip.update}</span> : null}
                    </Chip>
                </Hint>
                {/* The dialog announces itself while it is open; when it closes,
                    the persistent chip is the only thing left to announce. */}
                {!status.dialogOpen ? (
                    <LiveStatus role="status">{chip.ariaAvailable(status.info.version)}</LiveStatus>
                ) : null}
            </>
        );
    }

    if (status.phase === 'downloaded') {
        return (
            <>
                <Hint label={chip.hintDownloaded} kind="live">
                    <Chip
                        type="button"
                        $compact={compact}
                        aria-label={chip.ariaDownloaded(status.info.version)}
                        onClick={openInstallConfirm}
                    >
                        <Icon type="check" />
                        {!compact ? <span>{chip.restart}</span> : null}
                    </Chip>
                </Hint>
                <LiveStatus role="status">{chip.ariaDownloaded(status.info.version)}</LiveStatus>
            </>
        );
    }

    if (status.phase === 'error') {
        const installFailed = status.failedPhase === 'install';
        const retry = installFailed ? openInstallConfirm : startDownload;

        return (
            <Hint
                label={
                    installFailed
                        ? chip.hintInstallError(status.message)
                        : chip.hintError(status.message)
                }
                kind="live"
                maxWidth={280}
            >
                <Chip
                    type="button"
                    $compact={compact}
                    $error
                    aria-label={
                        installFailed
                            ? chip.ariaInstallError(status.info.version)
                            : chip.ariaError(status.info.version)
                    }
                    onClick={retry}
                >
                    <Icon type="warning" />
                    {!compact ? <span>{chip.retry}</span> : null}
                </Chip>
            </Hint>
        );
    }

    if (status.phase === 'downloading') {
        const { progress, info } = status;
        const percentKnown = Number.isFinite(progress.total) && progress.total > 0;
        const percent = percentKnown
            ? Math.max(
                  0,
                  Math.min(
                      100,
                      Math.floor(Number.isFinite(progress.percent) ? progress.percent : 0)
                  )
              )
            : 0;
        const finishing = percentKnown && progress.percent >= 100;
        const speed = formatSpeed(progress.bytesPerSecond);
        const visible = finishing
            ? chip.finishing
            : percentKnown
              ? `${percent}% · ${speed}`
              : `${chip.downloading} · ${speed}`;
        const transferredText = formatBytes(progress.transferred) ?? '—';
        const totalText = percentKnown ? formatBytes(progress.total) : undefined;
        const speedText = formatSpeed(progress.bytesPerSecond);
        const etaText =
            percentKnown && progress.bytesPerSecond > 0
                ? chip.eta((progress.total - progress.transferred) / progress.bytesPerSecond)
                : '—';
        /**
         * A differential download fetches only the changed blocks, so its total
         * is far below the installer size the available state just quoted.
         * Spell that out instead of showing two numbers the user will compare.
         * Only a download that is known to be the whole installer (which also
         * covers the fallback after a failed differential) keeps the plain form;
         * without a published size the package label is the honest default.
         */
        const fullInstaller = info.size !== undefined && progress.total >= info.size;

        return (
            <Hint
                label={
                    !totalText
                        ? chip.hintDownloadingUnknown(info.version, transferredText, speedText)
                        : fullInstaller
                          ? chip.hintDownloading(
                                info.version,
                                transferredText,
                                totalText,
                                speedText,
                                etaText
                            )
                          : chip.hintDifferential(
                                info.version,
                                transferredText,
                                totalText,
                                speedText,
                                etaText
                            )
                }
                kind="live"
                maxWidth={280}
            >
                <DownloadChip
                    $compact={compact}
                    role="status"
                    aria-live="off"
                    aria-label={chip.ariaDownloading(info.version, visible)}
                >
                    <ProgressRing percent={finishing ? 100 : percent} />
                    {!compact ? <span>{visible}</span> : null}
                </DownloadChip>
            </Hint>
        );
    }

    return null;
};
