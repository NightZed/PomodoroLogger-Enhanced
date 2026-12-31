import React, { FC, useEffect, useState, useRef } from 'react';
import { connect } from 'react-redux';
import { unstable_batchedUpdates } from 'react-dom';
import styled from 'styled-components';
import { actions, CardActionTypes } from './action';
import { actions as kanbanActions } from '../action';
import { actions as timerActions, TimerActionTypes } from '../../Timer/action';
import { RootState } from '../../../reducers';
import { genMapDispatchToProp, formatTime, matchParent } from '../../../utils';
import { Button, Col, DatePicker, Form, Input, InputNumber, Row, Tabs } from 'antd';
import { Hint } from '../../../../components/common/Hint/Hint';
import { AppModal } from '../../AppModal';
import { AntdIcon as Icon } from '../../antdIcon';
import { feedback, FEEDBACK_MESSAGES } from '../../feedback';
import { getPopupContainer } from '../../popupLayer';
import { uid } from '../../../../utils/uid';
import dayjs, { Dayjs } from 'dayjs';
import { BoardColorStyle, Card, CardLabel, CardMark } from '../type';
import { Markdown } from '../style/Markdown';
import formatMarkdown from './formatMarkdown';
import { getCheckboxIndex, toggleNthCheckbox } from './toggleCheckbox';
import { findFormatBlock } from './selectionFormat';
import { EditorContainer } from '../style/editorStyle';
import { CreatedTime } from '../style/CreatedTime';
import { formatTimeYmdHm } from '../../Visualization/Timeline';
import { LAYER } from '../../layers';
import { LabelEditor } from './LabelEditor';
import { normalizeBoardColorPalette } from './labelPalette';
import { BoardMarkPanel } from '../BoardMarkPanel';
import { MarkField, MarkTrigger } from '../MarkField';
import { getBoardIconOption, normalizeBoardColor, normalizeBoardColorStyle } from '../boardMarks';
import { resolveCardMarkColor } from '../cardMark';
import { useThemeTokens } from '../../../theme/useThemeTokens';
import { CardMoveDialog } from '../CardMoveDialog';
import { CardSessionsDialog } from '../CardSessions/CardSessionsDialog';
import { PomodoroDot } from '../../Visualization/PomodoroDot';
import { useI18n } from '../../../i18n';
import tomatoSvg from '../../../../res/tomato.svg';
import {
    ESTIMATE_UNITS,
    EstimateUnit,
    hoursToMinutes,
    minutesToHours,
    minutesToUnit,
    nextEstimateUnit,
    rememberedEstimateUnit,
    rememberEstimateUnit,
    unitToMinutes,
} from './estimatedTime';
/**
 * The class antd puts on the editor's dialog wrap (the Modal's wrapClassName
 * below). The document-level Ctrl+Enter/Esc listener uses it to tell THIS
 * dialog apart from any other antd dialog stacked above it: matching any
 * `.ant-modal-root` would let Esc inside a top dialog (the focus-start
 * warning, a confirm) cancel the editor behind it and drop the unsaved
 * fields. The class is on the WRAP on purpose: rc-dialog's wrap div
 * (tabIndex={-1}) is where focus lands when a blank spot of the dialog is
 * clicked, and the wrap is not part of `.ant-modal-content`.
 */
const CARD_EDITOR_WRAP_CLASS = 'card-editor-dialog';

/**
 * The unit button's glyph, from the same `res/tomato.svg` the Timer's mode line
 * uses. 16px keeps the leaf and the body apart; at 1em the outline smears.
 */
const EstimateUnitIcon = styled(tomatoSvg)`
    width: 16px;
    height: 16px;
    display: block;
    fill: currentColor;
`;

const ESTIMATE_UNIT_LABEL_KEY = {
    pomodoro: 'kanban.cardEditor.estimateUnitPomodoro',
    minute: 'kanban.cardEditor.estimateUnitMinute',
    hour: 'kanban.cardEditor.estimateUnitHour',
} as const;

/**
 * A number input and its button on one centered row. Inline layout aligned
 * them by baseline, and the button's baseline follows its content -- a letter
 * has a text baseline, the tomato is a replaced box -- so switching units
 * moved the input up or down by 3px. Centered flex items do not care what the
 * glyph is.
 *
 * The input keeps a fixed width instead of filling the column: the fields
 * share one line, and a full-width input would press its button against the
 * next column's field.
 */
const FieldRow = styled.div`
    display: flex;
    align-items: center;
    gap: 4px;

    .ant-input-number {
        width: 120px;
    }
`;

/**
 * Delete and move on the left, save on the right. `space-between` keeps the
 * destructive action away from the save button instead of stacking all three
 * on the right edge.
 */
const EditorFooter = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
`;

const EditorFooterActions = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
`;

/**
 * Display formatting belongs to us, not to `precision`. Once a formatter is
 * given, rc-input-number hands it the plain number string and skips its own
 * `toFixed` pass, so `precision` only rounds the value that gets committed.
 *
 * While the user is typing the raw input is returned unchanged: rc rewrites
 * the controlled field on every value change, and formatting it here would
 * turn a half-typed "1.0" into "1" under the caret.
 */
const formatEstimate = (
    value: string | number | undefined,
    info: { userTyping: boolean; input: string }
): string => {
    if (info.userTyping) {
        return info.input;
    }
    if (value === undefined || value === null) {
        return '';
    }
    return String(value);
};

interface Props
    extends CardActionTypes, Pick<TimerActionTypes, 'setLabelColors' | 'setBoardColorPalette'> {
    visible: boolean;
    onCancel?: () => void;
    card?: Card;
    listId: string;
    // whether the list being edited is the done list of its board
    isInDoneList: boolean;
    labelColors: Array<string | null>;
    boardColorPalette: Array<string | null>;
    labelSuggestions?: { name: string; color: string }[];
    boardCards?: { _id: string; labels?: CardLabel[] }[];
}

interface FormData {
    title: string;
    content: string;
    /** Minutes: the field is entered in hours, minutes or pomodoros. */
    estimatedMinutes?: number;
    completedTime?: Dayjs;
}

