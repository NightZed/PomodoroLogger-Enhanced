import { ConfigProvider, Tabs } from 'antd';
import { AntdIcon as Icon } from '../antdIcon';
import * as React from 'react';
import styled from 'styled-components';
import { tabType } from '../Timer/action';
import { APP_TABS } from '../appTabs';
import { Hint } from '../../../components/common/Hint/Hint';
import WindowControls from '../WindowControls';
import { UpdateChip } from '../UpdateChip';
import { isDragSurface } from './dragRegion';
import { COMPACT_TITLE_BAR_HEIGHT, TITLE_BAR_HEIGHT } from './tokens';
import { useI18n } from '../../i18n';

interface Props {
    currentTab: string;
    minimize: boolean;
    compact: boolean;
    /**
     * The window is maximized. The bar then hands its presses to the renderer
     * instead of Chromium's drag region, see the `no-drag` note in `TitleBar`
     * below, and the caption buttons show restore instead of maximize.
     */
    maximized: boolean;
    /** The ending mask is up: the pages must not be switched away from it. */
    sessionEnding: boolean;
    onTabChange: (tab: tabType) => void;
    timer: React.ReactNode;
    kanban: React.ReactNode;
    history: React.ReactNode;
    setting: React.ReactNode;
    alwaysOnTop: boolean;
    onToggleAlwaysOnTop: () => void;
}

