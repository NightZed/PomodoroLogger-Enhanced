import * as React from 'react';
import { Button, Checkbox } from 'antd';
import styled from 'styled-components';
import { AppModal } from '../AppModal';
import { feedback } from '../feedback';
import { useI18n } from '../../i18n';
import { formatTimeYmdHm } from '../Visualization/Timeline';
import type { TranslateFn } from '../../../shared/i18n';
import type {
    SessionHourEntry,
    SessionHourGroup,
    SessionHoursReport,
} from '../../../shared/sessionHours';

export interface AppHoursCalibrationDialogProps {
    open: boolean;
    onClose: () => void;
    /** Called after a successful calibration so the store/history reload. */
    onRepaired: () => void;
    /** Write the calibration scan blocks to `data.log` (standalone entry only). */
    logScan?: boolean;
}

const GroupHeader = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 14px 0 2px;
`;

const GroupTitle = styled.h4`
    margin: 0;
    font-size: 13px;
    font-weight: 600;
`;

const Note = styled.p`
    margin: 0 0 6px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--pl-text-secondary);
`;

/** Conclusion shown at the top of the checklist. */
const StatusLine = styled.p`
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--pl-text-secondary);
`;

/** Separates one checked group from the next. */
const SectionDivider = styled.hr`
    margin: 12px 0 0;
    border: 0;
    border-top: 1px solid var(--pl-border);
`;

const Row = styled.div`
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 4px 0;
`;

const RowBody = styled.div`
    flex: 1 1 auto;
    min-width: 0;
`;

const RowTitle = styled.div`
    font-size: 13px;
    line-height: 1.5;
    word-break: break-word;
`;

const RowMeta = styled.div`
    font-size: 11px;
    line-height: 1.5;
    color: var(--pl-text-secondary);
    word-break: break-word;
`;

const MoreHint = styled.p`
    margin: 4px 0 0;
    font-size: 11px;
    line-height: 1.5;
    color: var(--pl-text-secondary);
`;

/**
 * One fixed body height for every state (loading, empty, report).
 *
 * The scan is quick but not instant, and the dialog has no fixed height of its
 * own: a 70px "loading" placeholder followed by a 52vh report reads as the
 * window growing after it opened. Giving the placeholder the same box means
 * the dialog is already at its final size on the first paint.
 */
const Scroller = styled.div`
    height: 52vh;
    overflow-y: auto;
    padding-right: 4px;
`;

const Empty = styled.div`
    display: flex;
    align-items: center;
    justify-content: center;
    height: 52vh;
    font-size: 13px;
    color: var(--pl-text-secondary);
`;

const Footer = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
`;

const FooterButtons = styled.div`
    display: flex;
    gap: 8px;
`;

const SelectedCount = styled.span`
    font-size: 12px;
    color: var(--pl-text-secondary);
`;

/**
 * Wall-clock durations for the preview.
 *
 * The dialog shows differences from half a second (normal drift) to hours
 * (a suspended machine), so a single unit is unreadable at one end. Rounding
 * to the nearest second at the minute boundary can carry into 60, which is
 * why the carry is handled before choosing the shape.
 */
const formatDuration = (seconds: number, t: TranslateFn): string => {
    const abs = Math.abs(seconds);
    if (abs < 60) {
        return t('appHours.seconds', abs.toFixed(1));
    }

    let totalMinutes = Math.floor(abs / 60);
    let rest = Math.round(abs - totalMinutes * 60);
    if (rest === 60) {
        totalMinutes += 1;
        rest = 0;
    }
    if (totalMinutes < 60) {
        return rest === 0
            ? t('appHours.minutes', totalMinutes)
            : t('appHours.minutesSeconds', totalMinutes, rest);
    }

    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes === 0 ? t('appHours.hours', hours) : t('appHours.hoursMinutes', hours, minutes);
};

const deltaText = (entry: SessionHourEntry, kind: 'over' | 'under' | 'missing', t: TranslateFn) => {
    if (kind === 'missing') {
        return `${t('appHours.deltaUnattributed')} ${formatDuration(entry.deltaSeconds, t)}`;
    }
    return kind === 'over'
        ? `${t('appHours.deltaMore')} ${formatDuration(entry.deltaSeconds, t)}`
        : `${t('appHours.deltaLess')} ${formatDuration(Math.abs(entry.deltaSeconds), t)}`;
};

