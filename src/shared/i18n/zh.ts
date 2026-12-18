import type { CatalogShape } from './types';
import { en } from './en';

/**
 * The Simplified Chinese catalog. Typed as `CatalogShape<typeof en>`: a missing
 * or extra key, or an interpolation signature that differs from English, is a
 * `pnpm typecheck` error.
 */
export const zh: CatalogShape<typeof en> = {
    app: {
        title: 'Pomodoro Logger Enhanced',
    },

    common: {
        ok: '确定',
        cancel: '取消',
        save: '保存',
        delete: '删除',
        retry: '重试',
        choose: '选择',
        clear: '清除',
        reset: '重置',
        import: '导入',
        edit: '编辑',
        back: '返回',
        start: '开始',
        pause: '暂停',
        dataNotSaved: '数据未能保存',
        dataNotSavedHint: '详细信息已写入日志文件。',
    },

    theme: {
        light: '浅色',
        dark: '深色',
    },

    window: {
        alwaysOnTopEnable: '启用窗口置顶',
        alwaysOnTopDisable: '取消窗口置顶',
        minimize: '最小化',
        maximize: '最大化',
        restore: '向下还原',
        close: '关闭',
    },

    search: {
        /** 搜索输入框自身的可访问名称。 */
        label: '搜索',
        expand: '展开搜索面板',
        regex: '正则表达式',
        regexOn: '使用正则表达式搜索',
        regexOff: '关闭正则表达式搜索',
        regexInvalid: '正则表达式无效',
    },

    calendar: {
        month: {
            jan: '1月',
            feb: '2月',
            mar: '3月',
            apr: '4月',
            may: '5月',
            jun: '6月',
            jul: '7月',
            aug: '8月',
            sep: '9月',
            oct: '10月',
            nov: '11月',
            dec: '12月',
        },
        weekday: {
            sun: '日',
            mon: '一',
            tue: '二',
            wed: '三',
            thu: '四',
            fri: '五',
            sat: '六',
        },
    },

    tour: {
        startGuide: '开始引导',
        resumeGuide: '继续引导',
        help: '帮助',
        back: '上一步',
        exit: '退出引导',

        notNow: '暂不',
        takeMeThere: '点击前往',
        waiting: '正在等待高亮区域出现…',
        step: (current: number, total: number): string => `第 ${current} / ${total} 步`,
        timer: {
            start: '点击按钮开始倒计时。点击「确定」继续（引导期间不允许点击是正常现象）。',
            pause: '再次点击同一个按钮即可暂停计时。',
            stop: '可以在这里停止计时',
            focus: '每个番茄都会关联到你正在专注的看板项目',
            mode: '会话分为专注和休息两种，点击底部按钮即可切换。',
        },
        kanban: {
            switchTab: '让我们切换到看板（点击看板标签，或按「确定」前往）',
            introOverview: '看板是一种可视化工作流程的管理方法。这里是所有看板的总览页面。',
            createClick: '我们来新建一个看板吧！',
            createConfirm: '给看板起个名字并保存，然后点击「确定」继续。',
            enter: '进入这个看板看看！（点击卡片）',
            boardLists: '看板默认有 4 个列表：Backlog、TODO、In Progress 和 Done。',
            boardCards: '每个列表都有自己的卡片，你可以新建卡片并在列表之间拖动它们',
            focusedList: '专注这个看板时，相关的番茄会关联到「进行中」列表里的卡片',
            openCard: '打开卡片配置页面看看',
            estimation:
                'Pomodoro Logger Enhanced 能帮你精确管理时间，' +
                '它会记录你在这项任务上的实际专注时长，' +
                '设置预估后还能评估你的预估准确度。',
        },
    },

    tabs: {
        timer: '番茄钟',
        kanban: '看板',
        history: '历史',
        setting: '设置',
    },

    timer: {
        tray: {
            startFocusing: '开始专注',
            startBreak: '开始休息',
            pause: '暂停',
            continue: '继续',
            finish: '结束',
            /**
             * The Finish entry names the minimum it enforces. Parentheses stay
             * ASCII so the native menu does not get wider than it has to, and
             * a `0` minimum falls back to the plain `finish` label.
             */
            finishWithMinimum: (minutes: number): string => `结束(${minutes}min)`,
            stop: '停止',
        },
        /** 托盘图标的悬停提示，同时也是它的可访问名称。 */
        tooltip: {
            timeLeft: (minutes: number): string => `剩余 ${minutes} 分钟`,
            lessThanMinuteLeft: '剩余不到 1 分钟',
            focusActive: (time: string): string => `专注中 · ${time}`,
            focusPaused: (time: string): string => `专注已暂停 · ${time}`,
            shortBreakActive: (time: string): string => `短休中 · ${time}`,
            shortBreakPaused: (time: string): string => `短休已暂停 · ${time}`,
            longBreakActive: (time: string): string => `长休中 · ${time}`,
            longBreakPaused: (time: string): string => `长休已暂停 · ${time}`,
            focusEnded: '专注结束，等待确认',
            shortBreakEnded: '短休结束，等待确认',
            longBreakEnded: '长休结束，等待确认',
        },
        warning: {
            noProjectTitle: '未选择专注项目',
            noProjectContent:
                '你正在没有选择项目的情况下开始专注会话，该会话无法关联到任何项目。' +
                '点击「确定」仍然开始。',
            noFocusCardsTitle: '「进行中」列表没有卡片',
            noFocusCardsContent:
                '所选项目的「进行中」列表为空，该专注会话无法关联到任何卡片。' +
                '点击「确定」仍然开始。',
            stopTitle: '停止当前专注？',
            stopContent: '停止会丢弃本次会话已记录的专注时间，且无法恢复。',
            dontRemindAgain: '不再提醒',
        },
        /** 结束遮罩的可访问名称：点击遮罩空白处会关闭它。 */
        maskLabel: '会话结束',
        /** 计时器侧栏里的看板名：点击进入该看板的页面。 */
        sider: {
            openBoard: '打开看板',
        },
        notify: {
            restEndedTitle: '休息结束',
            focusEndedTitle: '专注结束，开始休息吧',
            completedToday: (count: number): string => `今天已完成 ${count} 个番茄。\n\n`,
        },
        controls: {
            pause: '暂停 (F6)',
            start: '开始 (F5)',
            finish: '结束',
            switchMode: '切换模式 (Shift + S)',
            stop: '停止',
            todayStats: '今日统计',
            switchTheme: '切换主题',
            minimize: '迷你模式 (F12)',
            compact: '紧凑模式 (F11)',
            normal: '普通模式 (F11)',
            toggleSider: '侧边栏',
        },
        stats: {
            timeSpent: '已用时间',
            wordCloud: '词云',
            pomodorosToday: '今日番茄',
            /** 计时盘中间的当前模式，不带「中」字。 */
            focusing: '专注',
            /** 模式名后接今日番茄数，计时盘中间与迷你条的悬停提示共用。 */
            modeWithCount: (mode: string, count: number): string => `${mode} · 🍅 ${count}`,
        },
        saveFailed: '本次番茄未能保存，历史中不会出现这个番茄，项目和卡片也没有计入时长。',
        error: {
            title: '番茄钟页面渲染失败',
            body: '计时仍在后台继续。点击「重试」重新绘制页面，详细信息已写入日志文件。',
            retry: '重试',
            remaining: '剩余',
        },
        session: {
            projectName: '项目名称',
            confirm: '确定',
            break: '休息',
            finished: '会话结束',
            todayPomodoros: '今日番茄',
            startFocusing: '开始专注',
            startLongBreak: '开始长休',
            startShortBreak: '开始短休',
            longBreak: '长休',
            shortBreak: '短休',
            extend5: '延长 5 分钟',
            extend10: '延长 10 分钟',
            noCard: '不挂卡',
            /** 遮罩上卡片下拉的可访问名称。 */
            cardSelector: '选择卡片',
            /** 遮罩上卡名右侧的数量标记。 */
            cardCount: (count: number): string => `x ${count}`,
        },
        focusSelector: {
            placeholder: '选择专注项目',
            none: '未选择项目',
        },
        mini: {
            startNext: '开始下一会话',
            expand: '展开 (F12)',
            noProject: '未选择项目',
            focusing: '专注',
            break: '休息',
            finish: '结束',
            statePaused: (phase: string): string => `${phase} - 已暂停`,
            stateRunning: (phase: string): string => `${phase} - 运行中`,
        },
    },

    kanban: {
        page: {
            overviewTitle: '看板总览',
            sortedBy: '排序方式：',
            sortRecent: '最近访问',
            sortCreated: '创建时间',
            sortAlpha: '字母顺序',
            sortSpent: '已用时间',
            sortRemaining: '剩余时间',
            ascending: '升序',
            descending: '降序',
            boardScope: '看板可见性',
            activeBoards: '活跃',
            hiddenBoards: (count: number): string => `已隐藏 (${count})`,
            viewMode: '显示方式',
            boardView: '看板',
            tableView: '表格',
            noActiveBoards: '没有活跃的看板',
            noHiddenBoards: '没有已隐藏的看板',
            noMatchingBoards: '没有匹配的看板',
            cardView: '卡片视图',
            cardTitleOnly: '仅标题',
            cardPreview: '预览（限制高度）',
            cardFull: '完整内容',
            created: '创建于',
            addBoard: '新建看板',
            addList: '添加列表',
            addCard: '添加卡片',
            editBoard: '编辑看板',
        },
        overview: {
            boardName: '看板名称',
            estimatedLeft: '预计剩余时间',
            spentTime: '已用时间',
            pomodoros: '番茄数',
            meanError: '平均预估偏差',
            trend: '趋势',
        },
        boardEditor: {
            createTitle: '新建看板',
            editTitle: '编辑',
            create: '创建',
            name: '名称',
            description: '描述',
            nameRequired: '请输入看板名称！',
            nameTooLong: '名称最长 48 个字符',
            duplicate: (name: string): string => `看板「${name}」已存在`,
            hide: '隐藏',
            show: '显示',
            /** 可见性按钮的 tooltip；描述状态，不描述点击后要做什么。 */
            hiddenHint: '隐藏的看板不会出现在看板总览和番茄钟的项目选择里，历史记录仍保留项目名。',
            edit: '编辑',
            preview: '预览',
        },
        list: {
            focused: '专注列表',
            done: '完成列表',
            menu: '列表操作',
            cardCount: (count: number): string => `${count} 张卡片`,
        },
        dragFailed: '无法移动卡片，看板已重新加载。',
        cardPicker: {
            title: (board: string): string => `选择卡片 · ${board}`,
            noCard: '不挂卡',
            cancel: '取消',
            empty: '这个看板还没有卡片',
            untitled: '（无标题）',
        },
        cardMove: {
            button: '移动到…',
            listTitle: (board: string): string => `移动到 · ${board}`,
            sessions: (count: number): string => `这张卡片的 ${count} 个番茄会一并迁移`,
            shared: (count: number): string =>
                `其中 ${count} 个同时属于其他卡片，会先从那些卡片移出`,
            irreversible: '此操作不可撤销。',
            cancel: '取消',
            confirm: '移动',
            moved: (from: string, to: string): string => `卡片已从 ${from} 移动到 ${to}`,
            failed: (detail: string): string => '移动失败' + (detail ? `：${detail}` : ''),
        },
        projectPicker: {
            title: '选择项目',
            search: '搜索项目…',
            sortCreated: '创建时间',
            sortVisited: '最近使用',
            sortName: '名称',
            none: '无项目',
            empty: '没有匹配的项目',
            hidden: '已隐藏',
        },
        unassigned: {
            button: (count: number): string => `未挂卡的番茄 (${count})`,
            title: (board: string): string => `未挂卡的番茄 · ${board}`,
            empty: '没有等待挂卡的番茄',
            loadFailed: '读取未挂卡的番茄失败',
        },
        projectless: {
            button: (count: number): string => `无项目的番茄 (${count})`,
            title: '无项目的番茄',
            empty: '没有缺少项目的番茄',
            loadFailed: '读取无项目的番茄失败',
        },
        cardSessions: {
            title: (card: string): string => `番茄 · ${card}`,
            empty: '这张卡片还没有番茄',
            loadFailed: '读取这张卡片的番茄失败',
        },
        cardEditor: {
            createTitle: '新建卡片',
            editTitle: '编辑',
            titleRequired: '请输入卡片标题！',
            title: '标题',
            description: '描述',
            estimatedTime: '预计用时',
            estimatedTimeWithUnit: (unit: string): string => `预计用时（${unit}）`,
            estimateUnitHour: '小时',
            estimateUnitMinute: '分钟',
            estimateUnitPomodoro: '番茄',
            estimateUnitHint: (current: string, next: string): string =>
                `预计用时单位：${current}，点击切换为${next}`,
            actualSpentTime: '实际用时',
            manageSessions: '管理番茄',
            completedTime: '完成时间',
            lastCompletedTime: '最近完成时间',
            completionPlaceholder: '完成时间',
            labels: '标签',
            edit: '编辑',
            preview: '预览',
            insertLink: '插入链接',
            insert: '插入',
            ctrlEnter: 'Ctrl+Enter',
            checkbox: '插入任务复选框 - [ ] (Ctrl+L)',
            bold: '切换粗体 **文本** (Ctrl+B)',
            italic: '切换斜体 *文本* (Ctrl+I)',
            strikethrough: '切换删除线 ~~文本~~ (Ctrl+Shift+X)',
            link: '插入链接 [文本](URL) (Ctrl+K)',
        },
        card: {
            created: '创建于',
            completed: '已完成',
            lastCompleted: '最近完成',
        },
        labelEditor: {
            color: '颜色：',
            remove: '删除标签',
            namePlaceholder: '标签名称',
            selectColor: (color: string) => `使用颜色 ${color}`,
            editColor: (color: string) => `编辑颜色 ${color}`,
            editColorHint: '再次点击进行编辑',
            colorSlot: (index: number) => `色位 ${index}`,
            restoreDefault: '恢复默认',
            clearColor: '清空颜色',
            addColor: (index: number) => `添加颜色 ${index}`,
        },
        brief: {
            accuracy: '预估准确度',
            pin: '固定此看板',
        },
        defaultList: {
            backlog: 'Backlog',
            todo: 'TODO',
            inProgress: 'In Progress',
            done: 'Done',
        },
        demoCard: {
            welcome: '欢迎✨',
            content:
                '这是一张 #demo 卡片 🎈。\n' +
                '## 用法 \n\n' +
                '- **可拖拽**\n' +
                '- 支持 **Markdown**\n' +
                '- 点击编辑内容\n' +
                '- Ctrl+Enter 保存卡片\n' +
                '- 点击标签筛选卡片\n' +
                '\n### 自己试试！\n\n' +
                '[ ] 把这张卡片拖到「进行中」\n' +
                '[ ] 用 Markdown 编辑我\n' +
                '[ ] 设置预计用时',
        },
    },

    history: {
        all: '全部',
        pomodorosToday: '今日番茄',
        pomodorosThisWeek: '本周番茄',
        pomodorosThisMonth: '本月番茄',
        loadFailed: (detail: string): string => '加载历史数据失败' + (detail ? `：${detail}` : ''),
        noData: '暂无数据',
        projectFilter: '设置项目筛选',
        allProjects: '所有项目',
        manage: '管理',
        sessionEditor: {
            title: (date: string): string => `${date} 的番茄`,
            all: '全部',
            unassigned: '未挂卡',
            noProject: '无项目',
            noProjectValue: '无项目',
            unknownProject: '未知项目',
            unassignedCard: '未挂卡',
            cardMore: (title: string, count: number): string => `${title} +${count}`,
            selectAll: '全选',
            selected: (count: number): string => `已选 ${count} 个番茄`,
            selectRow: (time: string): string => `选择 ${time} 的番茄`,
            delete: '删除',
            undoDelete: '撤销',
            batchProject: '批量设置项目',
            batchCard: '批量设置卡片',
            batchCardNeedsBoard: '请先选中同一项目的番茄',
            save: '保存',
            cancel: '取消',
            nothingToSave: '没有需要保存的改动',
            confirmTitle: '应用这些改动？',
            confirmBody: (changed: number, deleted: number): string =>
                `将修改 ${changed} 个番茄、删除 ${deleted} 个。删除不可恢复。`,
            saved: '番茄已更新',
            saveFailed: (detail: string): string => '更新番茄失败' + (detail ? `：${detail}` : ''),
            discardTitle: '放弃未保存的改动？',
            discardBody: '现在关闭会丢失还没保存的修改。',
            empty: '这一天没有番茄',
            loadMore: '加载更多',
            loadMoreRemaining: (count: number): string => `加载更多（还有 ${count} 个）`,
            loading: '正在读取番茄…',
            recordMissing: '无法读取这个番茄',
        },
    },

    chart: {
        trend: '趋势',
        sankey: {
            title: '桑基图',
            focused: '专注',
            distracted: '分心',
            untitled: '（无标题）',
            exitHint: '（点击背景或按 Esc 退出）',
        },
        treemap: {
            projects: '项目',
            applications: '应用',
            others: '其他',
            projectSeries: '项目时长',
            applicationSeries: '应用时长',
        },
        timeline: {
            summary: (count: number, from: string, to: string): string =>
                `${count} 个番茄 · ${from}–${to}`,
            block: (project: string, from: string, to: string, minutes: number): string =>
                `${project} · ${from}–${to} · ${minutes} 分钟`,
            period: (hours: string, peak: string): string => `${hours} 小时 · 最集中在 ${peak}`,
            bucket: (from: string, to: string, hours: string): string =>
                `${from}–${to} · ${hours} 小时`,
        },
    },

    guard: {
        expect: {
            nonEmptyString: '非空字符串',
            finiteNumber: '有限数字',
            stringArray: '字符串数组',
            array: '数组',
            object: '对象',
        },
        describe: {
            null: 'null',
            array: '数组',
            object: '对象',
            type: (type: string): string => `${type} 类型`,
            emptyStrings: '一个包含空字符串的数组',
            entry: (index: number, found: string): string => `第 ${index} 项是${found}的数组`,
        },
        import: {
            overflow: (count: number): string => `另有 ${count} 个问题未列出`,
            missing: (expectation: string): string => `缺失；此处需要${expectation}`,
            mismatch: (expectation: string, found: string): string =>
                `应为${expectation}，实际是${found}`,
            array: (found: string): string => `应为数组，实际是${found}`,
            object: (found: string): string => `应为对象，实际是${found}`,
            finiteNumber: (found: string): string => `应为有限数字，实际是${found}`,
            fileNotObject: (found: string): string => `文件内容应为对象，实际是${found}`,
            missingSpentTime: '缺失；此处需要包含 "actual" 和 "estimated" 的对象',
            refersToCard: (id: string): string => `引用了卡片 ${id}，但该卡片不在文件中`,
            refersToList: (id: string): string => `引用了列表 ${id}，但该列表不在文件中`,
        },
    },

    dataRepair: {
        title: '数据检查',
        intro: '选择要处理的问题。恢复只会把卡片放回你选的列表，不会删除任何东西。',
        empty: '没有需要处理的问题',
        cards: '卡片',
        detachedGroup: (count: number): string => `来自已删除的看板 / 列表（${count}）`,
        orphanGroup: (count: number): string => `不属于任何列表（${count}）`,
        lists: (count: number): string => `列表（${count}）`,
        listNote: '原看板已删除，这些列表不再出现在任何看板中。删除列表不会删除其中的卡片。',
        moves: (count: number): string => `移动记录（${count}）`,
        movesNote: (count: number): string => `涉及 ${count} 张卡片，起点或终点已不存在。`,
        dangling: (count: number): string => `悬空引用（${count}）`,
        danglingNote: '修复只移除指向不存在数据的引用，不会删除任何卡片、列表或番茄。',
        danglingBoardLists: (owner: string, count: number): string =>
            `看板「${owner}」有 ${count} 处无效的列表引用`,
        danglingListCards: (owner: string, count: number): string =>
            `列表「${owner}」有 ${count} 处无效的卡片引用`,
        danglingCardSessions: (owner: string, count: number): string =>
            `卡片「${owner}」有 ${count} 处无效的番茄引用`,
        selectAll: '全选',
        restore: '恢复',
        restoreSelected: (count: number): string => `恢复选中 (${count})`,
        restored: (count: number): string => `已恢复 ${count} 张卡片`,
        restoreFailed: '恢复失败',
        restoreFailedDetail: (restored: number, detail: string): string =>
            `失败前已恢复 ${restored} 张卡片：${detail}`,
        applySelected: (count: number): string => `处理选中项 (${count})`,
        selected: (count: number): string => `已选 ${count} 项`,
        sessions: (count: number): string => `${count} 个番茄`,
        noRecord: '未记录时长',
        untitled: '（无标题）',
        showAll: (count: number): string => `显示全部（还有 ${count} 条）`,
        moreIds: (count: number): string => `显示更多（还有 ${count} 个）`,
        confirmTitle: '处理这些数据问题？',
        confirmDelete: '会删除：',
        confirmRepair: '会修复：',
        confirmCards: (count: number): string => `卡片 ${count} 张`,
        confirmLists: (count: number): string => `列表 ${count} 个`,
        confirmMoves: (count: number): string => `移动记录 ${count} 条`,
        confirmRefs: (count: number): string => `引用 ${count} 处`,
        confirmNote: '删除不可撤销；番茄不受影响。',
        confirmOk: '确认处理',
        appHoursNote: (count: number): string => `另有 ${count} 个番茄的应用时长与总时长不一致。`,
        appHoursOpen: '去校准',
        done: (cards: number, lists: number, moves: number, refs: number): string =>
            `已删除 ${cards} 张卡片、${lists} 个列表、${moves} 条移动记录，修复 ${refs} 处引用`,
        failed: '数据修复失败',
        failedDetail: (detail: string): string => `数据未能修复：${detail}`,
    },

    appHours: {
        title: '校准应用时长',
        button: '校准应用时长',
        intro: '这些番茄的应用明细之和与自己的总时长对不上。校准会按比例缩放明细；番茄总时长和其他统计都不会改变。',
        empty: '所有番茄的应用时长都已经对得上',
        loading: '正在读取番茄…',
        over: (count: number): string => `应用时长多于总时长（${count}）`,
        overNote: (duration: string): string =>
            `这些番茄的应用明细合计比它们自己的总时长多出 ${duration}。`,
        under: (count: number): string => `应用时长少于总时长（${count}）`,
        underNote: (duration: string): string =>
            `这些番茄的应用明细合计比总时长少 ${duration}。可能是手工补录过的，所以默认不勾选。`,
        missing: (count: number): string => `没有应用明细（${count}）`,
        missingNote: (duration: string): string =>
            `有 ${duration} 的番茄时长无法归到任何应用。这些番茄不会被改动。`,
        sessionTotal: '总时长',
        appTotal: '应用',
        deltaMore: '多出',
        deltaLess: '缺少',
        deltaUnattributed: '未归属',
        seconds: (value: string): string => `${value} 秒`,
        minutes: (value: number): string => `${value} 分`,
        minutesSeconds: (minutes: number, seconds: number): string => `${minutes} 分 ${seconds} 秒`,
        hours: (value: number): string => `${value} 小时`,
        hoursMinutes: (hours: number, minutes: number): string => `${hours} 小时 ${minutes} 分`,
        selectGroup: '选择',
        selected: (count: number): string => `已选 ${count} 个番茄`,
        apply: (count: number): string => `校准 ${count} 个`,
        confirmTitle: '要校准这些番茄吗？',
        confirmOver: (count: number): string => `${count} 个番茄的应用时长会被按比例缩小。`,
        confirmUnder: (count: number): string => `${count} 个番茄的应用时长会被按比例放大。`,
        confirmNote: '番茄总时长、日历和项目统计都不会改变。',
        confirmOk: '校准',
        done: (repaired: number, skipped: number): string =>
            `已校准 ${repaired} 个番茄` + (skipped > 0 ? `，跳过 ${skipped} 个` : ''),
        failed: '应用时长校准失败',
        failedDetail: (detail: string): string => `没有改动任何数据：${detail}`,
        scanFailed: '无法读取番茄数据',
    },

    settings: {
        sectionsLabel: '设置分区',
        sections: {
            timer: '计时器',
            appearance: '外观',
            notification: '通知',
            shortcuts: '快捷键',
            system: '系统',
            about: '关于',
        },
        /** 分区内的分组标题。 */
        group: {
            durations: '时长',
            auto: '自动',
            focus: '专注',
            transparency: '透明度',
            background: '背景',
            calendar: '日历',
            alerts: '提醒',
            general: '通用',
            startupWindow: '启动与窗口',
        },
        /** 所有滑块共用的数值编辑器。 */
        slider: {
            editValue: (label: string): string => `编辑${label}`,
            editValueFallback: '编辑数值',
        },
        language: {
            system: '跟随系统',
            zh: '简体中文',
            en: 'English',
        },
        shortcuts: {
            title: '键盘快捷键',
            disclaimer: '这些快捷键内置于应用中，暂不支持自定义。',
            group: {
                navigation: '导航',
                window: '窗口',
                timer: '计时器',
                kanban: '看板',
                editors: '编辑器',
                statistics: '统计',
            },
            nextTab: '切换到下一个标签页',
            previousTab: '切换到上一个标签页',
            toggleCompact: '切换紧凑模式',
            toggleMini: '切换迷你模式',
            quit: '退出应用',
            startSession: '开始或继续当前会话',
            pauseSession: '暂停当前会话',
            switchMode: '在专注与休息之间切换',
            newBoard: '新建看板',
            backToBoardList: '返回看板列表或计时器页面',
            searchCards: '在看板视图中搜索卡片',
            saveEditor: '保存正在编辑的卡片或看板',
            devTools: '打开开发者工具',
            closeDiagram: '关闭全屏图表',
        },
        system: {
            language: '语言',
            languageHint: '立即生效，托盘菜单与系统通知也会同步切换。',
            compactAlwaysOnTop: '紧凑窗口始终置顶',
            startOnBoot: '开机自动启动',
            hardwareAcceleration: '硬件加速',
            hardwareAccelerationHint: '窗口出现渲染异常或卡顿时，可以尝试开启。',
            unloadOnCloseToTray: '隐藏到托盘时释放页面内存',
            unloadOnCloseToTrayHint:
                '窗口收进托盘后，历史页的统计计算会立刻结束，其他页面 30 秒后释放。' +
                '重新打开窗口时页面会重建，历史页需要重新计算一次。',
            update: '更新',
            autoUpdate: '自动检查更新',
            autoUpdateHint: '启动应用时检查是否有新版本。',
            autoDownload: '自动下载更新',
            autoDownloadHint: '更新会占用网络流量，使用计量流量时可以关闭。',
            checkUpdate: '检查更新',
            dataManagement: '数据管理',
            dataBackup: '备份与维护',
            dataManagementHint: '导出、导入、检查并修复数据。',
            deleteAllHint: '会话、项目与看板会被删除，设置会保留。此操作不可撤销。',
            openDataFolder: '打开数据文件夹',
            logging: '日志',
            logLevel: '日志级别',
            logLevelHint:
                '立即生效。Debug 会记录应用在后台做了什么——' +
                '除非要反馈问题，否则保持 Info 即可。',
            logLevelDebug: 'Debug',
            logLevelInfo: 'Info',
            logLevelWarn: 'Warn',
            logLevelError: 'Error',
            logFolder: '日志文件夹',
            logFolderHint: '应用写入日志文件的位置。',
            openLogFolder: '打开日志文件夹',
            exportData: '导出数据',
            importData: '导入数据',
            checkData: '检查并修复数据',
            deleteAllData: '删除所有数据',
        },
        reset: {
            group: '重置',
            hint: '所有设置恢复为出厂值。自定义主题、壁纸、分心应用列表、标签调色板与自定义提示音会被清除；会话与看板数据不受影响。',
            button: '恢复默认设置',
            confirmTitle: '恢复所有默认设置？',
            confirmContent:
                '自定义主题、壁纸、分心应用列表、标签调色板以及自定义提示音都会被清除。' +
                '会话与看板数据不受影响。此操作无法撤销。',
            done: '设置已恢复默认值。',
        },
        timer: {
            focusDuration: '专注时长',
            shortBreak: '短休',
            longBreak: '长休',
            minFinish: '结束番茄钟前的最短专注时间',
            autoStartFocus: '自动开始专注',
            autoStartFocusHint: '休息结束后自动开始下一个专注会话，不再需要手动确认。',
            autoStartBreak: '自动开始休息',
            autoStartBreakHint:
                '专注结束后自动确认并开始下一个休息会话；没有手动选择时，' +
                '番茄会挂到当前项目的第一张进行中卡片上。',
            distracting: '分心应用设置',
            configure: '配置…',
        },
        appearance: {
            theme: '主题',
            mode: '模式',
            customTheme: '自定义主题',
            switchToTheme: (name: string): string => `切换到${name}主题`,
            followSystem: '跟随系统',
            contentOpacity: '内容不透明度',
            contentOpacityHint: '影响标题栏和所有页面，包括文字、图标、弹窗与提示。',
            backgroundOpacity: '背景不透明度',
            backgroundOpacityHint: '只影响窗口背景，文字保持自身不透明度。',
            wallpaper: '背景壁纸',
            wallpaperOpacity: '壁纸不透明度',
            calendarBaseColor: '日历热力色',
            calendarBaseColorHint: '决定日历格子的颜色；当天完成的番茄越多，颜色越深。',
        },
        notification: {
            screenshot: '截图',
            screenshotHint: '会话运行期间每 5 分钟截一次图。',
            focusStartWarning: '开始专注前提醒',
            focusStartWarningHint: '在没有选择项目时开始专注会话，会先请求确认。',
            stopWarning: '停止前提醒',
            stopWarningHint: '停止正在进行的专注会话前请求确认，避免误点丢失当前进度。',
            audio: '音频设置',
            focusSound: '专注结束提醒',
            shortBreakSound: '短休结束提醒',
            longBreakSound: '长休结束提醒',
            testSound: '测试',
            chooseSound: '选择文件',
            restoreSound: '恢复',
            defaultSound: '默认',
            soundFailed: (name: string): string => `无法播放 ${name}，已改用默认提示音。`,
            volume: '音量',
            desktop: '桌面',
            desktopNotification: '桌面通知',
            desktopNotificationHint: '每次会话结束和更新下载完成时都显示系统通知。',
            returnToTimerOnSessionEnd: '会话结束时返回番茄钟页面',
            returnToTimerOnSessionEndHint: '关闭后，应用内的结束提示会浮在旧页面上，不切换页面。',
            openWindowOnSessionEnd: '会话结束时打开窗口',
            openWindowOnSessionEndHint:
                '窗口收进托盘时，专注或休息结束后自动打开并显示确认界面。' +
                '关闭后只通过托盘图标和桌面通知提醒。',
        },
        about: {
            hint: '一款结合番茄工作法和看板的时间管理工具。',
            feedback: '反馈',
            github: '在 GitHub 上查看项目',
            version: (version: string): string => `版本 v${version}`,
            updates: '更新',
            whatsNew: '更新内容',
            releaseNotes: '发布页面',
            license: '许可证协议',
            licenseName: 'GPL-3.0 License',
            updateChecking: '正在检查更新…',
            updateLatest: '已是最新版本',
            updateAvailable: (version: string): string => `发现新版本 v${version}`,
            updateSkipped: '开发版本不检查更新',
            updateFailed: '无法检查更新',
        },
        distracting: {
            title: '分心应用设置',
            regexp: '正则',
            app: '应用',
            appPlaceholder: '应用正则',
            titleLabel: '标题',
            titlePlaceholder: '标题正则',
            remove: '删除',
            addField: '添加规则',
        },
    },

    native: {
        tray: {
            open: '打开',
            quit: '退出',
        },
        dialog: {
            crashTitle: 'Pomodoro Logger Enhanced 意外停止',
            crashBody: (logDir: string): string =>
                '应用遇到无法恢复的错误，必须关闭。\n\n' + `详细信息已写入：\n${logDir}`,
            migrationTitle: '数据库迁移失败',
            migrationBody: (error: string): string =>
                'Pomodoro Logger Enhanced 无法迁移旧数据库。\n\n' +
                '原有的 .nedb 文件未被改动。请先备份 db 目录，然后反馈以下错误：\n\n' +
                error,
        },
        fileFilter: {
            json: 'JSON',
            allFiles: '所有文件',
            images: '图片',
            audio: '音频',
        },
        importNotJson: (detail: string): string =>
            '该文件不是合法的 JSON：' + detail + '（请确认文件没有被从 .json 改名）',
        updater: {
            notPackaged: '仅已安装的应用可以检查更新',
            artifactsMissing: '发布文件仍在上传中，请稍后再试',
        },
    },

    /** 整窗错误页：在 ConfigProvider 之外渲染，不依赖任何状态库。 */
    crash: {
        title: 'Pomodoro Logger Enhanced 出错了',
        body: '界面发生了故障，已经记录的番茄数据都安全保存在数据库里。',
        hint:
            '错误已写入日志文件。通常重启即可恢复；' +
            '如果反复出现，请打开日志文件夹，把文件附加到问题反馈中。',
        restart: '重启',
        quit: '退出',
        feedback: '反馈问题',
        copy: '复制详情',
        copied: '已复制',
        details: '技术细节',
        logFolder: '打开日志文件夹',
        logLocation: (dir: string): string => `日志：${dir}`,
        session: (id: string): string => `日志会话：${id}`,
        noticeTitle: '应用出现错误',
        noticeHint: '详细信息已写入日志文件，同一错误本次运行只提示一次。',
    },

    feedback: {
        kanban: {
            startFocusing: '开始专注',
            paused: '已暂停',
            labelExists: '标签已存在',
            cannotDeleteList: '无法删除正在专注 / 已完成的列表。',
            deleteListConfirm: (title: string): string => `删除列表「${title}」？`,
            deleteListDetail: '列表中的所有卡片会一并删除。',
            deleteCardConfirm: (title: string): string => `删除卡片「${title}」？`,
            deleteCardDetail: '此操作无法撤销。',
            deleteBoardConfirm: (name: string): string => `删除看板「${name}」？`,
            deleteBoardDetail: '看板中的所有列表和卡片会一并删除。',
        },
        timer: {
            cannotSwitchMode: '会话未结束时无法切换模式 —— 请先结束或停止当前会话。',
            finishTooEarly: (minMinutes: number): string => `至少专注 ${minMinutes} 分钟才能结束`,
        },
        statistics: {
            sankeyOutdated: '无法绘制桑基图。所选番茄来自缺少必要数据的版本',
        },
        confirm: {
            defaultTitle: '确定吗？',
        },
        setting: {
            restartToApply: '重启应用以应用更改',
            screenshotRestart: '截图设置需要重启应用后生效',
            hardwareAccelerationRestart: '硬件加速设置需要重启应用后生效',
            openDataDirFailed: '无法打开数据文件夹',
            openDataDirFailedDetail: (reason: string): string => `无法打开数据文件夹：${reason}`,
            openLogDirFailed: '无法打开日志文件夹',
            openLogDirFailedDetail: (reason: string): string => `无法打开日志文件夹：${reason}`,
            importConfirm: '导入会与现有数据合并，是否继续？',
            deleteAllConfirm: '删除所有会话、项目和看板？',
            deleteAllNote: '设置会被保留。此操作不可撤销。',
            deleteDone: '已删除所有数据',
            deleteFailed: '无法删除数据',
            deleteFailedDetail: (reason: string): string =>
                `数据未能完全删除：${reason}。部分数据可能已被删除。`,
            dataCheckNone: '没有发现数据问题',
            dataCheckFailed: '检查失败',
            dataCheckFailedDetail: (reason: string): string => `数据未能检查：${reason}`,
            exportDone: (fileName: string): string => `数据已导出到 ${fileName}`,
            exportFailed: '导出失败',
            exportFailedDetail: (reason: string): string => `数据无法导出：${reason}`,
            importInvalidTitle: '该文件无法导入',
            importInvalidIntro:
                '没有导入任何数据，现有数据保持原样。' + '请先修正文件中的以下问题，然后重新导入：',
            importDone: '数据已导入',
            importReport: {
                title: '导入完成',
                intro: '数据已合并。下面这些条目没有自动处理。',
                needsAttention: '需要处理',
                hint: '提示',
                rehomed: '已自动放回',
                cardsOutsideLists: (count: number): string => `${count} 张卡片不在任何列表里`,
                deadMoves: (count: number): string => `${count} 条移动记录指向不存在的卡片`,
                danglingSessions: (count: number): string => `${count} 张卡片引用了不存在的番茄`,
                unknownBoard: (count: number): string => `${count} 个番茄的项目已删除`,
                noBoard: (count: number): string => `${count} 个番茄没有关联项目`,
                rehomedCards: (count: number): string =>
                    `${count} 张卡片按移动记录推断，放回了列表`,
                logHint: '详细的 id、标题、时间见 data.log。',
                openLog: '打开日志文件夹',
                checkData: '检查并修复数据',
                done: '完成',
            },
            importIssuesLogged: '完整问题列表已写入日志文件夹。',
            importFailedHint: '详细信息请查看日志文件夹。',
            importFailed: '导入失败',
            importFailedDetail: (reason: string): string => `数据无法导入：${reason}`,
        },
        update: {
            availableTitle: (version: string): string => `发现新版本 v${version}`,
            currentVersion: (version: string): string => `当前版本 v${version}`,
            download: '下载',
            downloadFromGithub: '前往 GitHub 下载',
            later: '稍后',
            releaseNotesTitle: '更新说明',
            noReleaseNotes: '这个版本没有提供更新说明。',
            notesTitle: '更新内容',
            notesCurrent: '当前版本',
            notesEmpty: '还没有检查到更新内容',
            notesEmptyHint: '检查到新版本后，这里会显示它的更新说明。',
            notesFull: '查看完整更新内容',
            notesDone: '完成',
            downloading: '正在下载更新',
            downloaded: '更新已下载',
            downloadedDescription: '立即重启安装更新，或退出应用时自动安装。',
            restartAndInstall: '重启并安装',
            installConfirmTitle: '重启并安装更新？',
            installConfirmDescription: '重启会中断正在进行的专注；未确认的番茄记录不会保存。',
            failed: (phase: string): string => `更新${phase}失败`,
            phase: {
                check: '检查',
                download: '下载',
                install: '安装',
            },
            manualDownloadHint: '你也可以手动下载：',
            checkFailed: (detail: string): string => `检查更新失败：${detail}`,
            chip: {
                update: '更新',
                restart: '重启更新',
                restartCompact: '重启',
                retry: '重试',
                downloading: '下载中',
                finishing: '正在完成…',
                hintAvailable: (version: string, size?: string): string =>
                    size
                        ? `发现 v${version} · ${size} · 查看更新说明`
                        : `发现 v${version} · 查看更新说明`,
                hintDownloading: (
                    version: string,
                    transferred: string,
                    total: string,
                    speed: string,
                    eta: string
                ): string => `v${version} · ${transferred}/${total} · ${speed} · ${eta}`,
                /** 差分下载只取变化块，总量远小于可用态显示的安装包大小。 */
                hintDifferential: (
                    version: string,
                    transferred: string,
                    total: string,
                    speed: string,
                    eta: string
                ): string => `v${version} · 本次更新包 ${transferred}/${total} · ${speed} · ${eta}`,
                hintDownloadingUnknown: (
                    version: string,
                    transferred: string,
                    speed: string
                ): string => `v${version} · 已下载 ${transferred} · ${speed}`,
                hintDownloaded: '更新已下载，点击重启并安装。',
                hintError: (message: string): string => `更新下载失败：${message} · 点击重试`,
                hintInstallError: (message: string): string =>
                    `更新安装失败：${message} · 点击重试`,
                ariaAvailable: (version: string): string =>
                    `发现新版本 v${version}，查看更新说明。`,
                ariaDownloaded: (version: string): string =>
                    `更新 v${version} 已下载，重启并安装。`,
                ariaError: (version: string): string => `更新 v${version} 下载失败，点击重试。`,
                ariaInstallError: (version: string): string =>
                    `更新 v${version} 安装失败，点击重试。`,
                eta: (seconds: number): string =>
                    seconds >= 60
                        ? `剩余约 ${Math.ceil(seconds / 60)} 分钟`
                        : `剩余约 ${Math.max(1, Math.round(seconds))} 秒`,
            },
        },
    },
};