const _CardInDetail: FC<Props> = React.memo((props: Props) => {
    const { t } = useI18n();
    const { tokens } = useThemeTokens();
    const [form] = Form.useForm();
    const [showMarkdownPreview, setShowMarkdownPreview] = useState(false);
    const [cardContent, setCardContent] = useState('');
    const [cardLabels, setCardLabels] = useState<CardLabel[]>([]);
    /**
     * Bumped when a session ends and used as the label editor's key: its
     * half-typed name, pending palette choice and open edit panel are drafts of
     * that session, and remounting is how they are dropped before the next one.
     */
    const [labelEditorSession, setLabelEditorSession] = useState(0);
    /**
     * Palette edits made in this editing session. `undefined` means the user
     * has not touched the palette, so the editor keeps following the store's
     * palette; saving commits the draft, cancelling discards it.
     */
    const [labelPaletteDraft, setLabelPaletteDraft] = useState<Array<string | null> | undefined>(
        undefined
    );
    /** Card mark drafts: seeded when the editor opens, committed by Save / Create. */
    const [markIcon, setMarkIcon] = useState<string | undefined>(undefined);
    const [markColor, setMarkColor] = useState<string | undefined>(undefined);
    const [markColorStyle, setMarkColorStyle] = useState<BoardColorStyle | undefined>(undefined);
    const [markPanelOpen, setMarkPanelOpen] = useState(false);
    /** Shared board colour palette slots edited as a card-session draft. */
    const [boardPaletteDraft, setBoardPaletteDraft] = useState<Array<string | null> | undefined>(
        undefined
    );
    const [estimateUnit, setEstimateUnit] = useState<EstimateUnit>(rememberedEstimateUnit);
    const estimateInputRef = useRef<any>(null);
    const refocusEstimateRef = useRef(false);
    const {
        card,
        visible,
        onCancel,
        listId,
        labelSuggestions,
        labelColors,
        boardColorPalette,
        setLabelColors,
        setBoardColorPalette,
        boardCards,
        isInDoneList,
        deleteCard,
    } = props;
    const isCreating = !card;
    const lastIsCreating = React.useRef<boolean | null>(null);
    const thisIsCreating = visible ? isCreating : (lastIsCreating.current ?? isCreating);
    const { setFieldsValue, setFields, getFieldsValue, validateFields, resetFields } = form;
    useEffect(() => {
        lastIsCreating.current = isCreating;
    }, [isCreating]);
    const initializedOpen = useRef(false);
    useEffect(() => {
        if (!visible) {
            // A session that actually started is ending: drop what it left
            // behind. Guarded so a later close-time re-run (the card vanishing
            // from the store, say) does not remount the label editor again.
            if (initializedOpen.current) {
                initializedOpen.current = false;
                // The half-typed label name, pending colour and open edit
                // panel are drafts of that session; the key remounts the
                // editor so they cannot reach the next one. Palette edits made
                // during the session are drafts too and are dropped here.
                setLabelEditorSession((session) => session + 1);
                setLabelPaletteDraft(undefined);
                setBoardPaletteDraft(undefined);
                setMarkPanelOpen(false);
                // The title error is the session's too. `setFieldsValue` alone
                // would not clear it: antd only drops errors when the seeded
                // value differs, so two empty titles (a blank card, then a new
                // one) would carry the message over.
                setFields([{ name: 'title', errors: [] }]);
            }
            setLinkModalVisible(false);
            setMoveOpen(false);
            setSessionsOpen(false);
            pendingLinkRef.current = null;
            return;
        }
        // Initialize once per open, not on every `card` change: saving the
        // session dialog rewrites this card in the store, and resetting the
        // form then would discard the title/content the user is still typing.
        if (initializedOpen.current) {
            return;
        }
        initializedOpen.current = true;
        setLabelPaletteDraft(undefined);
        setBoardPaletteDraft(undefined);
        setMarkPanelOpen(false);

        if (card) {
            setShowMarkdownPreview(false);
            const time = card.spentTimeInHour.estimated;
            setCardContent(card.content);
            setCardLabels(card.labels ? card.labels : []);
            setMarkIcon(getBoardIconOption(card.icon)?.key);
            setMarkColor(normalizeBoardColor(card.color));
            setMarkColorStyle(normalizeBoardColorStyle(card.colorStyle));
            setFieldsValue({
                title: card.title,
                content: card.content,
                estimatedMinutes: hoursToMinutes(time),
                completedTime: card.completedTime ? dayjs(card.completedTime) : undefined,
            } as FormData);
        } else {
            setCardContent('');
            setCardLabels([]);
            setShowMarkdownPreview(false);
            setMarkIcon(undefined);
            setMarkColor(undefined);
            setMarkColorStyle(undefined);
            setFieldsValue({
                title: '',
                content: '',
                estimatedMinutes: undefined,
                completedTime: undefined,
            } as FormData);
        }
    }, [card, visible, setFieldsValue, setFields]);

    // Switching units converts the field; the caret is moved in the commit that
    // already shows the converted number, not against the old one.
    useEffect(() => {
        if (!refocusEstimateRef.current) {
            return;
        }
        refocusEstimateRef.current = false;
        estimateInputRef.current?.focus();
        estimateInputRef.current?.select();
    });

    const onDelete = React.useCallback(() => {
        if (!card) {
            return;
        }

        deleteCard(card._id, listId);
        onCancel?.();
    }, [card, deleteCard, listId, onCancel]);

    const onDeleteClick = React.useCallback(() => {
        if (!card) {
            return;
        }

        feedback.confirm({
            kind: 'warning',
            title: FEEDBACK_MESSAGES.kanban.deleteCardConfirm(card.title),
            content: FEEDBACK_MESSAGES.kanban.deleteCardDetail,
            onOk: onDelete,
        });
    }, [card, onDelete]);

    const titleRef = useRef<any>(null);
    const contentRef = useRef<any>(null);

    const [linkModalVisible, setLinkModalVisible] = useState(false);
    const [moveOpen, setMoveOpen] = useState(false);
    const [sessionsOpen, setSessionsOpen] = useState(false);
    const [linkUrl, setLinkUrl] = useState('');
    const [linkText, setLinkText] = useState('');
    const linkUrlInputRef = useRef<any>(null);
    const pendingLinkRef = useRef<{ start: number; end: number; text: string } | null>(null);

    const getTextarea = React.useCallback(
        () => contentRef.current?.resizableTextArea?.textArea ?? contentRef.current,
        []
    );

    /**
     * Focus the field the open was for: the title when creating (there is
     * nothing else to type yet) and the description when editing (the title
     * already exists, the body is what people come back for).
     *
     * `forceRender` keeps every field mounted while the dialog is closed, so
     * React's `autoFocus` never fires for them. The focus also cannot land in
     * the opening commit: rc-dialog keeps the closed wrap at `display: none`
     * and only clears it in its own passive effect, one render later, so a
     * single `.focus()` right there is a silent no-op in a real browser. The
     * caller retries on the next frames (see the effect below).
     *
     * Returns whether the target actually took the focus.
     */
    const focusOpenTarget = React.useCallback((): boolean => {
        if (isCreating) {
            titleRef.current?.focus();
            return document.activeElement === (titleRef.current?.input ?? titleRef.current);
        }
        // antd keeps the inactive tab pane mounted but hidden; a hidden
        // textarea cannot take focus. Opening resets the tabs to Edit, the
        // pending marker waits for that render.
        if (showMarkdownPreview) {
            return false;
        }
        const textarea = getTextarea();
        if (!textarea) {
            return false;
        }
        textarea.focus();
        if (document.activeElement !== textarea) {
            return false;
        }
        // Continue at the end of the body instead of inserting at the caret
        // position the browser defaults to (the start).
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
        return true;
    }, [isCreating, showMarkdownPreview, getTextarea]);

    const pendingFocusRef = useRef<boolean>(false);
    React.useLayoutEffect(() => {
        pendingFocusRef.current = visible;
    }, [visible, isCreating]);
    React.useLayoutEffect(() => {
        if (!visible || (!isCreating && showMarkdownPreview) || !pendingFocusRef.current) {
            return undefined;
        }
        pendingFocusRef.current = false;

        let frames = 0;
        let raf = 0;
        const tryFocus = () => {
            if (focusOpenTarget() || frames >= 8) {
                return;
            }
            frames += 1;
            raf = requestAnimationFrame(tryFocus);
        };
        tryFocus();
        return () => cancelAnimationFrame(raf);
    }, [visible, showMarkdownPreview, isCreating, focusOpenTarget]);

    // Insert text via execCommand so the edit lands in the browser's native
    // undo stack: programmatic value replacement (setFieldsValue) is invisible
    // to Ctrl+Z and resets the undo history.
    const insertViaExecCommand = React.useCallback(
        (textarea: any, start: number, end: number, text: string, caret?: number) => {
            textarea.focus();
            textarea.setSelectionRange(start, end);
            document.execCommand('insertText', false, text);
            if (caret !== undefined) {
                textarea.setSelectionRange(caret, caret);
            }
        },
        []
    );

    const applyMarkdown = React.useCallback(
        (
            wrap: (
                selected: string,
                context: { current: string; start: number; end: number }
            ) => {
                text: string;
                caretOffset?: number;
                replaceRange?: [number, number];
            }
        ) => {
            validateFields().then((values: FormData) => {
                const current = values.content || '';
                const textarea = getTextarea();
                const start = textarea?.selectionStart ?? current.length;
                const end = textarea?.selectionEnd ?? start;
                const selected = current.slice(start, end);
                const { text, caretOffset, replaceRange } = wrap(selected, { current, start, end });
                const replaceStart = replaceRange ? replaceRange[0] : start;
                const replaceEnd = replaceRange ? replaceRange[1] : end;
                if (textarea) {
                    const caret =
                        caretOffset === undefined ? undefined : replaceStart + caretOffset;
                    insertViaExecCommand(textarea, replaceStart, replaceEnd, text, caret);
                } else {
                    const next = current.slice(0, replaceStart) + text + current.slice(replaceEnd);
                    setFieldsValue({ content: next });
                    setCardContent(next);
                }
            });
        },
        [validateFields, setFieldsValue, insertViaExecCommand, getTextarea]
    );

    const wrapSelection = React.useCallback(
        (prefix: string, suffix: string, placeholder: string) => {
            applyMarkdown((selected, { current, start, end }) => {
                const block = findFormatBlock(current, start, end, prefix, suffix);
                if (block) {
                    // already wrapped (case A/B) -> unwrap to plain text,
                    // caret lands at the end of the unwrapped text
                    return {
                        text: block.content,
                        caretOffset: block.content.length,
                        replaceRange: [block.blockStart, block.blockEnd],
                    };
                }
                const inner = selected || placeholder;
                return {
                    text: prefix + inner + suffix,
                    caretOffset: selected ? undefined : prefix.length + inner.length,
                };
            });
        },
        [applyMarkdown]
    );

    const insertCheckbox = React.useCallback(() => {
        applyMarkdown((_selected, { current, start }) => {
            const atLineStart = start === 0 || current[start - 1] === '\n';
            return { text: (atLineStart ? '' : '\n') + '- [ ] ' };
        });
    }, [applyMarkdown]);

    const insertBold = React.useCallback(() => {
        wrapSelection('**', '**', 'bold text');
    }, [wrapSelection]);

    const insertItalic = React.useCallback(() => {
        wrapSelection('*', '*', 'italic text');
    }, [wrapSelection]);

    const insertStrikethrough = React.useCallback(() => {
        wrapSelection('~~', '~~', 'strikethrough text');
    }, [wrapSelection]);

    const openLinkModal = React.useCallback(() => {
        validateFields().then((values: FormData) => {
            const current = values.content || '';
            const textarea = getTextarea();
            const start = textarea?.selectionStart ?? current.length;
            const end = textarea?.selectionEnd ?? start;
            const selected = current.slice(start, end);
            pendingLinkRef.current = {
                start,
                end,
                text: selected || 'title',
            };
            // prefill the title input with the selected text so the quick
            // action lets the user edit it before inserting
            setLinkText(selected);
            setLinkUrl('');
            setLinkModalVisible(true);
        });
    }, [validateFields, getTextarea]);

    const closeLinkModal = React.useCallback(() => {
        setLinkModalVisible(false);
        pendingLinkRef.current = null;
    }, []);

    const confirmLink = React.useCallback(() => {
        const url = linkUrl.trim();
        const pending = pendingLinkRef.current;
        if (!url || !pending) {
            return;
        }

        // an empty title input falls back to the selected text (or the
        // default 'title' stored when the modal was opened)
        const title = linkText.trim() || pending.text;
        const text = `[${title}](${url})`;
        validateFields().then((values: FormData) => {
            const textarea = getTextarea();
            if (textarea) {
                insertViaExecCommand(textarea, pending.start, pending.end, text);
            } else {
                const current = values.content || '';
                const next = current.slice(0, pending.start) + text + current.slice(pending.end);
                setFieldsValue({ content: next });
                setCardContent(next);
            }
        });
        closeLinkModal();
    }, [
        linkUrl,
        linkText,
        validateFields,
        setFieldsValue,
        closeLinkModal,
        insertViaExecCommand,
        getTextarea,
    ]);

    // Enter in the title input moves on to the URL input, unless the URL is
    // already filled in - then it inserts right away
    const onLinkTextPressEnter = React.useCallback(() => {
        if (linkUrl.trim()) {
            confirmLink();
            return;
        }

        linkUrlInputRef.current?.focus();
    }, [linkUrl, confirmLink]);

    const switchEstimateUnit = () => {
        const next = nextEstimateUnit(estimateUnit);
        rememberEstimateUnit(next);
        refocusEstimateRef.current = true;
        setEstimateUnit(next);
    };

    const saveValues = async ({ title, content, estimatedMinutes, completedTime }: FormData) => {
        // Palette slot edits are part of this editing session: only a save
        // commits them to the shared palettes.
        if (labelPaletteDraft !== undefined) {
            setLabelColors(labelPaletteDraft);
        }
        if (boardPaletteDraft !== undefined) {
            setBoardColorPalette(normalizeBoardColorPalette(boardPaletteDraft));
        }
        const savedMark: CardMark = {};
        if (markIcon) {
            savedMark.icon = markIcon;
        }
        const normalizedMarkColor = normalizeBoardColor(markColor);
        if (normalizedMarkColor) {
            savedMark.color = normalizedMarkColor;
        }
        if (markColorStyle) {
            savedMark.colorStyle = markColorStyle;
        }
        const time = minutesToHours(estimatedMinutes);
        // NOTE: no setCardContent here - the preview text is already kept in
        // sync by the textarea onChange / tab switch / link insertion paths,
        // and it is re-synced when the editor opens; syncing during save
        // would force another full modal re-render into the closing animation
        if (!card) {
            // Creating
            const _id = uid();
            // Await the insert before the follow-up updates: repository `update`
            // without upsert is a no-op for a not-yet-inserted doc, so firing
            // setEstimatedTime/setLabels concurrently with addCard could lose
            // them after a restart.
            await props.addCard(_id, listId, title, content, savedMark);
            // post-insert updates run after the paint; batch them so the
            // follow-up store writes render once instead of once per dispatch
            unstable_batchedUpdates(() => {
                props.setEstimatedTime(_id, time);
                if (cardLabels.length > 0) {
                    props.setLabels(_id, cardLabels);
                }
                if (isInDoneList) {
                    // born inside the done list: complete the moment it is created
                    props.setCompletedTime(_id, +new Date());
                }
            });
        } else {
            // Edit
            props.renameCard(card._id, title);
            props.setContent(card._id, content);
            props.setEstimatedTime(card._id, time);
            props.setLabels(card._id, cardLabels);
            props.setCardMark(card._id, savedMark);

            // only touch the DB when the stamp actually changed; an empty
            // picker clears it (undefined removes the field)
            const nextCompletedTime = completedTime ? completedTime.valueOf() : undefined;
            if (nextCompletedTime !== card.completedTime) {
                props.setCompletedTime(card._id, nextCompletedTime);
            }
        }
        // Label colors are board-wide by name: sync same-named labels on the
        // other cards of this board to the colors being saved (covers labels
        // both edited here and newly added to this card).
        const newColorByName = new Map(cardLabels.map((label) => [label.name, label.color]));
        for (const boardCard of boardCards ?? []) {
            if (card && boardCard._id === card._id) {
                continue;
            }

            let changed = false;
            const nextLabels = (boardCard.labels ?? []).map((label) => {
                const nextColor = newColorByName.get(label.name);
                if (nextColor !== undefined && nextColor !== label.color) {
                    changed = true;
                    return { ...label, color: nextColor };
                }
                return label;
            });
            if (changed) {
                props.setLabels(boardCard._id, nextLabels);
            }
        }
    };

    const onSave = () => {
        // Synchronous validation: antd's validateFields marks every rule
        // field as `validating` (setFields) and forces two full re-renders of
        // this heavy modal before its callback fires, so Ctrl+Enter felt
        // laggy while Esc (no validation) felt instant. The form only has
        // one rule - title required - so check it inline: the happy path
        // closes the editor in the same tick, and failures get the same
        // antd-style error display. Mirror any new rule here.
        const values = getFieldsValue() as FormData;
        if (values.title === undefined || values.title === null || values.title === '') {
            setFields([
                {
                    name: 'title',
                    errors: [t('kanban.cardEditor.titleRequired')],
                },
            ]);
            return;
        }

        // We are outside React's batching (native keydown handler): without
        // this wrapper every dispatch below would flush its own synchronous
        // re-render (close render + cards store + lists store + label sync =
        // 300+ms of renders before a single paint). Batched = ONE render.
        unstable_batchedUpdates(() => {
            onCancel?.();
            saveValues(values);
        });
        setTimeout(resetFields, 200);
    };

    // Ctrl+Enter (save) / Esc (cancel) for the whole editor, handled by ONE
    // document-level listener. They used to be handled by onKeyDown props on
    // the Form, the title input AND the description textarea at the same
    // time: one keypress bubbled through several of those handlers, so
    // Ctrl+Enter in the title input ran onSave twice and created two cards.
    // The single document listener also keeps the shortcuts working when no
    // input inside the form has focus, e.g. after clicking the label
    // editor's Add button (it turns disabled and drops focus to <body>) or
    // after clicking a blank spot of the modal.
    const latestOnSaveRef = React.useRef(onSave);
    const latestOnCancelRef = React.useRef(onCancel);
    latestOnSaveRef.current = onSave;
    latestOnCancelRef.current = onCancel;

    useEffect(() => {
        if (!visible || linkModalVisible || moveOpen) {
            return undefined;
        }

        const handler = (event: KeyboardEvent) => {
            const target = (event.target as HTMLElement) || null;
            const isEnter = event.key === 'Enter' || event.keyCode === 13;
            const isEsc = event.key === 'Escape' || event.keyCode === 27;
            if (!isEnter && !isEsc) {
                return;
            }

            const mod = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;

            // antd popups (Popconfirm, DatePicker panel, select menus, ...)
            // portal under <body>: a key starting inside one belongs to the
            // popup and must not save/close the editor
            const inAntdPopup =
                target !== null &&
                typeof target.closest === 'function' &&
                target.closest('.ant-popover, .ant-select-dropdown, .ant-picker-dropdown');
            if (inAntdPopup) {
                return;
            }

            // rc-select already closes an open dropdown on Esc and stops the
            // event; do not additionally close the editor (a second Esc, with
            // the dropdown closed, does)
            if (
                isEsc &&
                document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
            ) {
                return;
            }

            // React to keys of this editor only: the press happened inside
            // THIS editor's dialog (it carries CARD_EDITOR_WRAP_CLASS), or
            // focus dropped to <body> (no element focused). Matching ANY
            // `.ant-modal-root` was too wide: another dialog stacked on top
            // (the focus-start warning from the tray, an antd confirm) is a
            // modal root too, so Esc inside it cancelled the editor behind it
            // and threw the unsaved fields away. The class is checked on the
            // wrap, not on .ant-modal-content: rc-dialog's wrap div
            // (tabIndex={-1}) is where focus lands when a blank spot of the
            // dialog is clicked.
            const insideEditor =
                target !== null &&
                typeof target.closest === 'function' &&
                target.closest('.' + CARD_EDITOR_WRAP_CLASS) !== null;
            const focusOnBody =
                target === null || target === document.body || target === document.documentElement;
            if (!insideEditor && !focusOnBody) {
                return;
            }

            if (isEnter && mod) {
                event.preventDefault();
                latestOnSaveRef.current();
            } else if (isEsc) {
                event.preventDefault();
                latestOnCancelRef.current?.();
            }
        };

        document.addEventListener('keydown', handler);
        return () => {
            document.removeEventListener('keydown', handler);
        };
    }, [visible, linkModalVisible, moveOpen]);

    const onContentKeyDown = React.useCallback(
        (event: React.KeyboardEvent<any>) => {
            const mod = event.ctrlKey || event.metaKey;
            if (mod && (event.which === 76 || event.keyCode === 76)) {
                event.preventDefault();
                insertCheckbox();
                return;
            }
            if (mod && (event.which === 66 || event.keyCode === 66)) {
                event.preventDefault();
                insertBold();
                return;
            }
            if (mod && (event.which === 73 || event.keyCode === 73)) {
                event.preventDefault();
                insertItalic();
                return;
            }
            if (mod && event.shiftKey && (event.which === 88 || event.keyCode === 88)) {
                event.preventDefault();
                insertStrikethrough();
                return;
            }
            if (mod && (event.which === 75 || event.keyCode === 75)) {
                event.preventDefault();
                openLinkModal();
                return;
            }
            // Ctrl+Enter / Esc fall through to the document-level listener
        },
        [insertCheckbox, insertBold, insertItalic, insertStrikethrough, openLinkModal]
    );

    // Parse the markdown only while the preview tab is actually shown. The
    // preview pane is not mounted for the Edit tab, but the `items` array used
    // to call `formatMarkdown` on every keystroke anyway.
    const previewHtml = React.useMemo(
        () => (showMarkdownPreview ? formatMarkdown(cardContent || '') : ''),
        [showMarkdownPreview, cardContent]
    );

    const onTabChange = React.useCallback(
        (name: string) => {
            if (name === 'edit') {
                setShowMarkdownPreview(false);
            } else {
                validateFields().then((values: FormData) => {
                    setCardContent(values.content || '');
                    setShowMarkdownPreview(true);
                });
            }
        },
        [validateFields]
    );

    // Toggling a task box in the preview flips the markdown source exactly
    // like the card view does (the Nth rendered checkbox maps to the Nth
    // `[ ]`/`[x]` occurrence). The change is written to BOTH the preview
    // state (which the preview HTML renders from) and the antd form value
    // (which saveValues/insert helpers read), so the toggle survives
    // switching back to the Edit tab and is persisted on save.
    const previewRef = useRef<HTMLDivElement>(null);
    const onPreviewClick = React.useCallback(
        (e: React.MouseEvent<HTMLDivElement>) => {
            const target = e.nativeEvent.target as HTMLElement;
            const checkbox = matchParent(target, '[type="checkbox"]');
            if (!checkbox || !previewRef.current) {
                return;
            }

            const checkboxIndex = getCheckboxIndex(previewRef.current, checkbox);
            const nextContent = toggleNthCheckbox(cardContent, checkboxIndex);
            if (nextContent === undefined) {
                return;
            }

            setCardContent(nextContent);
            setFieldsValue({ content: nextContent });
        },
        [cardContent, setFieldsValue]
    );

    const estimateUnitSpec = ESTIMATE_UNITS[estimateUnit];
    const estimateUnitName = t(ESTIMATE_UNIT_LABEL_KEY[estimateUnit]);
    const estimateUnitHint = t(
        'kanban.cardEditor.estimateUnitHint',
        estimateUnitName,
        t(ESTIMATE_UNIT_LABEL_KEY[nextEstimateUnit(estimateUnit)])
    );
    const estimateInputLabel = t('kanban.cardEditor.estimatedTimeWithUnit', estimateUnitName);
    const selectedMarkIcon = getBoardIconOption(markIcon);
    const markTriggerLabel = selectedMarkIcon
        ? t('kanban.cardMarks.triggerWithIcon', t(selectedMarkIcon.labelKey))
        : t('kanban.cardMarks.trigger');
    const markEffectiveColor = resolveCardMarkColor(
        { icon: markIcon, color: markColor },
        tokens.bgElevated
    );
    const markPalette = boardPaletteDraft ?? normalizeBoardColorPalette(boardColorPalette);
    const markTrigger = (
        <MarkTrigger
            icon={markIcon}
            color={markEffectiveColor}
            label={markTriggerLabel}
            open={markPanelOpen}
            onOpenChange={setMarkPanelOpen}
            renderPanel={(requestClose) => (
                <BoardMarkPanel
                    panelLabel={t('kanban.cardMarks.panel')}
                    icon={markIcon}
                    color={markColor}
                    colorStyle={markColorStyle}
                    palette={markPalette}
                    onPaletteChange={setBoardPaletteDraft}
                    effectiveColor={markEffectiveColor}
                    surface={tokens.bgElevated}
                    onIconChange={setMarkIcon}
                    onColorChange={setMarkColor}
                    onColorStyleChange={setMarkColorStyle}
                    onRequestClose={requestClose}
                />
            )}
        />
    );

    return (
        <AppModal
            open={visible}
            /* Pinned below the Sankey chart and the pickers; see LAYER.modal. */
            zIndex={LAYER.modal}
            title={
                thisIsCreating
                    ? t('kanban.cardEditor.createTitle')
                    : t('kanban.cardEditor.editTitle')
            }
            // custom footer: the Save button carries the Ctrl+Enter hint, and
            // the destructive actions sit on the opposite edge from it
            footer={
                thisIsCreating ? (
                    <Button type="primary" onClick={onSave}>
                        {t('kanban.boardEditor.create')}
                    </Button>
                ) : (
                    <EditorFooter>
                        <EditorFooterActions>
                            <Button
                                type="primary"
                                danger
                                icon={<Icon type={'delete'} />}
                                onClick={onDeleteClick}
                            >
                                {t('common.delete')}
                            </Button>
                            <Button icon={<Icon type={'swap'} />} onClick={() => setMoveOpen(true)}>
                                {t('kanban.cardMove.button')}
                            </Button>
                        </EditorFooterActions>
                        <Hint label={t('kanban.cardEditor.ctrlEnter')}>
                            <Button type="primary" onClick={onSave}>
                                {t('common.save')}
                            </Button>
                        </Hint>
                    </EditorFooter>
                )
            }
            onCancel={onCancel}
            style={{ minWidth: 300 }}
            width={960}
            getContainer={getPopupContainer}
            wrapClassName={CARD_EDITOR_WRAP_CLASS}
            /* Do not hand the focus back to whatever opened this dialog.
               rc-dialog's `focusTriggerAfterClose` (on by default) calls
               `.focus()` on the element that was active before opening, once
               the close motion ends. That element then matches
               `:focus-visible` -- the close came from Ctrl+Enter, so the last
               input modality was the keyboard -- and paints its focus ring.
               In practice the trigger is the antd Tabs content (clicking a
               card focuses that full-window box, which starts right under the
               title bar), so the 3px `colorPrimaryBorder` outline shows up as
               a blue band under the title bar. For the add-card and
               board-editor buttons the same ring plus globalStyle's
               `:focus`-as-hover rule makes them look like they are still
               hovered. Closing therefore leaves the focus on <body>. */
            focusable={{ focusTriggerAfterClose: false }}
            // Same as the board editor: mount the dialog contents up front so
            // the first click on a card starts the open animation immediately
            // instead of first paying for the form's initial mount.
            forceRender
        >
            <EditorContainer>
                <Form form={form} layout="vertical">
                    <Form.Item
                        label={t('kanban.cardEditor.title')}
                        name="title"
                        rules={[
                            {
                                required: true,
                                message: t('kanban.cardEditor.titleRequired'),
                            },
                        ]}
                    >
                        <MarkField
                            ref={titleRef}
                            leading={markTrigger}
                            placeholder={t('kanban.cardEditor.titlePlaceholder')}
                        />
                    </Form.Item>
                    {!thisIsCreating && card && card.createdTime !== undefined ? (
                        <CreatedTime style={{ marginTop: -4, marginBottom: 8 }}>
                            {t('kanban.page.created')}: {formatTimeYmdHm(card.createdTime)}
                        </CreatedTime>
                    ) : undefined}
                    {/* Mount the tab strip with the dialog (forceRender) instead
                        of on the first open: mounting Tabs + the toolbar +
                        the auto-sizing textarea synchronously inside the
                        click handler was the remaining "frozen for a moment,
                        then the dialog fades in" delay. The dialog is hidden
                        while closed, so the round-trip through the observer is
                        skipped by rc-tabs until it is shown. */}
                    {
                        <Tabs
                            onChange={onTabChange}
                            type="card"
                            activeKey={showMarkdownPreview ? 'preview' : 'edit'}
                            style={{ marginBottom: 10, minHeight: 120 }}
                            items={[
                                {
                                    key: 'edit',
                                    label: t('kanban.cardEditor.edit'),
                                    children: (
                                        <>
                                            <div style={{ marginBottom: 4 }}>
                                                <Hint label={t('kanban.cardEditor.checkbox')}>
                                                    <Button
                                                        size={'small'}
                                                        aria-label={t('kanban.cardEditor.checkbox')}
                                                        onClick={insertCheckbox}
                                                    >
                                                        ☐
                                                    </Button>
                                                </Hint>
                                                <Hint label={t('kanban.cardEditor.bold')}>
                                                    <Button
                                                        size={'small'}
                                                        style={{ marginLeft: 4 }}
                                                        aria-label={t('kanban.cardEditor.bold')}
                                                        onClick={insertBold}
                                                    >
                                                        <b>B</b>
                                                    </Button>
                                                </Hint>
                                                <Hint label={t('kanban.cardEditor.italic')}>
                                                    <Button
                                                        size={'small'}
                                                        style={{ marginLeft: 4 }}
                                                        aria-label={t('kanban.cardEditor.italic')}
                                                        onClick={insertItalic}
                                                    >
                                                        <i>I</i>
                                                    </Button>
                                                </Hint>
                                                <Hint label={t('kanban.cardEditor.strikethrough')}>
                                                    <Button
                                                        size={'small'}
                                                        style={{
                                                            marginLeft: 4,
                                                            textDecoration: 'line-through',
                                                        }}
                                                        aria-label={t(
                                                            'kanban.cardEditor.strikethrough'
                                                        )}
                                                        onClick={insertStrikethrough}
                                                    >
                                                        S
                                                    </Button>
                                                </Hint>
                                                <Hint label={t('kanban.cardEditor.link')}>
                                                    <Button
                                                        size={'small'}
                                                        style={{ marginLeft: 4 }}
                                                        icon={<Icon type={'link'} />}
                                                        onClick={openLinkModal}
                                                        aria-label={t('kanban.cardEditor.link')}
                                                    />
                                                </Hint>
                                            </div>
                                            <Form.Item name="content" noStyle>
                                                <Input.TextArea
                                                    ref={contentRef}
                                                    autoSize={{ minRows: 6, maxRows: 16 }}
                                                    style={{ transition: 'none' }}
                                                    placeholder={t(
                                                        'kanban.cardEditor.descriptionPlaceholder'
                                                    )}
                                                    aria-label={t('kanban.cardEditor.description')}
                                                    onKeyDown={onContentKeyDown}
                                                    onChange={(e: any) =>
                                                        setCardContent(e.target.value)
                                                    }
                                                />
                                            </Form.Item>
                                        </>
                                    ),
                                },
                                {
                                    key: 'preview',
                                    label: t('kanban.cardEditor.preview'),
                                    children: (
                                        <Markdown
                                            ref={previewRef}
                                            onClick={onPreviewClick}
                                            style={{
                                                padding: '0px 10px',
                                                border: '1px solid var(--pl-border)',
                                                borderRadius: 4,
                                                maxHeight: 'calc(100vh - 600px)',
                                                minHeight: 120,
                                            }}
                                            dangerouslySetInnerHTML={{ __html: previewHtml }}
                                        />
                                    ),
                                },
                            ]}
                        />
                    }
                    {/* Three metadata fields on one line. `gutter` keeps the
                        columns' spacing without hand-rolled padding; the row's
                        negative margin is cancelled by the columns' own
                        padding, so the first field still lines up with the
                        title input above. */}
                    <Row gutter={8}>
                        <Col span={8}>
                            <Form.Item label={t('kanban.cardEditor.estimatedTime')}>
                                <FieldRow>
                                    {/* The field holds minutes; the unit only
                                        decides how that number is shown and typed.
                                        Switching units therefore leaves the value
                                        alone and never rounds what is stored. */}
                                    <Form.Item
                                        name="estimatedMinutes"
                                        noStyle
                                        getValueProps={(minutes?: number) => ({
                                            value: minutesToUnit(minutes, estimateUnit),
                                        })}
                                        normalize={(value: number | null) =>
                                            unitToMinutes(value, estimateUnit)
                                        }
                                    >
                                        <InputNumber
                                            ref={estimateInputRef}
                                            min={0}
                                            max={estimateUnitSpec.max}
                                            step={estimateUnitSpec.step}
                                            precision={estimateUnitSpec.precision}
                                            formatter={formatEstimate}
                                            placeholder={t('kanban.cardEditor.estimatedTime')}
                                            aria-label={estimateInputLabel}
                                        />
                                    </Form.Item>
                                    <Hint label={estimateUnitHint}>
                                        <Button
                                            shape={'circle'}
                                            // `icon` rather than children: it is what
                                            // keeps the button a square next to the
                                            // text-shaped actual-time lock.
                                            icon={
                                                estimateUnit === 'pomodoro' ? (
                                                    <EstimateUnitIcon />
                                                ) : estimateUnit === 'hour' ? (
                                                    'h'
                                                ) : (
                                                    'm'
                                                )
                                            }
                                            onClick={switchEstimateUnit}
                                            aria-label={estimateUnitHint}
                                        />
                                    </Hint>
                                </FieldRow>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            {thisIsCreating ? undefined : (
                                <Form.Item label={t('kanban.cardEditor.actualSpentTime')}>
                                    <FieldRow>
                                        <PomodoroDot num={(card?.sessionIds ?? []).length} />
                                        <span
                                            style={{
                                                fontSize: 13,
                                                color: 'var(--pl-text-secondary)',
                                            }}
                                        >
                                            {formatTime(card?.spentTimeInHour.actual ?? 0)}
                                        </span>
                                        <Hint label={t('kanban.cardEditor.manageSessions')}>
                                            <Button
                                                shape={'circle'}
                                                icon={<Icon type={'inbox'} />}
                                                onClick={() => setSessionsOpen(true)}
                                                aria-label={t('kanban.cardEditor.manageSessions')}
                                            />
                                        </Hint>
                                    </FieldRow>
                                </Form.Item>
                            )}
                        </Col>
                        <Col span={8}>
                            {thisIsCreating ? undefined : (
                                <Form.Item
                                    label={
                                        isInDoneList
                                            ? t('kanban.cardEditor.completedTime')
                                            : t('kanban.cardEditor.lastCompletedTime')
                                    }
                                >
                                    <Form.Item name="completedTime" noStyle>
                                        <DatePicker
                                            showTime={true}
                                            format={'YYYY-MM-DD HH:mm'}
                                            placeholder={t(
                                                'kanban.cardEditor.completionPlaceholder'
                                            )}
                                            style={{ width: 200 }}
                                        />
                                    </Form.Item>
                                </Form.Item>
                            )}
                        </Col>
                    </Row>
                    <Form.Item label={t('kanban.cardEditor.labels')}>
                        <LabelEditor
                            key={labelEditorSession}
                            labels={cardLabels}
                            onChange={setCardLabels}
                            suggestions={labelSuggestions}
                            palette={labelPaletteDraft ?? labelColors}
                            onPaletteChange={setLabelPaletteDraft}
                        />
                    </Form.Item>
                </Form>
            </EditorContainer>
            <AppModal
                title={t('kanban.cardEditor.insertLink')}
                open={linkModalVisible}
                okText={t('kanban.cardEditor.insert')}
                cancelText={t('common.cancel')}
                width={360}
                onOk={confirmLink}
                onCancel={closeLinkModal}
                destroyOnHidden={true}
                getContainer={getPopupContainer}
            >
                <Input
                    autoFocus={true}
                    placeholder={t('kanban.cardEditor.title')}
                    value={linkText}
                    onChange={(e) => setLinkText(e.target.value)}
                    onPressEnter={onLinkTextPressEnter}
                    style={{ marginBottom: 8 }}
                />
                <Input
                    ref={linkUrlInputRef}
                    placeholder={'https://example.com'}
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    onPressEnter={confirmLink}
                />
            </AppModal>
            <CardMoveDialog
                open={moveOpen}
                cardId={card?._id}
                sourceListId={listId}
                onClose={() => setMoveOpen(false)}
                onMoved={onCancel}
            />
            <CardSessionsDialog
                open={sessionsOpen}
                cardId={card?._id}
                onClose={() => setSessionsOpen(false)}
            />
        </AppModal>
    );
});