const emptyGroup: SessionHourGroup = { total: 0, totalDeltaSeconds: 0, preview: [] };

const EMPTY_REPORT: SessionHoursReport = {
    over: emptyGroup,
    under: emptyGroup,
    missing: emptyGroup,
};

const AppHoursCalibrationDialogInner = (props: AppHoursCalibrationDialogProps) => {
    const { t } = useI18n();
    const { open, logScan = false } = props;
    const [report, setReport] = React.useState<SessionHoursReport>();
    // Starts true so the first open paints the status instead of the empty
    // report; closing resets everything, so the next open starts the same way.
    const [loading, setLoading] = React.useState(true);
    const [failed, setFailed] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [selection, setSelection] = React.useState({ over: false, under: false });

    // A fresh scan on every open: the report the data check holds may be
    // minutes old, and the calibration is cheap enough (one json_each query)
    // that reusing a snapshot would buy nothing.
    React.useEffect(() => {
        if (!open) {
            setLoading(true);
            setFailed(false);
            setReport(undefined);
            setSelection({ over: false, under: false });
            return undefined;
        }

        let cancelled = false;
        setLoading(true);
        setFailed(false);
        setReport(undefined);
        window.api
            .scanSessionHours(logScan)
            .then((next) => {
                if (cancelled) {
                    return;
                }
                setReport(next);
                // Only `over` starts checked: a shorter breakdown is also the
                // shape a hand-edited record takes, so the user opts in.
                setSelection({ over: next.over.total > 0, under: false });
            })
            .catch((error: unknown) => {
                if (cancelled) {
                    return;
                }
                setFailed(true);
                feedback.alert({
                    kind: 'error',
                    title: t('appHours.scanFailed'),
                    content: t(
                        'appHours.failedDetail',
                        error instanceof Error ? error.message : String(error)
                    ),
                });
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [open, t, logScan]);

    const value = report ?? EMPTY_REPORT;
    const selectedCount =
        (selection.over ? value.over.total : 0) + (selection.under ? value.under.total : 0);
    const isEmpty = value.over.total === 0 && value.under.total === 0 && value.missing.total === 0;

    const toggle = (kind: 'over' | 'under', checked: boolean) =>
        setSelection((current) => ({ ...current, [kind]: checked }));

    const apply = (): void => {
        if (selectedCount === 0) {
            return;
        }

        feedback.confirm({
            kind: 'warning',
            title: t('appHours.confirmTitle'),
            content: (
                <div>
                    {selection.over ? (
                        <div>· {t('appHours.confirmOver', value.over.total)}</div>
                    ) : undefined}
                    {selection.under ? (
                        <div>· {t('appHours.confirmUnder', value.under.total)}</div>
                    ) : undefined}
                    <div style={{ marginTop: 8 }}>{t('appHours.confirmNote')}</div>
                </div>
            ),
            okText: t('appHours.confirmOk'),
            pendingText: t('appHours.applying'),
            onOk: async () => {
                setBusy(true);
                try {
                    const result = await window.api.recalibrateSessionHours({
                        over: selection.over,
                        under: selection.under,
                    });
                    feedback.toast({
                        kind: 'success',
                        content: t('appHours.done', result.repaired, result.skipped),
                    });
                    props.onRepaired();
                    props.onClose();
                } catch (error) {
                    feedback.alert({
                        kind: 'error',
                        title: t('appHours.failed'),
                        content: t(
                            'appHours.failedDetail',
                            error instanceof Error ? error.message : String(error)
                        ),
                    });
                } finally {
                    setBusy(false);
                }
            },
        });
    };

    const rows = (entries: SessionHourEntry[], kind: 'over' | 'under' | 'missing') =>
        entries.map((entry) => (
            <Row key={entry.sessionId}>
                <RowBody>
                    <RowTitle>
                        {t(
                            'appHours.sessionWithId',
                            entry.sessionId,
                            formatTimeYmdHm(entry.startTime)
                        )}
                    </RowTitle>
                    <RowMeta>
                        {t('appHours.sessionTotal')} {formatDuration(entry.sessionHours * 3600, t)}
                        {' · '}
                        {t('appHours.appTotal')} {formatDuration(entry.appHours * 3600, t)}
                        {' · '}
                        {deltaText(entry, kind, t)}
                    </RowMeta>
                </RowBody>
            </Row>
        ));

    const moreHint = (data: SessionHourGroup): React.ReactNode =>
        data.total > data.preview.length ? (
            <MoreHint>{t('appHours.moreInLog', data.total - data.preview.length)}</MoreHint>
        ) : undefined;

    const group = (kind: 'over' | 'under', data: SessionHourGroup): React.ReactNode => (
        <>
            <GroupHeader>
                <GroupTitle>
                    {kind === 'over'
                        ? t('appHours.over', data.total)
                        : t('appHours.under', data.total)}
                </GroupTitle>
                {data.total > 0 ? (
                    <Checkbox
                        checked={selection[kind]}
                        disabled={busy}
                        onChange={(event) => toggle(kind, event.target.checked)}
                    >
                        {t('appHours.selectGroup')}
                    </Checkbox>
                ) : undefined}
            </GroupHeader>
            {data.total > 0 ? (
                <>
                    <Note>
                        {kind === 'over'
                            ? t('appHours.overNote', formatDuration(data.totalDeltaSeconds, t))
                            : t('appHours.underNote', formatDuration(data.totalDeltaSeconds, t))}
                    </Note>
                    {rows(data.preview, kind)}
                    {moreHint(data)}
                </>
            ) : undefined}
        </>
    );

    return (
        <AppModal
            open={open}
            title={t('appHours.title')}
            width={680}
            // The scan cannot be cancelled: closing while it runs would discard
            // the result and force the user to scan again. Once it answers the
            // dialog closes normally.
            closable={!loading}
            keyboard={!loading}
            mask={{ closable: !loading }}
            onCancel={() => {
                if (!loading) {
                    props.onClose();
                }
            }}
            footer={
                <Footer>
                    <SelectedCount>{t('appHours.selected', selectedCount)}</SelectedCount>
                    <FooterButtons>
                        <Button onClick={props.onClose} disabled={busy || loading}>
                            {t('common.cancel')}
                        </Button>
                        <Button
                            type="primary"
                            disabled={selectedCount === 0 || loading || failed}
                            onClick={apply}
                        >
                            {t('appHours.apply')}
                        </Button>
                    </FooterButtons>
                </Footer>
            }
        >
            {loading ? (
                <Empty role="status">{t('appHours.loading')}</Empty>
            ) : failed ? (
                <Empty role="alert">{t('appHours.scanFailed')}</Empty>
            ) : (
                <Scroller>
                    {isEmpty ? (
                        <StatusLine role="status">{t('appHours.empty')}</StatusLine>
                    ) : value.over.total === 0 && value.under.total === 0 ? (
                        <StatusLine role="status">
                            {t('appHours.missingSummary', value.missing.total)}
                        </StatusLine>
                    ) : undefined}
                    {value.over.total > 0 || value.under.total > 0 ? (
                        <Note>{t('appHours.intro')}</Note>
                    ) : undefined}
                    <SectionDivider />
                    {group('over', value.over)}
                    <SectionDivider />
                    {group('under', value.under)}
                    <SectionDivider />
                    <GroupHeader>
                        <GroupTitle>{t('appHours.missing', value.missing.total)}</GroupTitle>
                    </GroupHeader>
                    {value.missing.total > 0 ? (
                        <>
                            <Note>
                                {t(
                                    'appHours.missingNote',
                                    formatDuration(value.missing.totalDeltaSeconds, t)
                                )}
                            </Note>
                            {rows(value.missing.preview, 'missing')}
                            {moreHint(value.missing)}
                        </>
                    ) : undefined}
                </Scroller>
            )}
        </AppModal>
    );
};

export const AppHoursCalibrationDialog = React.memo(AppHoursCalibrationDialogInner);
