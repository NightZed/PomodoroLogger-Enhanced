import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TimerActionTypes, TimerState } from '../Timer/action';
import styled from 'styled-components';
import { GithubOutlined } from '@ant-design/icons';
import { Button, ColorPicker } from 'antd';
import { deleteAllUserData } from '../../monitor/sessionManager';
import { feedback, FEEDBACK_MESSAGES } from '../feedback';
import { DistractingListModalButton } from './DistractingList';
import { isShallowEqualByKeys } from '../../utils';
import { TITLE_BAR_HEIGHT } from '../AppTitleBar/tokens';
import { GPL3_URL, ISSUES_URL, RELEASES_URL, REPOSITORY_URL } from '../../../shared/links';
import pkg from '../../../../package.json';
import appIcon from '../../../../build/icon.png';
import type {
    ApplyMergePayload,
    ExportResult,
    ImportResult,
    PreviewMergeResult,
    UpdateErrorPayload,
    UpdateInfoPayload,
} from '../../../main/ipc/type';
import type { MergeChoices, MergePreview } from '../../../shared/dataMerger/dataMerger';
import type { DataIssuesReport, DataRepairResult } from '../../../shared/dataRepair';
import type { ImportSummary } from '../../../shared/dataTransfer/importSummary';
import { refreshDbs } from '../../dbs';
import {
    BUILTIN_THEMES,
    DARK_THEME_ID,
    LIGHT_THEME_ID,
    normalizeThemeId,
    themeBaseOf,
} from '../../theme/tokens';
import type { ThemeDefinition, ThemeTokens } from '../../theme/tokens';
import SettingNav from './SettingNav';
import PreviewSlider from './PreviewSlider';
import { KeyBadge } from './KeyBadge';
import { DEFAULT_SECTION, SectionId, SHORTCUTS } from './sections';
import { DataRepairDialog } from './DataRepairDialog';
import { AppHoursCalibrationDialog } from './AppHoursCalibrationDialog';
import { ImportReportDialog } from './ImportReportDialog';
import { MergeConflictDialog } from './MergeConflictDialog';
import { UpdateNotesDialog } from '../UpdateNotes';
import { useSliderChange } from './useSliderChange';
import Segmented from './Segmented';
import SettingSwitch from './SettingSwitch';
import { pageScrollBar } from '../../style/scrollbar';
import {
    Card,
    ControlCluster,
    GroupTitle,
    LinkRow,
    rowSeparator,
    SettingsContent,
    SettingsRow,
    SettingsSection,
    SliderRow,
} from './layout';
import {
    applyContentOpacity,
    applyThemeBackgroundOpacity,
    applyWallpaperOpacity,
} from '../../theme/opacity';
import { isScreenshotAvailable } from '../../screenshotSupport';
import { playSound, soundName } from '../../sound';
import { t, useI18n } from '../../i18n';
import { getPopupContainer } from '../popupLayer';
import type { LanguagePreference, PlainMessageKey } from '../../../shared/i18n';
import type { LogLevel } from '../../../shared/log';

/**
 * The settings page is split into the groups listed in `sections.ts` and driven
 * by the secondary navigation on the left. Only the active group is mounted, so
 * the page no longer scrolls through every option at once.
 */
const Container = styled.div`
    display: flex;
    align-items: stretch;
    height: calc(100vh - ${TITLE_BAR_HEIGHT}px);
    color: var(--pl-text);
    -webkit-app-region: no-drag;
`;

const Pane = styled.div`
    flex: 1 1 auto;
    min-width: 0;
    /* 8px less than the original values: pageScrollBar's 4px border + 4px
       gutter already sit between the window edge and the padding, so the
       content edge stays at 40 / 24 / 16px. */
    padding: 0 32px;
    overflow-y: auto;
    ${pageScrollBar}

    @media (max-width: 980px) {
        padding: 0 16px;
    }

    @media (max-width: 820px) {
        padding: 0 8px;
    }
`;

// The readout of each slider (see `PreviewSlider`). The unit is a fixed label
// rather than translated copy: `min` reads the same in either interface
// language, and keeping it out of the catalog means the editor's suffix never
// changes width between languages. The volume and the three opacities are
// plain percentages.
const formatMinutes = (value: number) => `${value} min`;
const formatPercent = (value: number) => `${value}%`;

/**
 * Round swatch that opens the shared antd colour panel.
 *
 * A real `<button>` rather than antd's default trigger element: the default is
 * a plain div with no accessible name, and the row's title is not tied to it.
 * This keeps the keyboard path (Enter/Space) and the screen-reader label.
 */
const ColorSwatch = styled.button<{ $color: string }>`
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--pl-border);
    border-radius: 50%;
    background-color: ${(props) => props.$color};
    background-image: none;
    cursor: pointer;

    &:focus-visible {
        outline: 2px solid var(--pl-primary);
        outline-offset: 2px;
    }
`;

/**
 * Hands the focus to the panel's value field when it opens.
 *
 * antd's popover does not move focus into its content, and the panel lives at
 * the end of <body>, so a keyboard user opening the swatch would otherwise have
 * to tab through the rest of the page to reach the hex field. Same reason as
 * the kanban label panel.
 */
const AutoFocusPanel: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const ref = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        ref.current?.querySelector('input')?.focus();
    }, []);
    return <div ref={ref}>{children}</div>;
};

const ShortcutRow = styled.div`
    ${rowSeparator}
    display: flex;
    align-items: center;
    gap: 20px;
    min-height: 40px;
    padding: 7px 16px;
    font-size: 13px;

    @media (max-width: 820px) {
        gap: 12px;
    }
`;

const ShortcutKeys = styled.div`
    flex: 0 0 190px;

    @media (max-width: 820px) {
        flex-basis: 140px;
    }
`;

const ShortcutHeading = styled.h4`
    margin: 20px 4px 8px;
    font-size: 13px;
    font-weight: 500;
    color: var(--pl-text-secondary);
`;

const GroupNote = styled.p`
    margin: 0 4px 16px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--pl-text-secondary);
`;

const ThemeOptions = styled.div`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
    gap: 8px;
    width: 640px;
    max-width: 100%;

    @media (max-width: 820px) {
        width: 100%;
    }
`;

interface ThemeOptionProps {
    $active: boolean;
}

const ThemeOption = styled.button<ThemeOptionProps>`
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
    min-width: 0;
    padding: 6px;
    box-sizing: border-box;
    border: 1px solid ${({ $active }) => ($active ? 'var(--pl-primary)' : 'var(--pl-border)')};
    border-radius: 8px;
    background-color: ${({ $active }) =>
        $active ? 'var(--pl-bg-hover)' : 'var(--pl-bg-elevated)'};
    box-shadow: ${({ $active }) => ($active ? '0 0 0 1px var(--pl-primary)' : 'none')};
    color: var(--pl-text);
    font-family: inherit;
    font-size: 12px;
    line-height: 16px;
    text-align: left;
    cursor: pointer;
    transition:
        border-color 0.15s,
        background-color 0.15s;

    &:hover {
        border-color: var(--pl-primary);
    }

    &:focus-visible {
        outline: 2px solid var(--pl-primary);
        outline-offset: 1px;
    }
`;

/** Miniature interface preview: shows background, surfaces, text, primary and accent at once. */
const ThemePreview = styled.span`
    display: flex;
    width: 100%;
    height: 58px;
    border: 1px solid;
    border-radius: 5px;
    overflow: hidden;
`;

const PreviewRail = styled.span`
    display: flex;
    flex: 0 0 22%;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding-top: 7px;
`;

const PreviewRailMark = styled.span`
    display: block;
    width: 10px;
    height: 3px;
    border-radius: 2px;
`;

const PreviewBody = styled.span`
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    padding: 7px 7px 7px 0;
`;

const PreviewCard = styled.span`
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    min-width: 0;
    padding: 0 7px;
    border: 1px solid;
    border-radius: 4px;
`;

const PreviewLine = styled.span`
    display: block;
    height: 3px;
    border-radius: 2px;
`;

const PreviewFooter = styled.span`
    display: flex;
    align-items: center;
    gap: 5px;
    margin-top: 2px;
`;

const PreviewButton = styled.span`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 8px;
    border-radius: 3px;
`;

const PreviewButtonLabel = styled.span`
    display: block;
    width: 12px;
    height: 2px;
    border-radius: 1px;
    background-color: currentColor;
`;

const PreviewAccent = styled.span`
    display: block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
`;

const ThemeLabel = styled.span`
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
`;

const ThemePreviewMock: React.FC<{ tokens: ThemeTokens }> = ({ tokens }) => (
    <ThemePreview
        aria-hidden="true"
        style={{ backgroundColor: tokens.bg, borderColor: tokens.border }}
    >
        <PreviewRail style={{ backgroundColor: tokens.bgSunken }}>
            <PreviewRailMark style={{ backgroundColor: tokens.primary }} />
            <PreviewRailMark style={{ backgroundColor: tokens.textTertiary }} />
            <PreviewRailMark style={{ backgroundColor: tokens.textTertiary }} />
        </PreviewRail>
        <PreviewBody>
            <PreviewCard style={{ backgroundColor: tokens.bgElevated, borderColor: tokens.border }}>
                <PreviewLine style={{ backgroundColor: tokens.text, width: '76%' }} />
                <PreviewLine style={{ backgroundColor: tokens.textSecondary, width: '52%' }} />
                <PreviewFooter>
                    <PreviewButton
                        style={{
                            backgroundColor: tokens.primary,
                            color: tokens.onPrimary ?? '#ffffff',
                        }}
                    >
                        <PreviewButtonLabel />
                    </PreviewButton>
                    <PreviewAccent style={{ backgroundColor: tokens.accent }} />
                </PreviewFooter>
            </PreviewCard>
        </PreviewBody>
    </ThemePreview>
);