const TitleBar = styled.div<{
    $compact: boolean;
    $maximized: boolean;
    $sessionEnding: boolean;
}>`
    .ant-tabs-nav {
        position: relative;
        margin: 0 !important;
        border-bottom: 0 !important;
        /* The page names are chrome, not copy: dragging across them used to
           select the labels (the browser default), which is never useful on a
           title bar. Covers the tab strip and the caption buttons alike. */
        user-select: none;
    }

    .ant-tabs-content-holder,
    .ant-tabs-content,
    .ant-tabs-tabpane {
        -webkit-app-region: no-drag;
    }

    /* The active tab panel is the whole page and starts right under the title
       bar. Clicking a blank spot focuses that box, and antd then paints its
       3px focus ring around it -- which reads as a blue band across the window
       under the title bar. The panel is not an operable control and does not
       scroll (each page scrolls its own surfaces), so the ring points at
       nothing; the effect below also takes it out of the Tab order. Every
       control inside the page keeps the focus ring from GlobalStyle. Doubling
       the class (&&) outranks antd's generated :focus-visible rule. */
    && .ant-tabs-content:focus-visible {
        outline: none;
    }

    /* The page tab fills the title bar height, so antd's focus outline (drawn
       outside the tab button) is clipped by the scrolling nav wrap. Draw the
       same ring inside the tab button instead. Target the tab role directly:
       rc-tabs only adds its focus class after keyboard focus, and its mouse
       state can stick after a press released outside the tab. */
    && .ant-tabs-nav .ant-tabs-tab [role='tab']:focus-visible {
        outline: 2px solid var(--pl-primary);
        outline-offset: -2px;
        border-radius: 4px;
    }

    /* The bar paints no surface of its own. The window background layer draws
       the elevated band behind it, at exactly this height (see Application.tsx),
       so the title bar and the page below it each receive the background
       opacity once and differ only in their base color. Painting it here as
       well would apply the opacity a second time on top of the band and make
       the header denser than the page. */
    .ant-tabs-nav {
        margin: 0;
        height: ${TITLE_BAR_HEIGHT}px;
        box-sizing: border-box;
        background-color: transparent !important;

        /* While the window is maximized the press has to reach the renderer, so
           the bar gives up the native drag region (drag -> no-drag) and the
           pointer handlers on the bar drive the window instead.

           The reason is Windows-specific: a transparent window is never a real
           maximized window -- Electron emulates the state by resizing it to the
           display work area, and it swallows the system's maximize command for
           such windows. Windows' own "dragging a maximized window restores it
           and carries it along" move therefore never runs, and the window would
           be carried away at full size. See src/main/ipc/windowDrag.ts for the
           move itself and dragRegion.ts for what counts as a press on the bar.

           Normal windows keep drag, i.e. the native move and its Aero Snap.
           Chromium clips that region to the bounds of whichever scroller was
           last scrolled, though: the clipped part arrives as an ordinary client
           press. The same pointer handler covers it, so the bar keeps moving
           the window while the untouched segments keep the native move. */
        -webkit-app-region: ${({ $maximized }) => ($maximized ? 'no-drag' : 'drag')};
    }

    .ant-tabs-nav,
    .ant-tabs-nav-wrap,
    .ant-tabs-nav-list {
        background-color: transparent !important;
    }

    /* The tabs component also contains the page content. Keep that outer
       wrapper transparent so the main window surface remains --pl-bg. */
    .ant-tabs,
    .ant-tabs-content,
    .ant-tabs-tabpane {
        background-color: transparent !important;
    }

    .ant-tabs-nav-wrap,
    .ant-tabs-nav-list {
        height: ${TITLE_BAR_HEIGHT}px;
    }

    .ant-tabs-nav {
        height: ${TITLE_BAR_HEIGHT}px;
    }

    .ant-tabs-nav-wrap {
        margin-bottom: 0;
    }

    .ant-tabs-nav .ant-tabs-tab {
        height: ${TITLE_BAR_HEIGHT}px;
        padding: 0 16px;
        line-height: ${TITLE_BAR_HEIGHT}px;
    }

    .ant-tabs-nav .ant-tabs-tab > span {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: ${TITLE_BAR_HEIGHT}px;
    }

    .ant-tabs-nav .ant-tabs-tab .anticon {
        margin: 0;
    }

    .ant-tabs-ink-bar {
        bottom: 0 !important;
        height: 2px !important;
        z-index: 2;
        display: block !important;
    }

    .ant-tabs-tab,
    .ant-tabs-nav-more,
    .ant-tabs-extra-content {
        -webkit-app-region: no-drag;
    }

    .ant-tabs-extra-content {
        display: flex;
        align-items: center;
        height: ${TITLE_BAR_HEIGHT}px;
    }

    ${({ $compact }) =>
        $compact
            ? `
                .ant-tabs-nav {
                    height: ${COMPACT_TITLE_BAR_HEIGHT}px !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    box-sizing: border-box;
                }
                .ant-tabs-nav-wrap,
                .ant-tabs-nav-list {
                    height: ${COMPACT_TITLE_BAR_HEIGHT}px !important;
                }
                .ant-tabs-nav {
                    height: ${COMPACT_TITLE_BAR_HEIGHT}px;
                }
                .ant-tabs-extra-content {
                    height: ${COMPACT_TITLE_BAR_HEIGHT}px !important;
                }
                .ant-tabs-nav .ant-tabs-tab {
                    margin: 0;
                    width: ${COMPACT_TITLE_BAR_HEIGHT}px;
                    height: ${COMPACT_TITLE_BAR_HEIGHT}px;
                    padding: 0;
                    line-height: ${COMPACT_TITLE_BAR_HEIGHT}px;
                    text-align: center;
                    box-sizing: border-box;
                }
                .ant-tabs-nav .ant-tabs-tab-btn {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 100%;
                    height: 100%;
                }
                .ant-tabs-ink-bar {
                    bottom: 0 !important;
                    height: 2px !important;
                }
                .ant-tabs-nav .ant-tabs-tab > span {
                    width: ${COMPACT_TITLE_BAR_HEIGHT}px;
                    height: ${COMPACT_TITLE_BAR_HEIGHT}px;
                }
                .ant-tabs-nav .ant-tabs-tab .anticon {
                    margin: 0;
                }
            `
            : ''}

    /* While the ending mask is up the finished session has to be confirmed
       first: a session started from another page (the Kanban board buttons)
       would be killed by that very confirmation. The mask already swallows the
       clicks; dimming the tab row says so instead of looking broken, and the
       pointer guard also covers the case where the mask sits behind another
       tab. The window controls stay live, they are not page switches. */
    ${({ $sessionEnding }) =>
        $sessionEnding
            ? `
                .ant-tabs-nav {
                    pointer-events: none;
                    opacity: 0.4;
                }
            `
            : ''}
`;

