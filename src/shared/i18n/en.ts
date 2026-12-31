/**
 * The English catalog.
 *
 * This file is the single source of truth for the message keys: `MessageKey`,
 * `MessageArgs` and `PlainMessageKey` are derived from it (see `keys.ts`), and
 * `zh.ts` is typed as `CatalogShape<typeof en>` so a translation can neither
 * miss a key nor mistype an interpolation argument.
 *
 * Do not add `as const`: string leaves must stay `string`.
 *
 * Interpolation is done by writing the value as a function -- the parameters
 * are the contract the translation has to satisfy. Keep the existing positional
 * signatures, they are part of the public surface of `FEEDBACK_MESSAGES`.
 */

/** English has a singular and a plural form; the other catalogs ignore `count`. */
const plural = (count: number, one: string, other: string): string => (count === 1 ? one : other);

export const en = {
    app: {
        /** Product name. Intentionally identical in every language. */
        title: 'Pomodoro Logger Enhanced',
    },

    common: {
        ok: 'OK',
        cancel: 'Cancel',
        save: 'Save',
        delete: 'Delete',
        retry: 'Retry',
        choose: 'Choose',
        clear: 'Clear',
        reset: 'Reset',
        import: 'Import',
        edit: 'Edit',
        back: 'Back',
        start: 'Start',
        pause: 'Pause',
        /** Notice title for a failure that lost data; the specifics go in the body. */
        dataNotSaved: 'Data was not saved',
        dataNotSavedHint: 'Details were written to the log file.',
    },

    theme: {
        light: 'Light',
        dark: 'Dark',
    },

    window: {
        alwaysOnTopEnable: 'Enable always on top',
        alwaysOnTopDisable: 'Disable always on top',
        minimize: 'Minimize',
        maximize: 'Maximize',
        restore: 'Restore Down',
        close: 'Close',
    },

    search: {
        label: 'Search',
        expand: 'Expand search panel',
        regex: 'Regular expressions',
        regexOn: 'Use regular expressions',
        regexOff: 'Turn off regular expressions',
        regexInvalid: 'Invalid regular expression',
    },

    calendar: {
        month: {
            jan: 'Jan',
            feb: 'Feb',
            mar: 'Mar',
            apr: 'Apr',
            may: 'May',
            jun: 'Jun',
            jul: 'Jul',
            aug: 'Aug',
            sep: 'Sep',
            oct: 'Oct',
            nov: 'Nov',
            dec: 'Dec',
        },
        weekday: {
            sun: 'Sun',
            mon: 'Mon',
            tue: 'Tue',
            wed: 'Wed',
            thu: 'Thur',
            fri: 'Fri',
            sat: 'Sat',
        },
    },

    tour: {
        startGuide: 'Start guide',
        resumeGuide: 'Resume guide',
        help: 'Help',
        back: 'Back',
        exit: 'Exit tour',

        notNow: 'Not now',
        takeMeThere: 'Take me there',
        waiting: 'Waiting for the highlighted area to appear…',
        step: (current: number, total: number): string => `Step ${current} / ${total}`,
        timer: {
            start: 'This button starts the count-down timer. Press OK to continue (the tour will not start it for you).',
            pause: 'Clicking the same button again pauses the timer.',
            stop: 'You can stop the timer here',
            focus: 'Every pomodoro will be linked to the board you are focusing on',
            mode: 'There are focus sessions and rest sessions. You can click the button below to switch them.',
        },
        kanban: {
            switchTab:
                "Let's switch to the Kanban page (click the Kanban tab, or press OK to go there)",
            introOverview:
                'Kanban is a workflow management method designed to visualize your work. ' +
                'This is the overview page of all boards.',
            createClick: "Let's create a new board!",
            createConfirm: 'Give your board a name, save it, then press OK to continue.',
            enter: "Let's visit this board! (click the board)",
            boardLists: 'A board has 4 lists by default: backlog, todo, in progress and done.',
            boardCards:
                'Every list has its own cards. You can create new cards and move it between the lists',
            focusedList:
                'When focusing on this board, the related pomodoros are added to the cards ' +
                'from In Progress list',
            openCard: "Let's go to card configure page",
            estimation:
                'Pomodoro Logger Enhanced enables you to manage your time accurately. ' +
                'It will track your exact focusing time on this task.' +
                "Once you set your estimation, it's able to rate your estimation.",
        },
    },

    tabs: {
        timer: 'Pomodoro',
        kanban: 'Kanban',
        history: 'History',
        setting: 'Setting',
    },

    timer: {
        tray: {
            startFocusing: 'Start Focusing',
            startBreak: 'Start Break',
            pause: 'Pause',
            continue: 'Continue',
            finish: 'Finish',
            /** See `zh.timer.tray.finishWithMinimum`. */
            finishWithMinimum: (minutes: number): string => `Finish (${minutes}min)`,
            stop: 'Stop',
        },
        /** Hover text of the tray icon; it is also the icon's accessible name. */
        tooltip: {
            timeLeft: (minutes: number): string => `${minutes} min left`,
            lessThanMinuteLeft: 'less than 1 min left',
            focusActive: (time: string): string => `Focus · ${time}`,
            focusPaused: (time: string): string => `Focus paused · ${time}`,
            shortBreakActive: (time: string): string => `Short break · ${time}`,
            shortBreakPaused: (time: string): string => `Short break paused · ${time}`,
            longBreakActive: (time: string): string => `Long break · ${time}`,
            longBreakPaused: (time: string): string => `Long break paused · ${time}`,
            focusEnded: 'Focus finished · awaiting confirmation',
            shortBreakEnded: 'Short break finished · awaiting confirmation',
            longBreakEnded: 'Long break finished · awaiting confirmation',
        },
        warning: {
            noBoardTitle: 'No board selected',
            noBoardContent:
                'You are starting a focus session without selecting a board. ' +
                'The session cannot be linked to any board. Click OK to start anyway.',
            noFocusCardsTitle: 'No cards in In Progress',
            noFocusCardsContent:
                'The "In Progress" list of the selected board is empty. ' +
                'The focus session cannot be linked to any card. Click OK to start anyway.',
            stopTitle: 'Stop this focus session?',
            stopContent:
                'Stopping discards the focus time collected so far, and it cannot be recovered.',
            dontRemindAgain: "Don't remind me again",
        },
        /** Names the ending mask; a background click on it dismisses the mask. */
        maskLabel: 'Session ending',
        /** The board name in the timer sider: clicking it opens that board. */
        sider: {
            openBoard: 'Open board',
        },
        notify: {
            restEndedTitle: 'Resting session ended',
            focusEndedTitle: 'Focusing finished. Start resting.',
            completedToday: (count: number): string =>
                `Completed ${count} ${plural(count, 'pomodoro', 'pomodoros')} today. \n\n`,
        },
        controls: {
            pause: 'Pause (F6)',
            start: 'Start (F5)',
            finish: 'Finish',
            switchMode: 'Switch Mode (Shift + S)',
            stop: 'Stop',
            todayStats: "Today's Stats",
            switchTheme: 'Switch Theme',
            minimize: 'Minimize (F12)',
            compact: 'Compact (F11)',
            normal: 'Normal (F11)',
            toggleSider: 'Sidebar',
        },
        stats: {
            timeSpent: 'Time Spent',
            wordCloud: 'Word Cloud',
            pomodorosToday: 'Pomodoros Today',
            /** The current mode in the middle of the dial. */
            focusing: 'Focus',
            /** Mode name followed by today's pomodoro count; shared with the mini tooltip. */
            modeWithCount: (mode: string, count: number): string => `${mode} · 🍅 ${count}`,
        },
        saveFailed:
            'This pomodoro could not be saved. It will not appear in your history and no board or card was credited.',
        /**
         * Replaces the timer page when one of its children throws while
         * rendering. The session keeps running: the page is only redrawn.
         */
        error: {
            title: 'The timer page could not be drawn',
            body: 'The countdown keeps running in the background. Retrying redraws the page; the details are in the log file.',
            retry: 'Retry',
            remaining: 'Remaining',
        },
        session: {
            boardName: 'Board Name',
            confirm: 'Confirm',
            break: 'Break',
            finished: 'Session Finished',
            todayPomodoros: 'Today Pomodoros',
            startFocusing: 'Start Focusing',
            startLongBreak: 'Start Long Break',
            startShortBreak: 'Start Short Break',
            longBreak: 'Long Break',
            shortBreak: 'Short Break',
            extend5: 'Extend 5 minutes',
            extend10: 'Extend 10 minutes',
            noCard: 'No card',
            /** Accessible name of the card selector on the ending mask. */
            cardSelector: 'Choose a card',
            /** Count badge next to the card name on the ending mask. */
            cardCount: (count: number): string => `x ${count}`,
        },
        focusSelector: {
            placeholder: 'Choose a board',
            none: 'No board',
        },
        mini: {
            startNext: 'Start Next Session',
            expand: 'Expand (F12)',
            noBoard: 'No board',
            focusing: 'Focus',
            break: 'Break',
            finish: 'Finish',
            statePaused: (phase: string): string => `${phase} - Paused`,
            stateRunning: (phase: string): string => `${phase} - Running`,
        },
    },

    kanban: {
        page: {
            overviewTitle: 'Boards Overview',
            sortedBy: 'Sorted by:',
            sortRecent: 'Last Visit',
            sortCreated: 'Created Time',
            sortAlpha: 'Alphabet',
            sortSpent: 'Spent Time',
            sortRemaining: 'Remaining Time',
            ascending: 'Ascending',
            descending: 'Descending',
            boardScope: 'Board visibility',
            activeBoards: 'Active',
            hiddenBoards: (count: number): string => `Hidden (${count})`,
            viewMode: 'View mode',
            boardView: 'Board',
            tableView: 'Table',
            noActiveBoards: 'No active boards',
            noHiddenBoards: 'No hidden boards',
            noMatchingBoards: 'No matching boards',
            cardView: 'Card view',
            cardTitleOnly: 'Title only',
            cardPreview: 'Preview (limited height)',
            cardFull: 'Full content',
            created: 'Created',
            /** Accessible names of icon-only controls on this page. */
            addBoard: 'Create a new board',
            addList: 'Add a list',
            addCard: 'Add a card',
            editBoard: 'Edit board',
        },
        overview: {
            boardName: 'Board Name',
            estimatedLeft: 'Estimated Left Time',
            spentTime: 'Spent Time',
            pomodoros: 'Pomodoros',
            meanError: 'Mean Estimate Error',
            trend: 'Trend',
        },
        boardMarks: {
            trigger: 'Board mark',
            triggerWithIcon: (icon: string): string => `Board mark · ${icon}`,
            panel: 'Board mark',
            iconsLabel: 'Icon',
            noIcon: 'No icon',
            colorLabel: 'Color',
            defaultColor: 'Default',
            styleLabel: 'Color style',
            styleNone: 'No style',
            styleStripe: 'Left stripe',
            styleTint: 'Tint background',
            styleBorder: 'Tinted border',
            iconSections: {
                general: 'General',
            },
            icons: {
                read: 'Reading',
                idea: 'Ideas',
                code: 'Code',
                work: 'Work',
                life: 'Life',
                health: 'Health',
                focus: 'Focus',
                goal: 'Goals',
                project: 'Project',
                achievement: 'Achievement',
                rest: 'Rest',
                gift: 'Gift',
                team: 'Team',
                shopping: 'Shopping',
                study: 'Study',
                research: 'Research',
                tool: 'Tools',
                writing: 'Writing',
                schedule: 'Schedule',
                finance: 'Finance',
                travel: 'Travel',
                music: 'Music',
                photo: 'Photography',
                mood: 'Mood',
            },
        },
        cardMarks: {
            trigger: 'Card mark',
            triggerWithIcon: (icon: string): string => `Card mark · ${icon}`,
            panel: 'Card mark',
        },
        boardEditor: {
            createTitle: 'Create a new board',
            editTitle: 'Edit',
            create: 'Create',
            name: 'Name',
            namePlaceholder: 'e.g. Reading notes',
            description: 'Description',
            descriptionPlaceholder: 'What is this board for?',
            nameRequired: 'Please input the name of board!',
            nameTooLong: 'Max length of name is 48',
            duplicate: (name: string): string => `Board "${name}" already exists`,
            hide: 'Hide',
            show: 'Show',
            /** Tooltip of the visibility toggle; describes the state, not the click. */
            hiddenHint:
                'Hidden boards are left out of the overview and the Timer board picker. History keeps their name.',
            edit: 'Edit',
            preview: 'Preview',
        },
        list: {
            focused: 'Focused List',
            done: 'Done List',
            menu: 'List actions',
            cardCount: (count: number): string => `${count} ${plural(count, 'Card', 'Cards')}`,
        },
        dragFailed: 'Could not move the card. The board was reloaded.',
        cardPicker: {
            title: (board: string): string => `Choose a card · ${board}`,
            noCard: 'No card',
            cancel: 'Cancel',
            empty: 'This board has no cards yet',
            untitled: '(Untitled)',
        },
        cardMove: {
            button: 'Move to…',
            listTitle: (board: string): string => `Move to · ${board}`,
            sessions: (count: number): string =>
                `${count} ${plural(count, 'pomodoro', 'pomodoros')} will move with this card`,
            shared: (count: number): string =>
                `${count} of them are also counted by other cards and will leave those cards first`,
            irreversible: 'This cannot be undone.',
            cancel: 'Cancel',
            confirm: 'Move',
            moved: (from: string, to: string): string => `Card moved from ${from} to ${to}`,
            failed: (detail: string): string =>
                'Could not move the card' + (detail ? `: ${detail}` : ''),
        },
        boardPicker: {
            title: 'Choose a board',
            search: 'Search boards…',
            sortCreated: 'Created time',
            sortVisited: 'Last visit',
            sortName: 'Name',
            none: 'No board',
            empty: 'No matching boards',
            hidden: 'Hidden',
        },
        unassigned: {
            button: (count: number): string => `Unassigned pomodoros (${count})`,
            title: (board: string): string => `Unassigned pomodoros · ${board}`,
            empty: 'No pomodoros are waiting for a card',
            loadFailed: 'Could not load the unassigned pomodoros',
        },
        boardless: {
            button: (count: number): string => `Pomodoros without a board (${count})`,
            title: 'Pomodoros without a board',
            empty: 'No pomodoros are missing a board',
            loadFailed: 'Could not load the pomodoros without a board',
        },
        cardSessions: {
            title: (card: string): string => `Pomodoros · ${card}`,
            empty: 'No pomodoros on this card yet',
            loadFailed: 'Could not load the pomodoros of this card',
        },
        cardEditor: {
            createTitle: 'Create a new card',
            editTitle: 'Edit',
            titleRequired: 'Please input the title of card!',
            title: 'Title',
            titlePlaceholder: 'e.g. Read One Hundred Years of Solitude',
            description: 'Description',
            descriptionPlaceholder: 'Add details, steps, or links…',
            estimatedTime: 'Estimated Time',
            estimatedTimeWithUnit: (unit: string): string => `Estimated Time (${unit})`,
            estimateUnitHour: 'hours',
            estimateUnitMinute: 'minutes',
            estimateUnitPomodoro: 'pomodoros',
            estimateUnitHint: (current: string, next: string): string =>
                `Estimated time unit: ${current}; click to switch to ${next}`,
            actualSpentTime: 'Actual Spent Time',
            manageSessions: 'Manage pomodoros',
            completedTime: 'Completed Time',
            lastCompletedTime: 'Last Completed Time',
            completionPlaceholder: 'Completion time',
            labels: 'Labels',
            edit: 'Edit',
            preview: 'Preview',
            insertLink: 'Insert link',
            insert: 'Insert',
            ctrlEnter: 'Ctrl+Enter',
            checkbox: 'Insert task checkbox - [ ] (Ctrl+L)',
            bold: 'Toggle bold **text** (Ctrl+B)',
            italic: 'Toggle italic *text* (Ctrl+I)',
            strikethrough: 'Toggle strikethrough ~~text~~ (Ctrl+Shift+X)',
            link: 'Insert link [text](URL) (Ctrl+K)',
        },
        card: {
            created: 'Created',
            completed: 'Completed',
            lastCompleted: 'Last completed',
        },
        labelEditor: {
            color: 'Color:',
            remove: 'Remove label',
            namePlaceholder: 'Label name',
            selectColor: (color: string) => `Use color ${color}`,
            editColor: (color: string) => `Edit color ${color}`,
            editColorHint: 'Click again to edit',
            colorSlot: (index: number) => `Color slot ${index}`,
            restoreDefault: 'Restore default',
            clearColor: 'Clear color',
            addColor: (index: number) => `Add color ${index}`,
        },
        brief: {
            accuracy: 'Estimate accuracy',
            pin: 'Pin this board',
        },
        defaultList: {
            backlog: 'Backlog',
            todo: 'TODO',
            inProgress: 'In Progress',
            done: 'Done',
        },
        demoCard: {
            welcome: 'Welcome✨',
            content:
                'This is a #demo Card 🎈. \n' +
                '## Usage \n\n' +
                '- **Draggable**\n' +
                '- Support **Markdown**\n' +
                '- Click to edit content\n' +
                '- Ctrl+Enter to save card\n' +
                '- Click label to filter card\n' +
                '\n### Try it yourself!\n\n' +
                '[ ] Drag this card to In Progress\n' +
                '[ ] Edit me in Markdown\n' +
                '[ ] Set estimated time',
        },
    },

    history: {
        all: 'All',
        allTime: 'All time',
        pomodorosToday: 'Pomodoros Today',
        pomodorosThisWeek: 'Pomodoros This Week',
        pomodorosThisMonth: 'Pomodoros This Month',
        loadFailed: (detail: string): string =>
            'Failed to load history data' + (detail ? `: ${detail}` : ''),
        noData: 'No Data',
        noRecords: 'No pomodoro records in this period',
        boardFilter: 'Set Board Filter',
        allBoards: 'All Boards',
        manage: 'Manage',
        sessionEditor: {
            title: (date: string): string => `Pomodoros on ${date}`,
            all: 'All',
            unassigned: 'No card',
            noBoard: 'No board',
            noBoardValue: 'No board',
            unknownBoard: 'Unknown board',
            unassignedCard: 'No card',
            cardMore: (title: string, count: number): string => `${title} +${count}`,
            selectAll: 'Select all',
            selected: (count: number): string =>
                `${count} ${plural(count, 'pomodoro', 'pomodoros')} selected`,
            selectRow: (time: string): string => `Select the pomodoro at ${time}`,
            delete: 'Delete',
            undoDelete: 'Undo',
            batchBoard: 'Set board',
            batchCard: 'Set card',
            batchCardNeedsBoard: 'Pick pomodoros of one board first',
            save: 'Save',
            cancel: 'Cancel',
            nothingToSave: 'Nothing has changed',
            confirmTitle: 'Apply these changes?',
            confirmBody: (changed: number, deleted: number): string =>
                `${changed} ${plural(changed, 'pomodoro', 'pomodoros')} will be updated, ${deleted} deleted. Deletion cannot be undone.`,
            saved: 'Pomodoros updated',
            saveFailed: (detail: string): string =>
                'Could not update pomodoros' + (detail ? `: ${detail}` : ''),
            discardTitle: 'Discard unsaved changes?',
            discardBody: 'Closing now loses the edits you have not saved.',
            empty: 'No pomodoros on this day',
            loadMore: 'Load more',
            loadMoreRemaining: (count: number): string => `Load more (${count} left)`,
            loading: 'Loading pomodoros…',
            recordMissing: 'That pomodoro could not be loaded',
        },
    },

    chart: {
        trend: 'TREND',
        sankey: {
            title: 'Sankey Diagram',
            focused: 'Focused',
            distracted: 'Distracted',
            untitled: '(Untitled)',
            exitHint: '(Click the background or press Esc to exit)',
        },
        treemap: {
            boards: 'Boards',
            applications: 'Applications',
            others: 'Others',
            boardSeries: 'Board Hours',
            applicationSeries: 'Application Hours',
        },
        timeline: {
            summary: (count: number, from: string, to: string): string =>
                `${count} ${plural(count, 'pomodoro', 'pomodoros')} · ${from}–${to}`,
            block: (board: string, from: string, to: string, minutes: number): string =>
                `${board} · ${from}–${to} · ${minutes} min`,
            period: (hours: string, peak: string): string =>
                `${hours} h in this period · busiest ${peak}`,
            bucket: (from: string, to: string, hours: string): string =>
                `${from}–${to} · ${hours} h`,
        },
    },

    /** Import validation report (`shared/dataTransfer/validate.ts`). */
    guard: {
        expect: {
            nonEmptyString: 'a non-empty string',
            finiteNumber: 'a finite number',
            stringArray: 'an array of strings',
            array: 'an array',
            object: 'an object',
        },
        describe: {
            null: 'null',
            array: 'an array',
            object: 'an object',
            type: (type: string): string => `a ${type}`,
            emptyStrings: 'an array of empty strings',
            entry: (index: number, found: string): string =>
                `an array whose entry ${index} is ${found}`,
        },
        import: {
            overflow: (count: number): string => `and ${count} more problem(s) not listed`,
            missing: (expectation: string): string => `is missing; ${expectation} is required`,
            mismatch: (expectation: string, found: string): string =>
                `should be ${expectation}, but is ${found}`,
            array: (found: string): string => `should be an array, but is ${found}`,
            object: (found: string): string => `should be an object, but is ${found}`,
            finiteNumber: (found: string): string => `should be a finite number, but is ${found}`,
            fileNotObject: (found: string): string =>
                `the file must contain an object, but it contains ${found}`,
            missingSpentTime: 'is missing; an object with "actual" and "estimated" is required',
            refersToCard: (id: string): string => `refers to card ${id}, which is not in the file`,
            refersToList: (id: string): string => `refers to list ${id}, which is not in the file`,
        },
    },

    dataRepair: {
        title: 'Check & Repair Data',
        intro:
            'Pick what to fix. Restoring a card puts it back into a list you choose; ' +
            'nothing is deleted by restoring.',
        empty: 'Nothing to fix',
        loading: 'Checking data…',
        cards: (count: number): string => `Cards (${count})`,
        cardWithId: (title: string, id: string): string => `${title} · (card id: ${id})`,
        listWithId: (title: string, id: string): string => `${title} · (list id: ${id})`,
        detachedGroup: (count: number): string => `From deleted boards / lists (${count})`,
        orphanGroup: (count: number): string => `Not in any list (${count})`,
        lists: (count: number): string => `Lists (${count})`,
        listNote:
            'The board they belonged to is gone, so these lists no longer appear anywhere. ' +
            'Deleting a list does not delete its cards.',
        moves: (count: number): string => `Move records (${count})`,
        movesNote: (count: number): string =>
            `They involve ${count} ${plural(count, 'card', 'cards')} and point at rows that no longer exist.`,
        dangling: (count: number): string => `Dangling references (${count})`,
        danglingNote:
            'Repairing removes only the references; no card, list or pomodoro is deleted.',
        danglingBoardLists: (owner: string, ownerId: string, count: number): string =>
            `${owner} · (board id: ${ownerId}) · ${count} invalid list ` +
            plural(count, 'reference', 'references'),
        danglingListCards: (owner: string, ownerId: string, count: number): string =>
            `${owner} · (list id: ${ownerId}) · ${count} invalid card ` +
            plural(count, 'reference', 'references'),
        danglingCardSessions: (owner: string, ownerId: string, count: number): string =>
            `${owner} · (card id: ${ownerId}) · ${count} invalid pomodoro ` +
            plural(count, 'reference', 'references'),
        danglingCardId: (id: string): string => `(card id: ${id})`,
        danglingListId: (id: string): string => `(list id: ${id})`,
        danglingPomodoroId: (id: string): string => `(pomodoro id: ${id})`,
        invalidBoardSessions: (count: number): string =>
            `Pomodoros with an invalid board (${count})`,
        invalidBoardFixable: (count: number): string => `Can be fixed automatically (${count})`,
        invalidBoardBlocked: (count: number): string => `Handle their cards first (${count})`,
        invalidBoardBlockedNote:
            'Their cards are not in any live list, or their cards sit on different boards. ' +
            'Restoring a card places the pomodoro on the chosen board; deleting the card turns ' +
            'the pomodoro into one without a board, which can be handled in the boards overview.',
        invalidBoardFixableRow: (
            id: string,
            time: string,
            boardName: string,
            boardId: string
        ): string => `(pomodoro id: ${id}) ${time} → ${boardName} (board id: ${boardId})`,
        invalidBoardBlockedRow: (id: string, time: string, cards: string, reason: string): string =>
            `(pomodoro id: ${id}) ${time} → ${cards} · ${reason}`,
        invalidBoardCardJoin: ', ',
        invalidBoardReasonDetached: 'from deleted boards / lists',
        invalidBoardReasonOrphan: 'not in any list',
        invalidBoardReasonAmbiguous: 'cards on different boards',
        selectAll: 'Select all',
        restore: 'Restore',
        restoreSelected: (count: number): string => `Restore selected (${count})`,
        restored: (count: number): string => `${count} ${plural(count, 'card', 'cards')} restored`,
        restoreFailed: 'Could Not Restore Cards',
        restoreFailedDetail: (restored: number, detail: string): string =>
            `${restored} ${plural(restored, 'card', 'cards')} were restored before the failure: ` +
            detail,
        applySelected: (): string => `Apply`,
        applying: 'Applying…',
        selected: (count: number): string => `${count} selected`,
        sessions: (count: number): string => `${count} ${plural(count, 'pomodoro', 'pomodoros')}`,
        noRecord: 'No time recorded',
        untitled: '(Untitled)',
        showAll: (count: number): string => `Show all (${count} more)`,
        moreIds: (count: number): string => `Show more (${count} more)`,
        confirmTitle: 'Apply these fixes?',
        confirmDelete: 'Will be deleted:',
        confirmRepair: 'Will be repaired:',
        confirmCards: (count: number): string => `${count} ${plural(count, 'card', 'cards')}`,
        confirmLists: (count: number): string => `${count} ${plural(count, 'list', 'lists')}`,
        confirmMoves: (count: number): string =>
            `${count} ${plural(count, 'move record', 'move records')}`,
        confirmRefs: (count: number): string =>
            `${count} ${plural(count, 'reference', 'references')}`,
        confirmBoardSessions: (count: number): string =>
            `${count} ${plural(count, 'pomodoro', 'pomodoros')} with an invalid board`,
        confirmNote: 'Deleting cannot be undone. Pomodoros are not deleted.',
        confirmOk: 'Apply',
        appHoursMismatch: (count: number): string => `App hours mismatch (${count})`,
        appHoursNote: (count: number): string =>
            `${count} ${plural(count, 'pomodoro', 'pomodoros')} have app hours that ` +
            'do not add up to their total.',
        appHoursOpen: 'Calibrate app hours',
        done: (
            cards: number,
            lists: number,
            moves: number,
            refs: number,
            fixedBoardSessions: number
        ): string =>
            `Removed ${cards} ${plural(cards, 'card', 'cards')} and ` +
            `${lists} ${plural(lists, 'list', 'lists')}, dropped ` +
            `${moves} ${plural(moves, 'move record', 'move records')}, repaired ` +
            `${refs} ${plural(refs, 'reference', 'references')}` +
            (fixedBoardSessions > 0
                ? `, fixed the board of ${fixedBoardSessions} ${plural(fixedBoardSessions, 'pomodoro', 'pomodoros')}`
                : ''),
        failed: 'Could Not Repair Data',
        failedDetail: (detail: string): string => `The data could not be repaired: ${detail}`,
    },

    appHours: {
        title: 'Calibrate App Hours',
        button: 'Calibrate app hours',
        intro:
            'Pomodoros whose app breakdown no longer adds up to their own total. ' +
            'Calibrating rescales the breakdown proportionally; pomodoro totals and ' +
            'every other statistic stay unchanged.',
        empty: 'Every pomodoro already adds up',
        loading: 'Reading pomodoros…',
        over: (count: number): string => `App time exceeds the total (${count})`,
        overNote: (duration: string): string =>
            `Together they add ${duration} more than the pomodoros themselves.`,
        under: (count: number): string => `App time falls short of the total (${count})`,
        underNote: (duration: string): string =>
            `Together they add ${duration} less. This can be a hand-edited pomodoro, ` +
            'so the group starts unchecked.',
        missing: (count: number): string => `No app breakdown (${count})`,
        missingNote: (duration: string): string =>
            `${duration} of pomodoro time cannot be attributed to any app. These are left untouched.`,
        missingSummary: (count: number): string =>
            `App time adds up, but ${count} ${plural(count, 'pomodoro', 'pomodoros')} ` +
            `${count === 1 ? 'has' : 'have'} no app breakdown`,
        sessionWithId: (id: string, time: string): string => `(pomodoro id: ${id}) ${time}`,
        moreInLog: (count: number): string =>
            `${count} more ${plural(count, 'entry', 'entries')} — see the log for all entries`,
        sessionTotal: 'Total',
        appTotal: 'Apps',
        deltaMore: 'more',
        deltaLess: 'less',
        deltaUnattributed: 'unattributed',
        seconds: (value: string): string => `${value}s`,
        minutes: (value: number): string => `${value}m`,
        minutesSeconds: (minutes: number, seconds: number): string => `${minutes}m ${seconds}s`,
        hours: (value: number): string => `${value}h`,
        hoursMinutes: (hours: number, minutes: number): string => `${hours}h ${minutes}m`,
        selectGroup: 'Select',
        selected: (count: number): string =>
            `${count} ${plural(count, 'pomodoro', 'pomodoros')} selected`,
        apply: (): string => `Calibrate`,
        applying: 'Calibrating…',
        confirmTitle: 'Calibrate these pomodoros?',
        confirmOver: (count: number): string =>
            `${count} ${plural(count, 'pomodoro', 'pomodoros')} will have their app time scaled down.`,
        confirmUnder: (count: number): string =>
            `${count} ${plural(count, 'pomodoro', 'pomodoros')} will have their app time scaled up.`,
        confirmNote: 'Pomodoro totals, the calendar and board statistics stay unchanged.',
        confirmOk: 'Calibrate',
        done: (repaired: number, skipped: number): string =>
            `Calibrated ${repaired} ${plural(repaired, 'pomodoro', 'pomodoros')}` +
            (skipped > 0 ? `, skipped ${skipped}` : ''),
        failed: 'Could Not Calibrate App Hours',
        failedDetail: (detail: string): string => `Nothing was changed: ${detail}`,
        scanFailed: 'Could Not Read Pomodoros',
    },

    settings: {
        /** Accessible name of the section list in `SettingNav`. */
        sectionsLabel: 'Settings sections',
        sections: {
            timer: 'Timer',
            appearance: 'Appearance',
            notification: 'Notifications',
            shortcuts: 'Shortcuts',
            system: 'System',
            about: 'About',
        },
        /** Group headings inside a section. */
        group: {
            durations: 'Durations',
            auto: 'Automation',
            focus: 'Focus',
            transparency: 'Transparency',
            background: 'Background',
            calendar: 'Calendar',
            alerts: 'Alerts',
            general: 'General',
            startupWindow: 'Startup & Window',
        },
        /** The numeric editor shared by every slider. */
        slider: {
            editValue: (label: string): string => `Edit ${label}`,
            editValueFallback: 'Edit value',
        },
        language: {
            system: 'Follow system',
            /** Language names are written in their own language, in both catalogs. */
            zh: '简体中文',
            en: 'English',
        },
        shortcuts: {
            title: 'Keyboard Shortcuts',
            disclaimer: 'These shortcuts are built into the app and cannot be changed yet.',
            group: {
                navigation: 'Navigation',
                window: 'Window',
                timer: 'Timer',
                kanban: 'Kanban',
                editors: 'Editors',
                statistics: 'Statistics',
            },
            nextTab: 'Switch to the next tab',
            previousTab: 'Switch to the previous tab',
            toggleCompact: 'Toggle compact mode',
            toggleMini: 'Toggle the mini mode',
            quit: 'Quit the app',
            startSession: 'Start or resume the current session',
            pauseSession: 'Pause the current session',
            switchMode: 'Switch between focus and break',
            newBoard: 'Create a new board',
            backToBoardList: 'Go back to the board list or the Timer page',
            searchCards: 'Search cards in the board view',
            saveEditor: 'Save the card or board being edited',
            devTools: 'Open the developer tools',
            closeDiagram: 'Close the fullscreen diagram',
        },
        system: {
            language: 'Language',
            languageHint: 'Applies immediately, including the tray menu and desktop notifications.',
            compactAlwaysOnTop: 'Keep Compact Window Always On Top',
            startOnBoot: 'Start On Boot',
            hardwareAcceleration: 'Hardware Acceleration',
            hardwareAccelerationHint:
                'Turn this on if the window stops rendering or feels sluggish.',
            unloadOnCloseToTray: 'Release Page Memory in Tray',
            unloadOnCloseToTrayHint:
                'Closing the window to the tray stops the history statistics right away and ' +
                'releases the other pages after 30 seconds. Reopening rebuilds them, and ' +
                'history recalculates.',
            update: 'Update',
            autoUpdate: 'Automatically check for updates',
            autoUpdateHint: 'Looks for a new version when the app starts.',
            autoDownload: 'Download updates automatically',
            autoDownloadHint:
                'Updates use network bandwidth; turn this off on a metered connection.',
            checkUpdate: 'Check Update',
            dataManagement: 'Data Management',
            dataBackup: 'Backup & Maintenance',
            dataManagementHint: 'Export, import, or merge data backups.',
            dataRepair: 'Data Repair',
            dataRepairHint: 'Check and repair your data, or calibrate app hours.',
            deleteAllHint:
                'Sessions and boards are deleted; your settings are kept. ' +
                'This cannot be undone.',
            openDataFolder: 'Open Data Folder',
            logging: 'Logging',
            logLevel: 'Log Level',
            logLevelHint:
                'Applies immediately. Debug records what the app does in the background — ' +
                'keep it on Info unless you are reporting a problem.',
            logLevelDebug: 'Debug',
            logLevelInfo: 'Info',
            logLevelWarn: 'Warn',
            logLevelError: 'Error',
            logFolder: 'Log Folder',
            logFolderHint: 'Where the app writes its log files.',
            openLogFolder: 'Open Log Folder',
            exportData: 'Export Data',
            importData: 'Import Data',
            mergeData: 'Merge Data',
            checkData: 'Check & Repair Data',
            deleteAllData: 'Delete All Data',
        },
        reset: {
            group: 'Reset',
            hint: 'Puts every setting back to its factory value. Custom themes, the wallpaper, the distracting app list, the label palette and custom reminder sounds are cleared; sessions and boards are kept.',
            button: 'Reset All Settings',
            confirmTitle: 'Reset all settings?',
            confirmContent:
                'Custom themes, the wallpaper, the distracting app list, the label palette and ' +
                'every custom reminder sound will be cleared. Sessions and boards are kept. ' +
                'This cannot be undone.',
            done: 'Settings restored to their defaults.',
        },
        timer: {
            focusDuration: 'Focus Duration',
            shortBreak: 'Short Break',
            longBreak: 'Long Break',
            minFinish: 'Minimum Focus Time before Finish',
            /**
             * Keyed for what the user sees; the persisted setting is still
             * `autoStartWork` (see `docs/i18n.md`). Rename that field only
             * together with a migration, or existing settings are dropped.
             */
            autoStartFocus: 'Auto-start Focus',
            autoStartFocusHint:
                'Starts the next focus session when a break ends, with nothing to confirm.',
            autoStartBreak: 'Auto-start Break',
            autoStartBreakHint:
                'Confirms the finished focus session and starts the next break on its own. ' +
                'Without a card pick, the pomodoro is credited to the first In Progress card ' +
                'of the current board.',
            distracting: 'Distracting App Setting',
            configure: 'Configure…',
        },
        appearance: {
            theme: 'Theme',
            mode: 'Mode',
            lightTheme: 'Light Theme',
            darkTheme: 'Dark Theme',
            customTheme: 'Custom Theme',
            switchToTheme: (name: string): string => `Switch to the ${name} theme`,
            followSystem: 'Follow System',
            contentOpacity: 'Content Opacity',
            contentOpacityHint:
                'Affects the title bar and every page, including text, icons, dialogs and toasts.',
            backgroundOpacity: 'Background Opacity',
            backgroundOpacityHint:
                'Affects the window background only; text keeps its own opacity.',
            wallpaper: 'Background Wallpaper',
            wallpaperOpacity: 'Wallpaper Opacity',
            calendarBaseColor: 'Calendar Heatmap Color',
            calendarBaseColorHint:
                'Sets the color of the calendar cells; busier days are drawn darker.',
            chartUsesBoardColors: 'Charts Use Board Colors',
            chartUsesBoardColorsHint:
                'When off, the time treemap and timeline use the default palette and ignore board colors chosen by hand.',
        },
        notification: {
            screenshot: 'Screenshot',
            screenshotHint: 'Takes a screenshot every 5 minutes while a session is running.',
            focusStartWarning: 'Focus Start Warning',
            focusStartWarningHint:
                'Asks for a confirmation before starting a focus session without a board.',
            stopWarning: 'Stop Warning',
            stopWarningHint:
                'Asks for a confirmation before stopping a running focus session, so a stray click does not lose its progress.',
            audio: 'Sound',
            /** Persisted field is still `workSoundPath`; see `settings.timer.autoStartFocus`. */
            focusSound: 'Focus Completion Alert',
            shortBreakSound: 'Short Break Completion Alert',
            longBreakSound: 'Long Break Completion Alert',
            testSound: 'Test',
            chooseSound: 'Choose File',
            restoreSound: 'Reset',
            defaultSound: 'Default',
            soundFailed: (name: string): string =>
                `Cannot play ${name}; the default chime is used instead.`,
            volume: 'Volume',
            desktop: 'Desktop',
            desktopNotification: 'Desktop Notification',
            desktopNotificationHint:
                'Shows a system notification when a session finishes or an update finishes downloading.',
            returnToTimerOnSessionEnd: 'Return to the Timer When a Session Ends',
            returnToTimerOnSessionEndHint:
                'When off, the ending prompt within the app will appear over the old page without switching pages.',
            openWindowOnSessionEnd: 'Open the Window When a Session Ends',
            openWindowOnSessionEndHint:
                'Brings the window back and shows the confirmation when a focus or break ' +
                'session ends while it is in the tray. When off, only the tray icon and the ' +
                'desktop notification announce it.',
        },
        about: {
            hint: 'A time logger that meets the Pomodoro technique and a kanban board.',
            feedback: 'Feedback',
            github: 'View the project on GitHub',
            version: (version: string): string => `Version v${version}`,
            updates: 'Updates',
            whatsNew: "What's new",
            releaseNotes: 'Release page',
            license: 'License',
            licenseName: 'GPL-3.0 License',
            updateChecking: 'Checking for updates…',
            updateLatest: 'You are on the latest version',
            updateAvailable: (version: string): string => `Version v${version} is available`,
            updateSkipped: 'Update checks are off for development builds',
            updateFailed: 'Could not check for updates',
        },
        distracting: {
            title: 'Distracting App Setting',
            regexp: 'RegExp',
            app: 'App',
            appPlaceholder: 'App RegExp',
            titleLabel: 'Title',
            titlePlaceholder: 'Title RegExp',
            remove: 'Delete',
            addField: 'Add field',
        },
    },

    /**
     * Copy that belongs to the main process: the tray, native dialogs and the
     * update pipeline. The renderer never renders these directly.
     */
    native: {
        tray: {
            open: 'Open',
            quit: 'Quit',
        },
        dialog: {
            crashTitle: 'Pomodoro Logger Enhanced stopped unexpectedly',
            crashBody: (logDir: string): string =>
                'The application hit an unrecoverable error and has to close.\n\n' +
                `Details were written to:\n${logDir}`,
            migrationTitle: 'Database migration failed',
            migrationBody: (error: string): string =>
                'Pomodoro Logger Enhanced could not migrate the old database.\n\n' +
                'The original .nedb files were left untouched. ' +
                'Please back up the db folder and report this error:\n\n' +
                error,
        },
        fileFilter: {
            json: 'JSON',
            allFiles: 'All Files',
            images: 'Images',
            audio: 'Audio',
        },
        importNotJson: (detail: string): string =>
            'the file is not valid JSON: ' +
            detail +
            ' (check that the file was not renamed from .json)',
        updater: {
            notPackaged: 'Update check is only available in the installed application',
            artifactsMissing:
                'The release artifacts are still being uploaded, please try again later',
        },
    },

    /**
     * User facing feedback copy.
     *
     * Only the strings that are shared between files, or that describe one flow
     * in several steps (the update pipeline), live here: keeping them together
     * is what makes "same situation -> same wording" enforceable. Whole-screen
     * copy stays next to its screen.
     */
    /**
     * The full-window error page. Rendered outside `ConfigProvider` and
     * without React state libraries, so it can appear when nothing else works.
     */
    crash: {
        title: 'Pomodoro Logger Enhanced stopped working',
        body: 'Something in the interface failed. Every pomodoro recorded so far is safe in the database.',
        hint:
            'The error was written to the log file. Restarting usually brings the app back; ' +
            'if it keeps happening, open the log folder and attach the files to a bug report.',
        restart: 'Restart',
        quit: 'Quit',
        feedback: 'Report Issue',
        copy: 'Copy Details',
        copied: 'Copied',
        details: 'Technical Details',
        logFolder: 'Open Log Folder',
        logLocation: (dir: string): string => `Logs: ${dir}`,
        session: (id: string): string => `Log session: ${id}`,
        noticeTitle: 'Something went wrong',
        noticeHint: 'Details were written to the log file. This error is reported once per run.',
    },

    feedback: {
        /** Cards / kanban board actions. */
        kanban: {
            startFocusing: 'Start Focusing',
            paused: 'Paused',
            labelExists: 'Label already exists',
            cannotDeleteList: 'Cannot delete the focused / done list.',
            /**
             * Delete confirmations. The name travels with the dialog so the
             * question names the thing about to disappear -- "Are you sure?"
             * alone left the user guessing which list or card the menu item
             * belonged to.
             */
            deleteListConfirm: (title: string): string => `Delete list "${title}"?`,
            deleteListDetail: 'Every card in this list will be deleted too.',
            deleteCardConfirm: (title: string): string => `Delete card "${title}"?`,
            deleteCardDetail: 'This cannot be undone.',
            deleteBoardConfirm: (name: string): string => `Delete board "${name}"?`,
            deleteBoardDetail: 'Every list and card of this board will be deleted too.',
        },
        /** Timer actions. */
        timer: {
            /**
             * A mode switch was asked for while a session is in the way (Shift+S
             * or the work/rest icon). Both the reason and the way out depend on
             * the state: a running session has to be paused or stopped first, a
             * paused one continued or stopped.
             */
            cannotSwitchMode:
                'Cannot switch modes while a session exists — finish or stop it first.',
            /**
             * A focus session was finished before the configured minimum
             * (`Setting.minFinishDuration`, adjustable on the settings page) had
             * passed. The number travels with the toast so the wording can never
             * promise a different time than the guard enforces.
             */
            finishTooEarly: (minMinutes: number): string =>
                `Focus at least for ${minMinutes} ${plural(minMinutes, 'minute', 'minutes')} to finish`,
        },
        /** Statistic views. */
        statistics: {
            sankeyOutdated:
                'Cannot plot Sankey Diagram. ' +
                'Chosen pomodoro was recorded in a version that lacks of required data',
        },
        /** In place confirmations. */
        confirm: {
            defaultTitle: 'Are you sure?',
        },
        /** Settings page. */
        setting: {
            restartToApply: 'Restart App to Apply Changes',
            screenshotRestart: 'Screenshot setting change needs restart to be applied',
            hardwareAccelerationRestart:
                'Hardware acceleration setting change needs restart to be applied',
            openDataDirFailed: 'Could Not Open Data Folder',
            openDataDirFailedDetail: (reason: string): string =>
                `The data folder could not be opened: ${reason}`,
            openLogDirFailed: 'Could Not Open Log Folder',
            openLogDirFailedDetail: (reason: string): string =>
                `The log folder could not be opened: ${reason}`,
            importConfirm: 'Replace current data?',
            importConfirmNote:
                'The selected file will replace all current data. Current data will not be kept.',
            merging: 'Preparing merge…',
            mergeDone: 'Data merged',
            mergeFailed: 'Merge Failed',
            mergeFailedDetail: (reason: string): string =>
                `The data could not be merged: ${reason}`,
            mergeDialog: {
                title: 'Resolve merge conflicts',
                intro: 'Choose which version to keep for each conflict. Nothing is written until you confirm.',
                noConflicts: 'No conflicts found. Confirm to merge.',
                unresolved: (count: number): string =>
                    `${count} ${plural(count, 'conflict needs', 'conflicts need')} a choice`,
                resolved: (count: number): string =>
                    `${count} ${plural(count, 'conflict', 'conflicts')} decided`,
                groups: {
                    'card-position': 'Card positions',
                    'card-field': 'Card fields',
                    'session-binding': 'Pomodoro card binding',
                    'session-field': 'Pomodoro content',
                    'session-board': 'Pomodoro board',
                    'list-title': 'List titles',
                    'list-order': 'List order',
                    'board-field': 'Board settings',
                },
                fieldLabels: {
                    title: 'Title',
                    content: 'Content',
                    estimated: 'Estimated time',
                    labels: 'Labels',
                    createdTime: 'Created time',
                    completedTime: 'Completed time',
                    name: 'Board name',
                    description: 'Description',
                    doneList: 'Done list',
                    focusedList: 'Focus list',
                    cardView: 'Card view',
                    icon: 'Icon',
                    color: 'Color',
                    colorStyle: 'Color style',
                    pin: 'Pinned',
                    distractionList: 'Distracting apps',
                },
                local: 'Local',
                imported: 'Imported file',
                withBoard: (board: string, content: string): string => `${board}: ${content}`,
                emptyValue: '(none)',
                allLocal: 'Use local for all',
                allImport: 'Use imported for all',
                optionalTitle: 'Only in imported file',
                optionalHint: 'These are merged by default. Uncheck a group to skip it.',
                optionalLabels: {
                    boards: (count: number): string =>
                        `${count} ${plural(count, 'board', 'boards')}`,
                    lists: (count: number): string => `${count} ${plural(count, 'list', 'lists')}`,
                    cards: (count: number): string => `${count} ${plural(count, 'card', 'cards')}`,
                    records: (count: number): string =>
                        `${count} ${plural(count, 'pomodoro', 'pomodoros')}`,
                },
                confirm: 'Merge',
                cancel: 'Cancel',
            },
            deleteAllConfirm: 'Delete all sessions and boards?',
            deleteAllNote: 'Your settings are kept. This cannot be undone.',
            deleteDone: 'All data deleted',
            deleteFailed: 'Could Not Delete Data',
            deleteFailedDetail: (reason: string): string =>
                `The data could not be fully deleted: ${reason}. Some data may already be gone.`,
            dataCheckFailed: 'Could Not Check the Data',
            dataCheckFailedDetail: (reason: string): string =>
                `The data could not be checked: ${reason}`,
            exporting: 'Exporting data…',
            importing: 'Importing data…',
            busyHint: 'Please wait and do not close the window.',
            /** Export / import results, and the report of a refused file. */
            exportDone: (fileName: string): string => `Data exported to ${fileName}`,
            exportFailed: 'Export Failed',
            exportFailedDetail: (reason: string): string =>
                `The data could not be exported: ${reason}`,
            importInvalidTitle: 'This file cannot be imported',
            importInvalidIntro:
                'Nothing was imported and your current data was left untouched. ' +
                'Fix the problems below in the file, then import it again:',
            importDone: 'Data imported',
            importReport: {
                titleImport: 'Import complete',
                titleMerge: 'Merge complete',
                needsChecking: 'Needs check and repair',
                cardsOutsideLists: (count: number): string => `Cards not in any list: ${count}`,
                detachedCards: (count: number): string => `From deleted boards / lists: ${count}`,
                orphanCards: (count: number): string => `Not in any list: ${count}`,
                orphanLists: (count: number): string =>
                    `Lists not referenced by any board: ${count}`,
                deadMoves: (count: number): string =>
                    `Move records pointing to missing cards or lists: ${count}`,
                danglingRefs: (count: number): string => `Invalid or repeated references: ${count}`,
                scattered: 'Loose pomodoros — manage them on the Kanban page',
                boardless: (count: number): string => `Pomodoros without a board: ${count}`,
                unassigned: (count: number): string =>
                    count === 0 ? 'Unassigned pomodoros: 0' : 'Unassigned pomodoros:',
                unassignedBoard: (boardName: string, count: number): string =>
                    `${boardName}: ${count}`,
                other: 'Other status',
                invalidBoard: (count: number): string =>
                    `Pomodoros on a card with an invalid board: ${count}`,
                invalidBoardFixable: (count: number): string =>
                    `Can be fixed automatically: ${count}`,
                invalidBoardBlocked: (count: number): string =>
                    `Handle their cards first: ${count}`,
                appHoursMismatch: (count: number): string =>
                    `Pomodoros whose app hours do not match their total: ${count}`,
                rehomedCards: (count: number): string => `Cards put back automatically: ${count}`,
                logHint: 'The full list with ids, titles and times is in data.log.',
                openLog: 'Open Log Folder',
                checkData: 'Check & Repair Data',
                done: 'Done',
            },
            /** Shown under a list that the validator had to shorten. */
            importIssuesLogged: 'The complete list was written to the log folder.',
            importFailedHint: 'Check the log folder for details.',
            importFailed: 'Import Failed',
            importFailedDetail: (reason: string): string =>
                `The data could not be imported: ${reason}`,
        },
        /**
         * The update pipeline: check -> download -> install. Every step reports
         * through the same channels (`toast` for the check result, `notice` for
         * the background phases, the update dialog and an `alert` for the two
         * decisions).
         */
        update: {
            availableTitle: (version: string): string => `Version v${version} is available`,
            currentVersion: (version: string): string => `Current version v${version}`,
            download: 'Download',
            downloadFromGithub: 'Download from GitHub',
            later: 'Later',
            releaseNotesTitle: 'Release notes',
            noReleaseNotes: 'This version does not come with release notes.',
            notesTitle: "What's new",
            notesCurrent: 'Current version',
            notesEmpty: 'No update details yet',
            notesEmptyHint: 'Once a version is found, its release notes appear here.',
            notesFull: 'View full release notes',
            downloading: 'Downloading Update',
            downloaded: 'Update Downloaded',
            downloadedDescription:
                'Restart now to install the update, or let it install automatically when you quit.',
            restartAndInstall: 'Restart & Install',
            installConfirmTitle: 'Restart and install the update?',
            installConfirmDescription:
                'Restarting interrupts the focus session in progress; ' +
                'unconfirmed pomodoro records will not be saved.',
            failed: (phase: string): string => `Update ${phase} Failed`,
            phase: {
                check: 'Check',
                download: 'Download',
                install: 'Install',
            },
            manualDownloadHint: 'You can download manually from ',
            checkFailed: (detail: string): string => `Failed to check for update: ${detail}`,
            chip: {
                update: 'Update',
                restart: 'Restart to update',
                retry: 'Retry',
                downloading: 'Downloading',
                finishing: 'Finishing…',
                hintAvailable: (version: string, size?: string): string =>
                    size
                        ? `Version v${version} · ${size} · View release notes`
                        : `Version v${version} · View release notes`,
                hintDownloading: (
                    version: string,
                    transferred: string,
                    total: string,
                    speed: string,
                    eta: string
                ): string => `v${version} · ${transferred}/${total} · ${speed} · ${eta}`,
                /** A differential download only fetches the changed blocks. */
                hintDifferential: (
                    version: string,
                    transferred: string,
                    total: string,
                    speed: string,
                    eta: string
                ): string =>
                    `v${version} · This update package ${transferred}/${total} · ${speed} · ${eta}`,
                hintDownloadingUnknown: (
                    version: string,
                    transferred: string,
                    speed: string
                ): string => `v${version} · ${transferred} downloaded · ${speed}`,
                hintDownloaded: 'Update downloaded. Click to restart and install.',
                hintError: (message: string): string =>
                    `Download failed: ${message} · Click to retry`,
                hintInstallError: (message: string): string =>
                    `Install failed: ${message} · Click to retry`,
                ariaAvailable: (version: string): string =>
                    `Version v${version} is available. View release notes.`,
                ariaDownloaded: (version: string): string =>
                    `Update v${version} downloaded. Restart and install.`,
                ariaDownloading: (version: string, progress: string): string =>
                    `Update v${version} downloading: ${progress}.`,
                ariaError: (version: string): string =>
                    `Update v${version} download failed. Click to retry.`,
                ariaInstallError: (version: string): string =>
                    `Update v${version} install failed. Click to retry.`,
                eta: (seconds: number): string =>
                    seconds >= 60
                        ? `About ${Math.ceil(seconds / 60)} min left`
                        : `About ${Math.max(1, Math.round(seconds))}s left`,
            },
        },
    },
};