interface CardEditorStateProps {
    listId: string;
    boardCards: { _id: string; labels?: CardLabel[] }[];
    isInDoneList: boolean;
    card?: Card;
    visible: boolean;
    labelColors: Array<string | null>;
    boardColorPalette: Array<string | null>;
    labelSuggestions: { name: string; color: string }[];
}

type CardEditorInputs = Pick<RootState['kanban'], 'boards' | 'lists' | 'cards'> & {
    editCard: RootState['kanban']['kanban']['editCard'];
    labelColors: Array<string | null>;
    boardColorPalette: Array<string | null>;
};

// The editor walks the whole board to build its label suggestions. Doing that
// on every store notification also returned fresh arrays, so the (usually
// closed) dialog re-rendered for unrelated dispatches. Cache the derived props
// until one of their inputs actually changes.
let lastCardEditorInputs: CardEditorInputs | undefined;
let lastCardEditorProps: CardEditorStateProps | undefined;

const mapCardEditorState = (state: RootState): CardEditorStateProps => {
    const { boards, lists, cards, kanban } = state.kanban;
    const { editCard } = kanban;
    const { labelColors, boardColorPalette } = state.timer;

    if (
        lastCardEditorInputs !== undefined &&
        lastCardEditorInputs.boards === boards &&
        lastCardEditorInputs.lists === lists &&
        lastCardEditorInputs.cards === cards &&
        lastCardEditorInputs.editCard === editCard &&
        lastCardEditorInputs.labelColors === labelColors &&
        lastCardEditorInputs.boardColorPalette === boardColorPalette &&
        lastCardEditorProps !== undefined
    ) {
        return lastCardEditorProps;
    }

    const { isEditing, _id, listId } = editCard;
    const labelMap = new Map<string, string>();
    const boardCards: { _id: string; labels?: CardLabel[] }[] = [];
    let boardId: string | undefined = undefined;
    for (const id of Object.keys(boards)) {
        if (boards[id].lists.includes(listId)) {
            boardId = id;
            break;
        }
    }

    if (boardId !== undefined) {
        for (const lId of boards[boardId].lists) {
            for (const cardId of lists[lId]?.cards ?? []) {
                const labels = cards[cardId]?.labels;
                boardCards.push({ labels, _id: cardId });
                for (const label of labels ?? []) {
                    if (!labelMap.has(label.name)) {
                        labelMap.set(label.name, label.color);
                    }
                }
            }
        }
    }

    const suggestions = Array.from(labelMap).map(([name, color]) => ({ name, color }));
    const result: CardEditorStateProps = {
        listId,
        boardCards,
        isInDoneList: boardId !== undefined && boards[boardId].doneList === listId,
        card: _id === undefined ? undefined : cards[_id],
        visible: isEditing,
        labelColors,
        boardColorPalette,
        labelSuggestions: suggestions,
    };

    lastCardEditorInputs = { boards, lists, cards, editCard, labelColors, boardColorPalette };
    lastCardEditorProps = result;
    return result;
};

export const CardInDetail = connect(
    mapCardEditorState,
    genMapDispatchToProp<
        CardActionTypes & Pick<TimerActionTypes, 'setLabelColors' | 'setBoardColorPalette'>
    >({
        ...actions,
        setLabelColors: timerActions.setLabelColors,
        setBoardColorPalette: timerActions.setBoardColorPalette,
        // Close the editor but KEEP `_id`/`listId`: the dialog is force-rendered,
        // so it stays mounted for the whole fade-out and keeps rendering this
        // card. Clearing the id here made `card` undefined in the very first
        // closing render -- the `Created: ...` line (gated on `card`) vanished
        // while the dialog was still visible, so the editor shrank during its
        // own close, and `isCreating` flipped to true. The id is replaced by
        // the next setEditCard anyway (a card click or the create action), so
        // nothing stale leaks into the next open.
        onCancel: () => (dispatch: any, getState: any) => {
            const { editCard } = getState().kanban.kanban;
            dispatch(kanbanActions.setEditCard(false, editCard.listId, editCard._id));
        },
    })
)(_CardInDetail);