const AppTitleBar: React.FC<Props> = ({
    currentTab,
    minimize,
    compact,
    maximized,
    sessionEnding,
    onTabChange,
    timer,
    kanban,
    history,
    setting,
    alwaysOnTop,
    onToggleAlwaysOnTop,
}) => {
    const { t } = useI18n();
    const rootRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        const root = rootRef.current;
        if (!root) {
            return;
        }
        // rc-tabs makes the active tab panel `tabIndex=0`. It is not an
        // operable control (its focus ring is suppressed above), so leaving it
        // in the sequential order made Tab stop on an invisible box between
        // the title bar and the page. `-1` keeps click-to-focus but drops the
        // Tab stop. Observe the subtree because rc-tabs applies the active
        // pane a render after the prop change, and every page switch re-applies
        // it to the newly active pane.
        const dropTabStops = () => {
            root.querySelectorAll<HTMLElement>('[role="tabpanel"]').forEach((panel) => {
                if (panel.tabIndex !== -1) {
                    panel.tabIndex = -1;
                }
            });
        };
        dropTabStops();
        const observer = new MutationObserver(dropTabStops);
        observer.observe(root, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['tabindex'],
        });
        return () => observer.disconnect();
    }, []);
    /**
     * Pointer that started a drag on the bar, or null while none is running.
     * Only a press the native region did not take gets here (maximized window,
     * or a segment Chromium clipped after a scroll); the main process moves the
     * window (see `src/main/ipc/windowDrag.ts`), this side only reports the
     * gesture.
     */
    const dragPointerId = React.useRef<number | null>(null);

    const endWindowDrag = React.useCallback(() => {
        if (dragPointerId.current === null) {
            return;
        }

        dragPointerId.current = null;
        window.api.windowDrag('end');
    }, []);

    /**
     * Turns a press on the title bar into a window drag.
     *
     * The native drag region normally takes the press before the renderer sees
     * it, which keeps the OS move and Aero Snap. A press still arrives here in
     * two cases:
     *
     * - the window is maximized, where the bar is `no-drag` (see the note in
     *   `TitleBar`), and
     * - Chromium has clipped the native region to a scroller that was scrolled,
     *   which turns exactly the cut segment into client area. The segment
     *   follows the scroller's horizontal span: scrolling one Kanban column
     *   only cuts the title bar above that column.
     *
     * Both cases need the renderer to move the window; segments the native
     * region still owns never reach this handler, so the two paths do not
     * compete.
     */
    const startWindowDrag = (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0 || !isDragSurface(event.target as Element)) {
            return;
        }

        // Keeps the press from selecting text. Activation is not affected: the
        // OS raises and focuses the window before the page sees the event.
        event.preventDefault();
        dragPointerId.current = event.pointerId;
        // The window shrinks out from under the cursor while the button is held,
        // so the release is only guaranteed to arrive through the capture.
        event.currentTarget.setPointerCapture(event.pointerId);
        window.api.windowDrag('start');
    };

    React.useEffect(() => {
        // A gesture the window loses focus on (alt+tab in the middle of it) must
        // end: until it does, the main process keeps the window on the cursor.
        const onWindowBlur = () => endWindowDrag();
        window.addEventListener('blur', onWindowBlur);
        return () => window.removeEventListener('blur', onWindowBlur);
    }, [endWindowDrag]);

    const tab = (title: string, icon: string, tourKey?: string) => {
        const label = (
            <span
                data-tour={tourKey}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    width: '100%',
                }}
            >
                <Icon type={icon} />
                {!compact && title}
            </span>
        );

        // The normal bar prints the page name next to the icon, so a hint would
        // only repeat it. Compact mode is icon-only and keeps the hint.
        return compact ? <Hint label={title}>{label}</Hint> : label;
    };

    /**
     * The page rendered inside each pane. The nodes arrive as props (the Timer
     * page has to stay mounted, see `APP_TABS.forceRender`), and this map makes
     * the pairing exhaustive: `tabType` is exactly the set of keys of
     * `APP_TABS`, so adding a page to the list fails the type check here until
     * the page is supplied too. That is the other half of the "blank tab" bug --
     * a tab the hotkeys can reach but the bar cannot fill.
     */
    const pages: { [key in tabType]: React.ReactNode } = { timer, kanban, history, setting };

    return (
        <TitleBar
            ref={rootRef}
            $compact={compact}
            $maximized={maximized}
            $sessionEnding={sessionEnding}
            onPointerDown={startWindowDrag}
            onPointerUp={endWindowDrag}
            onPointerCancel={endWindowDrag}
        >
            <ConfigProvider theme={{ token: { motionDurationSlow: '120ms' } }}>
                <Tabs
                    activeKey={minimize ? 'timer' : currentTab}
                    animated={{ inkBar: true, tabPane: false }}
                    onChange={(tabKey) => {
                        // Guarded, not only greyed: the tab entries are already
                        // disabled while the mask is up (see below), and this keeps
                        // every other path into `activeKey` honest as well. See
                        // `TimerState.sessionEnding` for why.
                        if (!sessionEnding) {
                            onTabChange(tabKey as tabType);
                        }
                    }}
                    tabBarExtraContent={
                        minimize ? null : (
                            <>
                                <UpdateChip compact={compact} />
                                <WindowControls
                                    compact={compact}
                                    maximized={maximized}
                                    alwaysOnTop={alwaysOnTop}
                                    onToggleAlwaysOnTop={onToggleAlwaysOnTop}
                                />
                            </>
                        )
                    }
                    items={APP_TABS.map(({ key, titleKey, icon, tourKey, forceRender }) => ({
                        key,
                        label: tab(t(titleKey), icon, tourKey),
                        children: pages[key],
                        forceRender,
                        disabled: sessionEnding,
                    }))}
                />
            </ConfigProvider>
        </TitleBar>
    );
};

export default AppTitleBar;