const AboutWrap = styled.div`
    width: 100%;
    max-width: 600px;
    margin: 0 auto;
`;

const AboutHero = styled.div`
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 32px 24px 24px;
    text-align: center;

    /* The first row below is a RowShell, whose separator only draws between
       two of its own kind -- the hero needs its own line to close it off. */
    &::after {
        content: '';
        position: absolute;
        bottom: 0;
        left: 16px;
        right: 16px;
        height: 1px;
        background-color: var(--pl-border);
        pointer-events: none;
    }
`;

const AppIcon = styled.img`
    width: 96px;
    height: 96px;
    margin-bottom: 16px;
    /* 22.7% of the edge, the proportion macOS icons use. */
    border-radius: 22px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
`;

const AboutName = styled.h2`
    margin: 0;
    font-size: 20px;
    font-weight: 600;
    color: var(--pl-text);
`;

const AboutVersion = styled.div`
    margin-top: 6px;
    font-size: 13px;
    color: var(--pl-text-secondary);
`;

const AboutHint = styled.p`
    margin: 12px 0 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--pl-text-secondary);
`;

const GithubButton = styled.button`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    margin-top: 18px;
    padding: 0;
    border: 1px solid var(--pl-border);
    border-radius: 50%;
    background: none;
    color: var(--pl-text);
    font-size: 17px;
    cursor: pointer;
    transition:
        border-color 0.15s,
        color 0.15s;

    &:hover {
        border-color: var(--pl-primary);
        color: var(--pl-primary);
    }

    &:focus-visible {
        outline: 2px solid var(--pl-primary);
        outline-offset: 2px;
    }
`;

/**
 * The body of the import report dialogs: a one line explanation of what
 * happened, then every finding as `path: message`.
 *
 * The path is rendered in a monospace face on its own line, because it is the
 * part the user has to match against their file -- it is a JSON path, so it is
 * copyable, and it is what makes a long list scannable instead of a wall of
 * prose.
 */
const IssueList = styled.ul`
    max-height: 220px;
    margin: 8px 0 0;
    padding: 0 4px 0 0;
    overflow-y: auto;
    list-style: none;
    font-size: 12px;
    text-align: left;
`;

const Issue = styled.li`
    margin-bottom: 8px;
    word-break: break-word;

    &:last-child {
        margin-bottom: 0;
    }
`;

const IssuePath = styled.code`
    display: block;
    margin-bottom: 2px;
    color: var(--pl-primary);
    font-size: 12px;
`;

const IssueFooter = styled.div`
    margin-top: 12px;
    color: var(--pl-text-secondary);
    font-size: 13px;
`;

interface IssueReportProps {
    intro: string;
    items: { path: string; message: string }[];
    /** Closing line, e.g. where the complete list was written. */
    footer?: string;
}

/**
 * Renders one list of findings for both the "this file is wrong" and the
 * "this file was adjusted" dialogs: the two differ only in their wording and
 * severity, which the copy around them carries.
 */
const IssueReport: React.FunctionComponent<IssueReportProps> = ({ intro, items, footer }) => (
    <div>
        <div>{intro}</div>
        <IssueList>
            {items.map((item, i) => (
                <Issue key={`${item.path}-${i}`}>
                    {item.path && <IssuePath>{item.path}</IssuePath>}
                    <span>{item.message}</span>
                </Issue>
            ))}
        </IssueList>
        {footer && <IssueFooter>{footer}</IssueFooter>}
    </div>
);

/**
 * Opens the folder that holds `data.log`, `crash.log` and friends.
 *
 * Every dialog that says "the details were logged" carries this button, so the
 * claim can be acted on without hunting through the settings page.
 */
const OpenLogFolderButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
    <Button size="small" onClick={onClick}>
        {t('settings.system.openLogFolder')}
    </Button>
);

const SoundFile = styled.span<{ $disabled: boolean }>`
    display: block;
    font-size: 12px;
    color: var(--pl-text-secondary);
    opacity: ${({ $disabled }) => ($disabled ? 0.6 : 1)};
    word-break: break-all;
`;

interface SoundOptionProps {
    label: string;
    /** Absolute path of the chosen file; `undefined` = the bundled chime. */
    path?: string;
    enabled: boolean;
    volume: number;
    onToggle: (value: boolean) => void;
    onSelect: () => void;
    onRestore: () => void;
}

/**
 * The switch, the three buttons and the file name of one session kind.
 *
 * The switch only silences that kind: the chosen file stays, so turning it
 * back on needs no new trip through the file dialog (the same reason "Reset"
 * removes the path instead of the switch).
 */
const SoundOption: React.FunctionComponent<SoundOptionProps> = ({
    label,
    path,
    enabled,
    volume,
    onToggle,
    onSelect,
    onRestore,
}) => {
    const { t } = useI18n();
    const disabled = !enabled;

    const test = async () => {
        try {
            await playSound(path, volume);
        } catch {
            feedback.toast({
                kind: 'warning',
                content: t(
                    'settings.notification.soundFailed',
                    path ? soundName(path) : t('settings.notification.defaultSound')
                ),
            });
        }
    };

    return (
        <SettingsRow
            title={label}
            description={
                <SoundFile $disabled={disabled}>
                    {path ? soundName(path) : t('settings.notification.defaultSound')}
                </SoundFile>
            }
            control={
                <>
                    <Button
                        size="small"
                        onClick={test}
                        disabled={disabled}
                        aria-label={`${label} ${t('settings.notification.testSound')}`}
                    >
                        {t('settings.notification.testSound')}
                    </Button>
                    <Button
                        size="small"
                        onClick={onSelect}
                        disabled={disabled}
                        aria-label={`${label} ${t('settings.notification.chooseSound')}`}
                    >
                        {t('settings.notification.chooseSound')}
                    </Button>
                    <Button
                        size="small"
                        onClick={onRestore}
                        disabled={disabled || !path}
                        aria-label={`${label} ${t('settings.notification.restoreSound')}`}
                    >
                        {t('settings.notification.restoreSound')}
                    </Button>
                    <SettingSwitch checked={enabled} onChange={onToggle} label={label} />
                </>
            }
        />
    );
};

/*
 * Ticks are passed with a single space instead of an empty label: rc-slider
 * filters out empty labels, so the space is what keeps the mark span (and the
 * dot `PreviewSlider` draws on it) alive. The text itself is hidden by CSS.
 */
const focusMarks = { 25: ' ' };
const restMarks = { 5: ' ' };
const longBreakMarks = { 15: ' ' };
const opacityMarks = { 10: ' ', 40: ' ', 70: ' ', 100: ' ' };
const themeBackgroundOpacityMarks = opacityMarks;
const wallpaperOpacityMarks = opacityMarks;
const volumeMarks = { 0: ' ', 50: ' ', 100: ' ' };

const DEFAULT_CALENDAR_BASE_COLOR = '#aceebb';

const settingUiStates = [
    'focusDuration',
    'restDuration',
    'autoUpdate',
    'autoDownload',
    'longBreakDuration',
    'minFinishDuration',
    'monitorInterval',
    'screenShotInterval',
    'workSoundPath',
    'workSoundEnabled',
    'shortBreakSoundPath',
    'shortBreakSoundEnabled',
    'longBreakSoundPath',
    'longBreakSoundEnabled',
    'soundVolume',
    'desktopNotification',
    'warnBeforeFocusStart',
    'warnBeforeStop',
    'autoStartWork',
    'autoStartBreak',
    'returnToTimerOnSessionEnd',
    'openWindowOnSessionEnd',
    'useHardwareAcceleration',
    'unloadOnCloseToTray',
    'compactAlwaysOnTop',
    'contentOpacity',
    'themeBackgroundOpacity',
    'logLevel',
    'wallpaperPath',
    'wallpaperOpacity',
    'startOnBoot',
    'distractingList',
    'calendarBaseColor',
    'chartUsesBoardColors',
    'themeId',
    'lightThemeId',
    'darkThemeId',
    'followSystemTheme',
    'customThemes',
    'language',
];

/** The three states of the language option, in the order they are shown. */
const LANGUAGE_OPTIONS: { value: LanguagePreference; labelKey: PlainMessageKey }[] = [
    { value: 'system', labelKey: 'settings.language.system' },
    { value: 'zh', labelKey: 'settings.language.zh' },
    { value: 'en', labelKey: 'settings.language.en' },
];

/** Ordered loudest-last, matching `LOG_LEVELS`. */
const LOG_LEVEL_OPTIONS: { value: LogLevel; labelKey: PlainMessageKey }[] = [
    { value: 'debug', labelKey: 'settings.system.logLevelDebug' },
    { value: 'info', labelKey: 'settings.system.logLevelInfo' },
    { value: 'warn', labelKey: 'settings.system.logLevelWarn' },
    { value: 'error', labelKey: 'settings.system.logLevelError' },
];

const EMPTY_DATA_REPORT: DataIssuesReport = {
    detachedCards: [],
    orphanCards: [],
    lists: [],
    moves: { total: 0, cardCount: 0 },
    dangling: [],
    appHours: { over: 0, under: 0 },
};

/**
 * What the about pane says about updates. `skipped` is an unpackaged build:
 * the updater refuses to run there, and calling that a failure would suggest a
 * problem the user can fix.
 */
type UpdateCheckState =
    | { kind: 'checking' }
    | { kind: 'latest' }
    | { kind: 'available'; version: string }
    | { kind: 'skipped' }
    | { kind: 'failed' };

interface Props extends TimerState, TimerActionTypes {
    /** Applies the data check's result to `kanban.cards` / `lists` / `boards`. */
    applyRepair: (result: DataRepairResult) => void;
    /**
     * Re-reads the kanban tree and the session-derived views. Import and
     * "delete all" write straight to the database, so the store has to catch
     * up without a restart.
     */
    reloadDataStore: () => Promise<void>;
}
export const Setting: React.FunctionComponent<Props> = React.memo(
    (props: Props) => {
        const {
            applyRepair,
            reloadDataStore,
            followSystemTheme,
            resetSettings,
            setAutoUpdate,
            setAutoDownload,
            setCalendarBaseColor,
            setChartUsesBoardColors,
            setContentOpacity,
            setThemeBackgroundOpacity,
            setWallpaperOpacity,
            setFocusDuration,
            setFollowSystemTheme,
            setLightThemeId,
            setDarkThemeId,
            setLongBreakDuration,
            setMinFinishDuration,
            setRestDuration,
            setScreenShotInterval,
            setStartOnBoot: setStartOnBootAction,
            setThemeId,
            setUseHardwareAcceleration: setUseHardwareAccelerationAction,
            setUnloadOnCloseToTray: setUnloadOnCloseToTrayAction,
            setWallpaperPath,
            setWarnBeforeFocusStart,
            setWarnBeforeStop,
        } = props;
        // Subscribes this component to language changes even though the
        // `React.memo` comparator below would otherwise bail out (`language`
        // is in `settingUiStates`, the hook is the belt to that suspender).
        const { t } = useI18n();
        const [checking, setChecking] = useState(false);
        const [report, setReport] = useState<DataIssuesReport | undefined>();
        const [repairOpen, setRepairOpen] = useState(false);
        /**
         * True only for the close that hands over to the calibration dialog:
         * two antd masks overlapping for a frame reads as a flicker.
         */
        const [repairInstantClose, setRepairInstantClose] = useState(false);
        const [hoursOpen, setHoursOpen] = useState(false);
        const [hoursLogScan, setHoursLogScan] = useState(false);
        const [importSummary, setImportSummary] = useState<ImportSummary | undefined>();
        const [importReportOperation, setImportReportOperation] = useState<'import' | 'merge'>(
            'import'
        );
        const [importReportOpen, setImportReportOpen] = useState(false);
        /**
         * True only for the close that hands over to the check dialog: two
         * antd masks overlapping for a frame reads as a flicker (see `instant`
         * on `DataRepairDialog`).
         */
        const [importReportInstantClose, setImportReportInstantClose] = useState(false);
        const [mergeOpen, setMergeOpen] = useState(false);
        const [mergePreview, setMergePreview] = useState<
            { token: string; preview: MergePreview } | undefined
        >();
        const onChangeFocus = React.useCallback(
            (v: number | [number, number]) => {
                if (v instanceof Array) {
                    return;
                }

                setFocusDuration(v * 60);
            },
            [setFocusDuration]
        );

        const onChangeRest = React.useCallback(
            (v: number | [number, number]) => {
                if (v instanceof Array) {
                    return;
                }

                setRestDuration(v * 60);
            },
            [setRestDuration]
        );

        const onChangeLongBreak = React.useCallback(
            (v: number | [number, number]) => {
                if (v instanceof Array) {
                    return;
                }

                setLongBreakDuration(v * 60);
            },
            [setLongBreakDuration]
        );

        const onChangeMinFinish = React.useCallback(
            (v: number | [number, number]) => {
                if (v instanceof Array) {
                    return;
                }

                // The slider works in minutes, the setting is kept in seconds like
                // every other duration of the timer.
                setMinFinishDuration(v * 60);
            },
            [setMinFinishDuration]
        );

        // The minimum can never be longer than the focus session it guards:
        // a longer one could not be reached before the session ends by itself.
        // The slider therefore follows the focus duration above it, and shows
        // the effective value (`effectiveMinFinishDuration` in
        // Timer/sessionState.ts clamps the same way on read) -- the stored
        // setting is left alone, so a longer one applies again once the focus
        // duration allows it.
        const minFinishMaxMinutes = Math.max(1, Math.floor(props.focusDuration / 60));

        // `PreviewSlider` hands the slider's own unit (0-100) to `onCommit`; the
        // setting is kept as a 0-1 fraction like everywhere else.
        const commitContentOpacity = React.useCallback(
            (v: number) => setContentOpacity(v / 100),
            [setContentOpacity]
        );
        const commitThemeBackgroundOpacity = React.useCallback(
            (v: number) => setThemeBackgroundOpacity(v / 100),
            [setThemeBackgroundOpacity]
        );
        const commitWallpaperOpacity = React.useCallback(
            (v: number) => setWallpaperOpacity(v / 100),
            [setWallpaperOpacity]
        );

        // The three opacity sliders preview straight to the DOM: their value is
        // what the window is showing, so a drag applies it per frame -- but as
        // a CSS custom property write (`theme/opacity.ts`), NOT as a store
        // update. A per-frame store write re-renders every connect()ed
        // component; once a fast drag outruns those renders, react-redux's
        // store check starts scheduling re-renders from inside React's passive
        // effects and trips the nested-update counter
        // ("Maximum update depth exceeded"). The store hears about the drag
        // once, through `onCommit`, and `ThemeController` writes the variable
        // again with the same value.
        const previewContentOpacity = React.useCallback(
            (v: number) => applyContentOpacity(v / 100),
            []
        );
        const previewThemeBackgroundOpacity = React.useCallback(
            (v: number) => applyThemeBackgroundOpacity(v / 100),
            []
        );
        const previewWallpaperOpacity = React.useCallback(
            (v: number) => applyWallpaperOpacity(v / 100),
            []
        );

        // Dragging reports a value per pointer event, far more often than a
        // screen can show one: these fold that burst into one write per frame
        // (see `useSliderChange`). The preview is the only thing traveling this
        // way -- what each slider *saves* is decided by its `onCommit` action.
        const queueContentOpacityPreview = useSliderChange(previewContentOpacity);
        const queueThemeBackgroundOpacityPreview = useSliderChange(previewThemeBackgroundOpacity);
        const queueWallpaperOpacityPreview = useSliderChange(previewWallpaperOpacity);

        const switchScreenshot = React.useCallback(
            (v: boolean) => {
                if (v) {
                    setScreenShotInterval(1000 * 60 * 5);
                } else {
                    setScreenShotInterval(undefined);
                }

                feedback.notice({
                    kind: 'warning',
                    title: FEEDBACK_MESSAGES.setting.restartToApply,
                    description: FEEDBACK_MESSAGES.setting.screenshotRestart,
                });
            },
            [setScreenShotInterval]
        );

        const switchAutoUpdate = React.useCallback(
            (v: boolean) => {
                setAutoUpdate(v);
            },
            [setAutoUpdate]
        );

        const switchAutoDownload = React.useCallback(
            (v: boolean) => {
                setAutoDownload(v);
            },
            [setAutoDownload]
        );

        /** Rendered under "Updates" in the about pane; see `UpdateCheckState`. */
        const [updateCheck, setUpdateCheck] = useState<UpdateCheckState>({ kind: 'checking' });
        /** The check is running, so the button waits and the row says so. */
        const checkingUpdate = updateCheck.kind === 'checking';
        /**
         * True from the request until its result. Entering the pane again while
         * this is set reuses the running check instead of starting a second
         * one and restarting the timeout.
         */
        const updateCheckInFlight = useRef(false);
        // Everything `onCheckUpdate` registers lives here rather than in its
        // closure, so the cleanup can also run when the settings page closes.
        const checkUpdateRef = useRef<{ timeout?: any; unsubscribers: Array<() => void> }>({
            unsubscribers: [],
        });
        const releaseCheckUpdate = useCallback(() => {
            const current = checkUpdateRef.current;
            clearTimeout(current.timeout);
            current.timeout = undefined;
            for (const unsubscribe of current.unsubscribers) {
                unsubscribe();
            }
            current.unsubscribers = [];
        }, []);

        const onCheckUpdate = useCallback(() => {
            updateCheckInFlight.current = true;
            setUpdateCheck({ kind: 'checking' });
            // The main process answers with one of the three events below; the timeout
            // is only a safety net so the button never gets stuck in loading state.
            // It is deliberately short: the request goes through Electron's network
            // stack, which has no connect timeout of its own, so an unreachable
            // GitHub keeps the promise pending for a long time.
            // Both the listeners and the timeout belong to the page, not to this
            // closure: they are released on a result, on a second click and when
            // the settings page closes (see `releaseCheckUpdate`), so a check
            // still in flight can never leave three listeners behind or update
            // the state on an unmounted component.
            releaseCheckUpdate();
            const onResult = () => {
                updateCheckInFlight.current = false;
                releaseCheckUpdate();
            };
            const onAvailable = (info: UpdateInfoPayload) => {
                setUpdateCheck({ kind: 'available', version: info?.version ?? '' });
                onResult();
            };
            const onNotAvailable = () => {
                setUpdateCheck({ kind: 'latest' });
                onResult();
            };
            const onError = (payload: UpdateErrorPayload) => {
                // A real failure is announced app-wide by `UpdateController`
                // (one persistent notice, keyed) and written to app.log by
                // `AutoUpdater`; the row only has to say the check did not
                // finish. The "not packaged" skip is not a failure, so it gets
                // its own state instead of a red-looking one.
                setUpdateCheck({ kind: payload?.skipped ? 'skipped' : 'failed' });
                onResult();
            };
            const onTimeout = () => {
                // No answer at all: leaving the row on "checking" would read
                // as still in progress for the rest of the visit.
                setUpdateCheck({ kind: 'failed' });
                onResult();
            };
            const current = checkUpdateRef.current;
            current.unsubscribers.push(
                window.api.onUpdateAvailable(onAvailable),
                window.api.onUpdateNotAvailable(onNotAvailable),
                window.api.onUpdateError(onError)
            );
            current.timeout = setTimeout(onTimeout, 10000);
            window.api.checkUpdate();
        }, [releaseCheckUpdate]);

        const setStartOnBoot = React.useCallback(
            (v: boolean) => {
                setStartOnBootAction(v);
                window.api.openAtLogin(v);
            },
            [setStartOnBootAction]
        );

        const setUseHardwareAcceleration = useCallback(
            (v: boolean) => {
                setUseHardwareAccelerationAction(v);
                feedback.notice({
                    kind: 'warning',
                    title: FEEDBACK_MESSAGES.setting.restartToApply,
                    description: FEEDBACK_MESSAGES.setting.hardwareAccelerationRestart,
                });
            },
            [setUseHardwareAccelerationAction]
        );

        // antd's Switch hands the click event to `onChange` as a second
        // argument; the action takes the boolean only.
        const setUnloadOnCloseToTray = useCallback(
            (v: boolean) => {
                setUnloadOnCloseToTrayAction(v);
            },
            [setUnloadOnCloseToTrayAction]
        );

        const setCalendarColor = useCallback(
            (v: string) => {
                setCalendarBaseColor(v);
            },
            [setCalendarBaseColor]
        );

        const onToggleFocusStartWarning = useCallback(
            (v: boolean) => {
                setWarnBeforeFocusStart(v);
            },
            [setWarnBeforeFocusStart]
        );

        const onToggleStopWarning = useCallback(
            (v: boolean) => {
                setWarnBeforeStop(v);
            },
            [setWarnBeforeStop]
        );

        const resetCalendarColor = useCallback(() => {
            setCalendarBaseColor(DEFAULT_CALENDAR_BASE_COLOR);
        }, [setCalendarBaseColor]);

        const onSelectTheme = useCallback(
            (themeId: string) => {
                setThemeId(themeId);
                // Picking a theme explicitly takes over from the OS preference.
                if (followSystemTheme) {
                    setFollowSystemTheme(false);
                }
            },
            [followSystemTheme, setFollowSystemTheme, setThemeId]
        );

        const onToggleFollowSystem = useCallback(
            (follow: boolean) => {
                setFollowSystemTheme(follow);
            },
            [setFollowSystemTheme]
        );

        const onSelectPalette = useCallback(
            (base: 'light' | 'dark', themeId: string) => {
                if (base === 'light') {
                    setLightThemeId(themeId);
                } else {
                    setDarkThemeId(themeId);
                }
                // Selecting a palette applies it and takes over from the OS,
                // matching what picking a mode does.
                onSelectTheme(themeId);
            },
            [onSelectTheme, setLightThemeId, setDarkThemeId]
        );

        const onSelectMode = useCallback(
            (mode: 'system' | 'light' | 'dark') => {
                if (mode === 'system') {
                    onToggleFollowSystem(true);
                    return;
                }
                onSelectTheme(
                    mode === 'light'
                        ? props.lightThemeId || LIGHT_THEME_ID
                        : props.darkThemeId || DARK_THEME_ID
                );
            },
            [onSelectTheme, onToggleFollowSystem, props.darkThemeId, props.lightThemeId]
        );

        const onSelectWallpaper = useCallback(async () => {
            const path = await window.api.selectWallpaper();
            if (path) {
                setWallpaperPath(path);
            }
        }, [setWallpaperPath]);

        const onClearWallpaper = useCallback(() => {
            setWallpaperPath(undefined);
        }, [setWallpaperPath]);

        /**
         * Opens the audio picker for one reminder row. A cancelled dialog
         * leaves the row as it was -- `undefined` is only for an explicit
         * "Reset".
         */
        const chooseSound = useCallback(async (set: (path?: string) => void) => {
            const path = await window.api.selectSound();
            if (path) {
                set(path);
            }
        }, []);

        const onOpenLogDir = useCallback(async () => {
            try {
                await window.api.openLogDir();
            } catch (e) {
                feedback.alert({
                    kind: 'error',
                    title: FEEDBACK_MESSAGES.setting.openLogDirFailed,
                    content: FEEDBACK_MESSAGES.setting.openLogDirFailedDetail(errorText(e)),
                });
            }
        }, []);

        const onOpenDataDir = useCallback(async () => {
            try {
                await window.api.openDataDir();
            } catch (e) {
                feedback.alert({
                    kind: 'error',
                    title: FEEDBACK_MESSAGES.setting.openDataDirFailed,
                    content: FEEDBACK_MESSAGES.setting.openDataDirFailedDetail(errorText(e)),
                });
            }
        }, []);

        /**
         * The scan only reads; the dialog decides what to repair, and the repair
         * command recomputes the affected rows. Keeping the two apart means a
         * pomodoro that finishes while the dialog is open cannot be swept away
         * by a snapshot taken before it existed.
         *
         * The dialog opens at once and shows the scan status itself: no button
         * spinner (a continuous animation repaints the whole transparent window
         * every frame), and the empty result stays in the same dialog instead
         * of becoming a separate toast. A failure closes it and reports through
         * the alert. A scan superseded by a newer click is ignored.
         */
        const scanSeq = useRef(0);
        const onCheckData = useCallback(
            async (logScan = false) => {
                const seq = ++scanSeq.current;
                setReport(undefined);
                setChecking(true);
                setRepairInstantClose(false);
                setRepairOpen(true);
                try {
                    const next = await window.api.scanDataIssues(logScan);
                    if (seq !== scanSeq.current) {
                        return;
                    }
                    setReport(next);
                } catch (e) {
                    if (seq !== scanSeq.current) {
                        return;
                    }
                    setRepairOpen(false);
                    feedback.alert({
                        kind: 'error',
                        title: FEEDBACK_MESSAGES.setting.dataCheckFailed,
                        content: FEEDBACK_MESSAGES.setting.dataCheckFailedDetail(errorText(e)),
                        actions: <OpenLogFolderButton onClick={onOpenLogDir} />,
                    });
                } finally {
                    if (seq === scanSeq.current) {
                        setChecking(false);
                    }
                }
            },
            [onOpenLogDir]
        );

        /**
         * A restore or a partial repair changes the set, so the dialog asks for
         * a fresh scan instead of trying to patch its own copy. It runs through
         * the same `checking` state as a first scan: the dialog stays open
         * until it answers. A failure here is not worth a second dialog: the
         * repair already reported its own, so the previous report stays.
         */
        const rescanData = useCallback(async () => {
            const seq = ++scanSeq.current;
            setChecking(true);
            try {
                const next = await window.api.scanDataIssues();
                if (seq === scanSeq.current) {
                    setReport(next);
                }
            } catch {
                // Keep the previous report; the dialog still shows what it had.
            } finally {
                if (seq === scanSeq.current) {
                    setChecking(false);
                }
            }
        }, []);

        /**
         * A repair can align pomodoros to their card's board. Those sessions and
         * the target boards' totals live outside the kanban slices, so the data
         * store has to be re-read the way an import does.
         */
        const applyRepairAndRefresh = useCallback(
            (result: DataRepairResult) => {
                applyRepair(result);
                if (result.fixedBoardSessions > 0) {
                    void reloadDataStore();
                }
            },
            [applyRepair, reloadDataStore]
        );

        /**
         * Both destructive flows share this: the dialog tells the user what
         * happens, and the work runs behind its OK button. The promise returned
         * by `onOk` keeps the dialog open with a spinner until the command
         * finishes, then the store is re-read instead of restarting the app.
         */
        const onDeleteConfirm = useCallback(() => {
            feedback.confirm({
                kind: 'error',
                title: FEEDBACK_MESSAGES.setting.deleteAllConfirm,
                content: FEEDBACK_MESSAGES.setting.deleteAllNote,
                okText: t('common.delete'),
                onOk: async () => {
                    try {
                        await deleteAllUserData();
                    } catch (e) {
                        // Resolving keeps the dialog from rejecting into a
                        // global `unhandledrejection`, which would be logged as
                        // a crash it never was.
                        feedback.alert({
                            kind: 'error',
                            title: FEEDBACK_MESSAGES.setting.deleteFailed,
                            content: FEEDBACK_MESSAGES.setting.deleteFailedDetail(errorText(e)),
                            actions: <OpenLogFolderButton onClick={onOpenLogDir} />,
                        });
                        return;
                    }

                    await reloadDataStore();
                    feedback.toast({
                        kind: 'success',
                        content: FEEDBACK_MESSAGES.setting.deleteDone,
                    });
                },
            });
        }, [onOpenLogDir, reloadDataStore, t]);

        /**
         * Restoring the defaults also clears the custom theme, the wallpaper
         * and the distracting-app list, which the button label cannot convey --
         * "settings" reads as switches and sliders. The confirmation spells
         * those out before anything is touched.
         */
        const onResetConfirm = useCallback(() => {
            feedback.confirm({
                kind: 'warning',
                title: t('settings.reset.confirmTitle'),
                content: t('settings.reset.confirmContent'),
                okText: t('common.reset'),
                onOk: async () => {
                    await resetSettings();
                    feedback.toast({ kind: 'success', content: t('settings.reset.done') });
                },
            });
        }, [resetSettings, t]);

        /**
         * Reports a refused file: every problem the validator found, each with
         * the path it sits at, so the user can open the file and fix exactly
         * those spots.
         *
         * A dialog rather than a toast, because a list of problems is too long
         * to read in three seconds and the import did not happen -- the user
         * has to acknowledge that before trying again.
         */
        const showImportIssues = useCallback(
            (issues: { path: string; message: string }[]) => {
                feedback.alert({
                    kind: 'error',
                    title: FEEDBACK_MESSAGES.setting.importInvalidTitle,
                    content: (
                        <IssueReport
                            intro={FEEDBACK_MESSAGES.setting.importInvalidIntro}
                            items={issues}
                            footer={FEEDBACK_MESSAGES.setting.importIssuesLogged}
                        />
                    ),
                    okText: t('common.ok'),
                    actions: <OpenLogFolderButton onClick={onOpenLogDir} />,
                });
            },
            [onOpenLogDir, t]
        );

        const finishImported = useCallback(
            async (
                result: Extract<ImportResult, { status: 'imported' }>,
                doneMessage: string,
                operation: 'import' | 'merge'
            ) => {
                // The operation wrote straight to the database, so the store has to be
                // re-read; there is nothing to restart for.
                await reloadDataStore();
                const { counts } = result.summary;
                const hasResult =
                    counts.detachedCards +
                        counts.orphanCards +
                        counts.orphanLists +
                        counts.deadMoves +
                        counts.danglingBoardLists +
                        counts.danglingListCards +
                        counts.danglingCardSessions +
                        counts.boardless +
                        counts.unassigned +
                        counts.invalidBoardFixable +
                        counts.invalidBoardBlocked +
                        counts.appHoursOver +
                        counts.appHoursUnder +
                        counts.rehomed >
                    0;
                if (hasResult) {
                    setImportSummary(result.summary);
                    setImportReportOperation(operation);
                    setImportReportInstantClose(false);
                    setImportReportOpen(true);
                    return;
                }
                feedback.toast({ kind: 'success', content: doneMessage });
            },
            [reloadDataStore]
        );

        /**
         * 导入数据 = 用文件替换当前全部数据；合法性校验和写入都在主进程完成。
         */
        const onImportClick = useCallback(async () => {
            const closeBusy = feedback.busy({
                title: FEEDBACK_MESSAGES.setting.importing,
                description: FEEDBACK_MESSAGES.setting.busyHint,
            });
            let result: ImportResult;
            try {
                result = await onImportData();
            } catch (e) {
                closeBusy();
                feedback.alert({
                    kind: 'error',
                    title: FEEDBACK_MESSAGES.setting.importFailed,
                    content: (
                        <>
                            {FEEDBACK_MESSAGES.setting.importFailedDetail(errorText(e))}
                            <br />
                            {FEEDBACK_MESSAGES.setting.importFailedHint}
                        </>
                    ),
                    actions: <OpenLogFolderButton onClick={onOpenLogDir} />,
                });
                return;
            }

            closeBusy();
            if (result.status === 'cancelled') {
                return;
            }
            if (result.status === 'invalid') {
                showImportIssues(result.issues);
                return;
            }
            await finishImported(result, FEEDBACK_MESSAGES.setting.importDone, 'import');
        }, [finishImported, onOpenLogDir, showImportIssues]);

        const onMergeCancel = useCallback(() => {
            const current = mergePreview;
            setMergeOpen(false);
            setMergePreview(undefined);
            if (current) {
                void onCancelMergeData({ token: current.token }).catch(() => undefined);
            }
        }, [mergePreview]);

        const onMergeConfirm = useCallback(
            async (choices: MergeChoices, token: string) => {
                const closeBusy = feedback.busy({
                    title: FEEDBACK_MESSAGES.setting.merging,
                    description: FEEDBACK_MESSAGES.setting.busyHint,
                });
                let result: ImportResult;
                try {
                    result = await onApplyMergeData({ token, choices });
                } catch (e) {
                    closeBusy();
                    feedback.alert({
                        kind: 'error',
                        title: FEEDBACK_MESSAGES.setting.mergeFailed,
                        content: (
                            <>
                                {FEEDBACK_MESSAGES.setting.mergeFailedDetail(errorText(e))}
                                <br />
                                {FEEDBACK_MESSAGES.setting.importFailedHint}
                            </>
                        ),
                        actions: <OpenLogFolderButton onClick={onOpenLogDir} />,
                    });
                    return;
                }
                closeBusy();
                if (result.status === 'invalid') {
                    setMergeOpen(false);
                    setMergePreview(undefined);
                    showImportIssues(result.issues);
                    return;
                }
                if (result.status === 'cancelled') {
                    return;
                }
                setMergeOpen(false);
                setMergePreview(undefined);
                await finishImported(result, FEEDBACK_MESSAGES.setting.mergeDone, 'merge');
            },
            [finishImported, onOpenLogDir, showImportIssues]
        );

        /**
         * 合并数据先读文件并计算冲突预览，不写库；有冲突时由用户在冲突弹窗确认，
         * 无冲突时跳过弹窗，直接按默认选择（并入导入文件独有的数据组）写库。
         */
        const onMergeClick = useCallback(async () => {
            const closeBusy = feedback.busy({
                title: FEEDBACK_MESSAGES.setting.merging,
                description: FEEDBACK_MESSAGES.setting.busyHint,
            });
            let result: PreviewMergeResult;
            try {
                result = await onPreviewMergeData();
            } catch (e) {
                closeBusy();
                feedback.alert({
                    kind: 'error',
                    title: FEEDBACK_MESSAGES.setting.mergeFailed,
                    content: (
                        <>
                            {FEEDBACK_MESSAGES.setting.mergeFailedDetail(errorText(e))}
                            <br />
                            {FEEDBACK_MESSAGES.setting.importFailedHint}
                        </>
                    ),
                    actions: <OpenLogFolderButton onClick={onOpenLogDir} />,
                });
                return;
            }
            closeBusy();
            if (result.status === 'cancelled') {
                return;
            }
            if (result.status === 'invalid') {
                showImportIssues(result.issues);
                return;
            }
            if (result.preview.conflicts.length === 0) {
                const choices: MergeChoices = {};
                for (const group of result.preview.optional) {
                    choices[group.id] = group.defaultChoice;
                }
                await onMergeConfirm(choices, result.token);
                return;
            }
            setMergePreview({ token: result.token, preview: result.preview });
            setMergeOpen(true);
        }, [onMergeConfirm, onOpenLogDir, showImportIssues]);

        const onExportClick = useCallback(async () => {
            const closeBusy = feedback.busy({
                title: FEEDBACK_MESSAGES.setting.exporting,
                description: FEEDBACK_MESSAGES.setting.busyHint,
            });
            let result: ExportResult;
            try {
                result = await onExportData();
            } catch (e) {
                closeBusy();
                feedback.alert({
                    kind: 'error',
                    title: FEEDBACK_MESSAGES.setting.exportFailed,
                    content: FEEDBACK_MESSAGES.setting.exportFailedDetail(errorText(e)),
                });
                return;
            }

            closeBusy();
            if (result.status === 'written') {
                feedback.toast({
                    kind: 'success',
                    // The file name carries the export time, so naming it is
                    // also the receipt of *when* the data was taken.
                    content: FEEDBACK_MESSAGES.setting.exportDone(fileNameOf(result.filePath)),
                });
            }
        }, []);

        // Both operations are destructive/irreversible enough to deserve the
        // blocking dialog instead of an in place popover: the user gets the
        // consequence spelled out in the title of the confirmation.
        const onImportConfirm = useCallback(() => {
            feedback.confirm({
                kind: 'warning',
                title: FEEDBACK_MESSAGES.setting.importConfirm,
                content: FEEDBACK_MESSAGES.setting.importConfirmNote,
                okText: t('common.import'),
                onOk: () => {
                    onImportClick();
                },
            });
        }, [onImportClick, t]);

        const [section, setSection] = useState<SectionId>(DEFAULT_SECTION);
        /** The in-app "What's new" dialog; its content comes from the cache. */
        const [notesOpen, setNotesOpen] = useState(false);
        /*
         * Opening the about pane is a request to see the version, so it checks
         * by itself -- the auto-check switch only governs the background check
         * at startup. A check already running is reused: leaving the pane and
         * coming back must not start a second request or restart its timeout.
         */
        useEffect(() => {
            if (section === 'about' && !updateCheckInFlight.current) {
                onCheckUpdate();
            }
        }, [section, onCheckUpdate]);

        // A check still in flight when the settings page closes has to be released.
        useEffect(() => releaseCheckUpdate, [releaseCheckUpdate]);

        /** The status line of the about pane's "Updates" row. */
        const updateCheckText =
            updateCheck.kind === 'checking'
                ? t('settings.about.updateChecking')
                : updateCheck.kind === 'latest'
                  ? t('settings.about.updateLatest')
                  : updateCheck.kind === 'available'
                    ? t('settings.about.updateAvailable', updateCheck.version)
                    : updateCheck.kind === 'skipped'
                      ? t('settings.about.updateSkipped')
                      : t('settings.about.updateFailed');

        // Packaged builds do not offer screenshot capture; see
        // `screenshotSupport.ts` for why and for how the stored value is
        // dropped on load.
        const screenshotAvailable = isScreenshotAvailable(window.api?.isPackaged);

        const renderThemeOptions = (base: 'light' | 'dark') => {
            const selectedId = normalizeThemeId(
                base === 'light' ? props.lightThemeId : props.darkThemeId
            );
            return BUILTIN_THEMES.filter((theme) => theme.tokens.base === base).map((theme) => {
                const active = selectedId === theme.id;
                return (
                    <ThemeOption
                        key={theme.id}
                        type="button"
                        $active={active}
                        aria-pressed={active}
                        aria-label={t('settings.appearance.switchToTheme', theme.name)}
                        onClick={() => onSelectPalette(base, theme.id)}
                    >
                        <ThemePreviewMock tokens={theme.tokens} />
                        <ThemeLabel>{theme.name}</ThemeLabel>
                    </ThemeOption>
                );
            });
        };

        return (
            <Container>
                <SettingNav active={section} onChange={setSection} />
                <Pane>
                    <SettingsContent $center={section === 'about'}>
                        {section === 'timer' && (
                            <>
                                <SettingsSection>
                                    <GroupTitle>{t('settings.group.durations')}</GroupTitle>
                                    <Card>
                                        <SliderRow
                                            title={t('settings.timer.focusDuration')}
                                            control={
                                                <PreviewSlider
                                                    ariaLabel={t('settings.timer.focusDuration')}
                                                    marks={focusMarks}
                                                    step={1}
                                                    min={
                                                        process.env.NODE_ENV === 'production'
                                                            ? 15
                                                            : 2
                                                    }
                                                    max={90}
                                                    value={props.focusDuration / 60}
                                                    formatValue={formatMinutes}
                                                    editUnit="min"
                                                    onCommit={onChangeFocus}
                                                />
                                            }
                                        />
                                        <SliderRow
                                            title={t('settings.timer.shortBreak')}
                                            control={
                                                <PreviewSlider
                                                    ariaLabel={t('settings.timer.shortBreak')}
                                                    marks={restMarks}
                                                    step={1}
                                                    min={1}
                                                    max={90}
                                                    value={props.restDuration / 60}
                                                    formatValue={formatMinutes}
                                                    editUnit="min"
                                                    onCommit={onChangeRest}
                                                />
                                            }
                                        />
                                        <SliderRow
                                            title={t('settings.timer.longBreak')}
                                            control={
                                                <PreviewSlider
                                                    ariaLabel={t('settings.timer.longBreak')}
                                                    marks={longBreakMarks}
                                                    step={1}
                                                    min={1}
                                                    max={90}
                                                    value={props.longBreakDuration / 60}
                                                    formatValue={formatMinutes}
                                                    editUnit="min"
                                                    onCommit={onChangeLongBreak}
                                                />
                                            }
                                        />
                                        <SliderRow
                                            title={t('settings.timer.minFinish')}
                                            control={
                                                <PreviewSlider
                                                    ariaLabel={t('settings.timer.minFinish')}
                                                    step={1}
                                                    min={0}
                                                    max={minFinishMaxMinutes}
                                                    value={
                                                        Math.min(
                                                            props.minFinishDuration,
                                                            props.focusDuration
                                                        ) / 60
                                                    }
                                                    formatValue={formatMinutes}
                                                    editUnit="min"
                                                    onCommit={onChangeMinFinish}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.group.auto')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.timer.autoStartFocus')}
                                            description={t('settings.timer.autoStartFocusHint')}
                                            control={
                                                <SettingSwitch
                                                    checked={props.autoStartWork}
                                                    onChange={(value) =>
                                                        props.setAutoStartWork(value)
                                                    }
                                                    label={t('settings.timer.autoStartFocus')}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.timer.autoStartBreak')}
                                            description={t('settings.timer.autoStartBreakHint')}
                                            control={
                                                <SettingSwitch
                                                    checked={props.autoStartBreak}
                                                    onChange={(value) =>
                                                        props.setAutoStartBreak(value)
                                                    }
                                                    label={t('settings.timer.autoStartBreak')}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.group.focus')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.timer.distracting')}
                                            control={
                                                <DistractingListModalButton
                                                    label={t('settings.timer.configure')}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>
                            </>
                        )}

                        {section === 'appearance' && (
                            <>
                                <SettingsSection>
                                    <GroupTitle>{t('settings.appearance.theme')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.appearance.mode')}
                                            control={
                                                <Segmented<'system' | 'light' | 'dark'>
                                                    ariaLabel={t('settings.appearance.mode')}
                                                    value={
                                                        props.followSystemTheme
                                                            ? 'system'
                                                            : themeBaseOf(props.themeId)
                                                    }
                                                    options={[
                                                        {
                                                            value: 'system',
                                                            label: t(
                                                                'settings.appearance.followSystem'
                                                            ),
                                                        },
                                                        {
                                                            value: 'light',
                                                            label: t('theme.light'),
                                                        },
                                                        {
                                                            value: 'dark',
                                                            label: t('theme.dark'),
                                                        },
                                                    ]}
                                                    onChange={onSelectMode}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.appearance.lightTheme')}
                                            wide
                                            control={
                                                <ThemeOptions>
                                                    {renderThemeOptions('light')}
                                                </ThemeOptions>
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.appearance.darkTheme')}
                                            wide
                                            control={
                                                <ThemeOptions>
                                                    {renderThemeOptions('dark')}
                                                </ThemeOptions>
                                            }
                                        />
                                        {props.customThemes && props.customThemes.length > 0 && (
                                            <SettingsRow
                                                title={t('settings.appearance.customTheme')}
                                                wide
                                                control={
                                                    <ThemeOptions>
                                                        {props.customThemes.map(
                                                            (theme: ThemeDefinition) => {
                                                                const label = theme.name;
                                                                const active =
                                                                    !props.followSystemTheme &&
                                                                    props.themeId === theme.id;
                                                                return (
                                                                    <ThemeOption
                                                                        key={theme.id}
                                                                        type="button"
                                                                        $active={active}
                                                                        aria-pressed={active}
                                                                        aria-label={t(
                                                                            'settings.appearance.switchToTheme',
                                                                            label
                                                                        )}
                                                                        onClick={() =>
                                                                            onSelectTheme(theme.id)
                                                                        }
                                                                    >
                                                                        <ThemePreviewMock
                                                                            tokens={theme.tokens}
                                                                        />
                                                                        <ThemeLabel>
                                                                            {label}
                                                                        </ThemeLabel>
                                                                    </ThemeOption>
                                                                );
                                                            }
                                                        )}
                                                    </ThemeOptions>
                                                }
                                            />
                                        )}
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.group.transparency')}</GroupTitle>
                                    <Card>
                                        <SliderRow
                                            title={t('settings.appearance.contentOpacity')}
                                            description={t(
                                                'settings.appearance.contentOpacityHint'
                                            )}
                                            control={
                                                <PreviewSlider
                                                    ariaLabel={t(
                                                        'settings.appearance.contentOpacity'
                                                    )}
                                                    marks={opacityMarks}
                                                    min={10}
                                                    max={100}
                                                    step={5}
                                                    value={Math.round(props.contentOpacity * 100)}
                                                    formatValue={formatPercent}
                                                    editUnit="%"
                                                    onPreview={queueContentOpacityPreview}
                                                    onCommit={commitContentOpacity}
                                                />
                                            }
                                        />
                                        <SliderRow
                                            title={t('settings.appearance.backgroundOpacity')}
                                            description={t(
                                                'settings.appearance.backgroundOpacityHint'
                                            )}
                                            control={
                                                <PreviewSlider
                                                    ariaLabel={t(
                                                        'settings.appearance.backgroundOpacity'
                                                    )}
                                                    marks={themeBackgroundOpacityMarks}
                                                    min={10}
                                                    max={100}
                                                    step={5}
                                                    value={Math.round(
                                                        props.themeBackgroundOpacity * 100
                                                    )}
                                                    formatValue={formatPercent}
                                                    editUnit="%"
                                                    onPreview={queueThemeBackgroundOpacityPreview}
                                                    onCommit={commitThemeBackgroundOpacity}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.group.background')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.appearance.wallpaper')}
                                            description={
                                                props.wallpaperPath
                                                    ? fileNameOf(props.wallpaperPath)
                                                    : undefined
                                            }
                                            control={
                                                <>
                                                    <Button
                                                        size="small"
                                                        onClick={onSelectWallpaper}
                                                    >
                                                        {t('common.choose')}
                                                    </Button>
                                                    {props.wallpaperPath && (
                                                        <Button
                                                            size="small"
                                                            onClick={onClearWallpaper}
                                                        >
                                                            {t('common.clear')}
                                                        </Button>
                                                    )}
                                                </>
                                            }
                                        />
                                        <SliderRow
                                            title={t('settings.appearance.wallpaperOpacity')}
                                            control={
                                                <PreviewSlider
                                                    ariaLabel={t(
                                                        'settings.appearance.wallpaperOpacity'
                                                    )}
                                                    marks={wallpaperOpacityMarks}
                                                    min={10}
                                                    max={100}
                                                    step={5}
                                                    value={Math.round(props.wallpaperOpacity * 100)}
                                                    formatValue={formatPercent}
                                                    editUnit="%"
                                                    onPreview={queueWallpaperOpacityPreview}
                                                    onCommit={commitWallpaperOpacity}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.group.calendar')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.appearance.calendarBaseColor')}
                                            description={t(
                                                'settings.appearance.calendarBaseColorHint'
                                            )}
                                            control={
                                                <>
                                                    <ColorPicker
                                                        value={props.calendarBaseColor}
                                                        format="hex"
                                                        disabledAlpha
                                                        disabledFormat
                                                        destroyOnHidden
                                                        getPopupContainer={getPopupContainer}
                                                        onChangeComplete={(value) =>
                                                            setCalendarColor(
                                                                value.toHexString().toLowerCase()
                                                            )
                                                        }
                                                        panelRender={(panel) => (
                                                            <AutoFocusPanel>{panel}</AutoFocusPanel>
                                                        )}
                                                    >
                                                        <ColorSwatch
                                                            type="button"
                                                            $color={props.calendarBaseColor}
                                                            aria-label={t(
                                                                'settings.appearance.calendarBaseColor'
                                                            )}
                                                        />
                                                    </ColorPicker>
                                                    <Button
                                                        size="small"
                                                        onClick={resetCalendarColor}
                                                    >
                                                        {t('common.reset')}
                                                    </Button>
                                                </>
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.appearance.chartUsesBoardColors')}
                                            description={t(
                                                'settings.appearance.chartUsesBoardColorsHint'
                                            )}
                                            control={
                                                <SettingSwitch
                                                    checked={props.chartUsesBoardColors}
                                                    onChange={(value) =>
                                                        setChartUsesBoardColors(value)
                                                    }
                                                    label={t(
                                                        'settings.appearance.chartUsesBoardColors'
                                                    )}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>
                            </>
                        )}

                        {section === 'notification' && (
                            <>
                                <SettingsSection>
                                    <GroupTitle>{t('settings.group.alerts')}</GroupTitle>
                                    <Card>
                                        {screenshotAvailable && (
                                            <SettingsRow
                                                title={t('settings.notification.screenshot')}
                                                description={t(
                                                    'settings.notification.screenshotHint'
                                                )}
                                                control={
                                                    <SettingSwitch
                                                        checked={!!props.screenShotInterval}
                                                        onChange={switchScreenshot}
                                                        label={t(
                                                            'settings.notification.screenshot'
                                                        )}
                                                    />
                                                }
                                            />
                                        )}
                                        <SettingsRow
                                            title={t('settings.notification.focusStartWarning')}
                                            description={t(
                                                'settings.notification.focusStartWarningHint'
                                            )}
                                            control={
                                                <SettingSwitch
                                                    checked={props.warnBeforeFocusStart}
                                                    onChange={onToggleFocusStartWarning}
                                                    label={t(
                                                        'settings.notification.focusStartWarning'
                                                    )}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.notification.stopWarning')}
                                            description={t('settings.notification.stopWarningHint')}
                                            control={
                                                <SettingSwitch
                                                    checked={props.warnBeforeStop}
                                                    onChange={onToggleStopWarning}
                                                    label={t('settings.notification.stopWarning')}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.notification.audio')}</GroupTitle>
                                    <Card>
                                        <SoundOption
                                            label={t('settings.notification.focusSound')}
                                            path={props.workSoundPath}
                                            enabled={props.workSoundEnabled}
                                            volume={props.soundVolume}
                                            onToggle={props.setWorkSoundEnabled}
                                            onSelect={() => chooseSound(props.setWorkSoundPath)}
                                            onRestore={() => props.setWorkSoundPath(undefined)}
                                        />
                                        <SoundOption
                                            label={t('settings.notification.shortBreakSound')}
                                            path={props.shortBreakSoundPath}
                                            enabled={props.shortBreakSoundEnabled}
                                            volume={props.soundVolume}
                                            onToggle={props.setShortBreakSoundEnabled}
                                            onSelect={() =>
                                                chooseSound(props.setShortBreakSoundPath)
                                            }
                                            onRestore={() =>
                                                props.setShortBreakSoundPath(undefined)
                                            }
                                        />
                                        <SoundOption
                                            label={t('settings.notification.longBreakSound')}
                                            path={props.longBreakSoundPath}
                                            enabled={props.longBreakSoundEnabled}
                                            volume={props.soundVolume}
                                            onToggle={props.setLongBreakSoundEnabled}
                                            onSelect={() =>
                                                chooseSound(props.setLongBreakSoundPath)
                                            }
                                            onRestore={() => props.setLongBreakSoundPath(undefined)}
                                        />
                                        <SliderRow
                                            title={t('settings.notification.volume')}
                                            control={
                                                <PreviewSlider
                                                    ariaLabel={t('settings.notification.volume')}
                                                    min={0}
                                                    max={100}
                                                    step={1}
                                                    value={Math.round(props.soundVolume * 100)}
                                                    marks={volumeMarks}
                                                    formatValue={formatPercent}
                                                    editUnit="%"
                                                    onCommit={(v) => props.setSoundVolume(v / 100)}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.notification.desktop')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.notification.desktopNotification')}
                                            description={t(
                                                'settings.notification.desktopNotificationHint'
                                            )}
                                            control={
                                                <SettingSwitch
                                                    checked={props.desktopNotification}
                                                    onChange={(value) =>
                                                        props.setDesktopNotification(value)
                                                    }
                                                    label={t(
                                                        'settings.notification.desktopNotification'
                                                    )}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t(
                                                'settings.notification.returnToTimerOnSessionEnd'
                                            )}
                                            description={t(
                                                'settings.notification.returnToTimerOnSessionEndHint'
                                            )}
                                            control={
                                                <SettingSwitch
                                                    checked={props.returnToTimerOnSessionEnd}
                                                    onChange={(value) =>
                                                        props.setReturnToTimerOnSessionEnd(value)
                                                    }
                                                    label={t(
                                                        'settings.notification.returnToTimerOnSessionEnd'
                                                    )}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t(
                                                'settings.notification.openWindowOnSessionEnd'
                                            )}
                                            description={t(
                                                'settings.notification.openWindowOnSessionEndHint'
                                            )}
                                            control={
                                                <SettingSwitch
                                                    checked={props.openWindowOnSessionEnd}
                                                    onChange={(value) =>
                                                        props.setOpenWindowOnSessionEnd(value)
                                                    }
                                                    label={t(
                                                        'settings.notification.openWindowOnSessionEnd'
                                                    )}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>
                            </>
                        )}

                        {section === 'shortcuts' && (
                            <>
                                <SettingsSection>
                                    <GroupTitle>{t('settings.shortcuts.title')}</GroupTitle>
                                    <GroupNote>{t('settings.shortcuts.disclaimer')}</GroupNote>
                                </SettingsSection>
                                {SHORTCUTS.map((group) => (
                                    <SettingsSection key={group.groupKey}>
                                        <ShortcutHeading>{t(group.groupKey)}</ShortcutHeading>
                                        <Card>
                                            {group.entries.map((entry) => (
                                                <ShortcutRow key={entry.keys}>
                                                    <ShortcutKeys>
                                                        <KeyBadge>{entry.keys}</KeyBadge>
                                                    </ShortcutKeys>
                                                    <span>{t(entry.descriptionKey)}</span>
                                                </ShortcutRow>
                                            ))}
                                        </Card>
                                    </SettingsSection>
                                ))}
                            </>
                        )}

                        {section === 'system' && (
                            <>
                                <SettingsSection>
                                    <GroupTitle>{t('settings.group.general')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.system.language')}
                                            description={t('settings.system.languageHint')}
                                            control={
                                                <Segmented<LanguagePreference>
                                                    ariaLabel={t('settings.system.language')}
                                                    value={props.language}
                                                    options={LANGUAGE_OPTIONS.map((option) => ({
                                                        value: option.value,
                                                        label: t(option.labelKey),
                                                    }))}
                                                    onChange={props.setLanguage}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.group.startupWindow')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.system.startOnBoot')}
                                            control={
                                                <SettingSwitch
                                                    checked={props.startOnBoot}
                                                    onChange={setStartOnBoot}
                                                    label={t('settings.system.startOnBoot')}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.system.compactAlwaysOnTop')}
                                            control={
                                                <SettingSwitch
                                                    checked={props.compactAlwaysOnTop}
                                                    onChange={props.setCompactAlwaysOnTop}
                                                    label={t('settings.system.compactAlwaysOnTop')}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.system.hardwareAcceleration')}
                                            description={t(
                                                'settings.system.hardwareAccelerationHint'
                                            )}
                                            control={
                                                <SettingSwitch
                                                    checked={props.useHardwareAcceleration}
                                                    onChange={setUseHardwareAcceleration}
                                                    label={t(
                                                        'settings.system.hardwareAcceleration'
                                                    )}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.system.unloadOnCloseToTray')}
                                            description={t(
                                                'settings.system.unloadOnCloseToTrayHint'
                                            )}
                                            control={
                                                <SettingSwitch
                                                    checked={props.unloadOnCloseToTray}
                                                    onChange={setUnloadOnCloseToTray}
                                                    label={t('settings.system.unloadOnCloseToTray')}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.system.update')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.system.autoUpdate')}
                                            description={t('settings.system.autoUpdateHint')}
                                            control={
                                                <SettingSwitch
                                                    checked={props.autoUpdate}
                                                    onChange={switchAutoUpdate}
                                                    label={t('settings.system.autoUpdate')}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.system.autoDownload')}
                                            description={t('settings.system.autoDownloadHint')}
                                            control={
                                                <SettingSwitch
                                                    checked={props.autoDownload}
                                                    onChange={switchAutoDownload}
                                                    label={t('settings.system.autoDownload')}
                                                    // Without the check there is nothing to
                                                    // download; letting the switch stand on
                                                    // its own would promise a background
                                                    // download that never starts.
                                                    disabled={!props.autoUpdate}
                                                />
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.system.logging')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            title={t('settings.system.logLevel')}
                                            description={t('settings.system.logLevelHint')}
                                            control={
                                                <Segmented<LogLevel>
                                                    ariaLabel={t('settings.system.logLevel')}
                                                    value={props.logLevel}
                                                    options={LOG_LEVEL_OPTIONS.map((option) => ({
                                                        value: option.value,
                                                        label: t(option.labelKey),
                                                    }))}
                                                    onChange={props.setLogLevel}
                                                />
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.system.logFolder')}
                                            description={t('settings.system.logFolderHint')}
                                            control={
                                                <Button size="small" onClick={onOpenLogDir}>
                                                    {t('settings.system.openLogFolder')}
                                                </Button>
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.system.dataManagement')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            wide
                                            title={t('settings.system.dataBackup')}
                                            description={t('settings.system.dataManagementHint')}
                                            control={
                                                <ControlCluster>
                                                    <Button size="small" onClick={onOpenDataDir}>
                                                        {t('settings.system.openDataFolder')}
                                                    </Button>
                                                    <Button size="small" onClick={onExportClick}>
                                                        {t('settings.system.exportData')}
                                                    </Button>
                                                    <Button size="small" onClick={onImportConfirm}>
                                                        {t('settings.system.importData')}
                                                    </Button>
                                                    <Button size="small" onClick={onMergeClick}>
                                                        {t('settings.system.mergeData')}
                                                    </Button>
                                                </ControlCluster>
                                            }
                                        />
                                        <SettingsRow
                                            title={t('settings.system.dataRepair')}
                                            description={t('settings.system.dataRepairHint')}
                                            control={
                                                <ControlCluster>
                                                    <Button
                                                        size="small"
                                                        onClick={() => {
                                                            void onCheckData(true);
                                                        }}
                                                    >
                                                        {t('settings.system.checkData')}
                                                    </Button>
                                                    <Button
                                                        size="small"
                                                        onClick={() => {
                                                            setHoursLogScan(true);
                                                            setHoursOpen(true);
                                                        }}
                                                    >
                                                        {t('appHours.button')}
                                                    </Button>
                                                </ControlCluster>
                                            }
                                        />
                                        <SettingsRow
                                            description={t('settings.system.deleteAllHint')}
                                            control={
                                                <Button
                                                    size="small"
                                                    danger={true}
                                                    onClick={onDeleteConfirm}
                                                >
                                                    {t('settings.system.deleteAllData')}
                                                </Button>
                                            }
                                        />
                                    </Card>
                                </SettingsSection>

                                <SettingsSection>
                                    <GroupTitle>{t('settings.reset.group')}</GroupTitle>
                                    <Card>
                                        <SettingsRow
                                            description={t('settings.reset.hint')}
                                            control={
                                                <Button
                                                    size="small"
                                                    danger
                                                    onClick={onResetConfirm}
                                                >
                                                    {t('settings.reset.button')}
                                                </Button>
                                            }
                                        />
                                    </Card>
                                </SettingsSection>
                            </>
                        )}

                        {section === 'about' && (
                            <AboutWrap>
                                <Card>
                                    <AboutHero>
                                        <AppIcon src={appIcon} alt="" aria-hidden="true" />
                                        <AboutName>{t('app.title')}</AboutName>
                                        <AboutVersion>
                                            {t('settings.about.version', pkg.version)}
                                        </AboutVersion>
                                        <AboutHint>{t('settings.about.hint')}</AboutHint>
                                        <GithubButton
                                            type="button"
                                            aria-label={t('settings.about.github')}
                                            onClick={openGithubPage}
                                        >
                                            <GithubOutlined aria-hidden="true" />
                                        </GithubButton>
                                    </AboutHero>
                                    <SettingsRow
                                        title={t('settings.about.updates')}
                                        description={updateCheckText}
                                        control={
                                            <Button
                                                size="small"
                                                disabled={checkingUpdate}
                                                onClick={onCheckUpdate}
                                            >
                                                {t('settings.system.checkUpdate')}
                                            </Button>
                                        }
                                    />
                                    <LinkRow
                                        title={t('settings.about.whatsNew')}
                                        external={false}
                                        onClick={() => setNotesOpen(true)}
                                    />
                                    <LinkRow
                                        title={t('settings.about.releaseNotes')}
                                        onClick={openReleasesPage}
                                    />
                                    <LinkRow
                                        title={t('settings.about.feedback')}
                                        onClick={openIssuePage}
                                    />
                                    <LinkRow
                                        title={t('settings.about.license')}
                                        value={t('settings.about.licenseName')}
                                        onClick={openLicensePage}
                                    />
                                </Card>
                                <UpdateNotesDialog
                                    open={notesOpen}
                                    onClose={() => setNotesOpen(false)}
                                />
                            </AboutWrap>
                        )}
                    </SettingsContent>
                </Pane>
                <DataRepairDialog
                    open={repairOpen}
                    loading={checking}
                    report={report ?? EMPTY_DATA_REPORT}
                    onClose={() => setRepairOpen(false)}
                    onRescan={rescanData}
                    applyRepair={applyRepairAndRefresh}
                    instant={repairInstantClose}
                    onOpenAppHours={() => {
                        setRepairInstantClose(true);
                        setRepairOpen(false);
                        setHoursLogScan(false);
                        setHoursOpen(true);
                    }}
                />
                <AppHoursCalibrationDialog
                    open={hoursOpen}
                    logScan={hoursLogScan}
                    onClose={() => setHoursOpen(false)}
                    onRepaired={() => {
                        void reloadDataStore();
                    }}
                />
                <MergeConflictDialog
                    open={mergeOpen}
                    token={mergePreview?.token}
                    preview={mergePreview?.preview}
                    onCancel={onMergeCancel}
                    onConfirm={onMergeConfirm}
                />
                <ImportReportDialog
                    open={importReportOpen}
                    instant={importReportInstantClose}
                    summary={importSummary}
                    operation={importReportOperation}
                    onClose={() => setImportReportOpen(false)}
                    onOpenLogDir={onOpenLogDir}
                    onCheckData={() => {
                        setImportReportInstantClose(true);
                        setImportReportOpen(false);
                        onCheckData();
                    }}
                />
            </Container>
        );
    },
    (prevProps, nextProps) => {
        return isShallowEqualByKeys(prevProps, nextProps, settingUiStates);
    }
);

async function onExportData(): Promise<ExportResult> {
    // The databases live in the main process; refreshing first makes sure the
    // export sees what the app just wrote instead of a cached copy.
    await refreshDbs();
    return await window.api.exportData();
}

async function onImportData(): Promise<ImportResult> {
    await refreshDbs();
    return await window.api.importData();
}

async function onPreviewMergeData(): Promise<PreviewMergeResult> {
    await refreshDbs();
    return await window.api.previewMergeData();
}

async function onApplyMergeData(payload: ApplyMergePayload): Promise<ImportResult> {
    await refreshDbs();
    return await window.api.applyMergeData(payload);
}

async function onCancelMergeData(payload: { token: string }): Promise<void> {
    await window.api.cancelMergeData(payload);
}

/**
 * Restarts the app so the imported data is what the UI reads from now on.
 * Deliberately a plain event: in development the main process only logs it,
 * which is what makes the whole import flow testable without killing the
 * window mid-assertion.
 */
/** The rejection of an IPC call is whatever the main process threw: a string. */
function errorText(e: any): string {
    return typeof e === 'string' ? e : (e?.message ?? String(e));
}

/** `C:\Users\me\Downloads\pomodoro-logger-data-...json` -> the file name. */
function fileNameOf(filePath: string): string {
    const parts = filePath.split(/[\\/]/);
    return parts[parts.length - 1] || filePath;
}

function openIssuePage() {
    window.api.openExternal(ISSUES_URL);
}

function openGithubPage() {
    window.api.openExternal(REPOSITORY_URL);
}

function openReleasesPage() {
    window.api.openExternal(RELEASES_URL);
}

function openLicensePage() {
    window.api.openExternal(GPL3_URL);
}
