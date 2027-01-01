/**
 * ESLint flat config, replacing tslint (which does not support TypeScript 5).
 *
 * The rule set starts from the recommended JavaScript + TypeScript rules and
 * deliberately keeps the stylistic rules quiet: formatting is owned by prettier
 * (`eslint-config-prettier`), and the renderer talks to Electron/remote objects
 * that are typed as `any`, so `no-explicit-any` would only produce noise.
 */
const js = require('@eslint/js');
const globals = require('globals');
const tseslint = require('typescript-eslint');
const reactHooks = require('eslint-plugin-react-hooks');
const jsxA11y = require('eslint-plugin-jsx-a11y');
const prettier = require('eslint-config-prettier/flat');
const { builtinModules } = require('module');

// Both the bare name and the `node:` form are Node built-ins. Node already
// lists a few prefix-only built-ins (`node:sqlite`, `node:test`), so avoid
// doubling those.
const nodeBuiltinModules = [
    ...new Set(
        builtinModules.flatMap((name) =>
            name.startsWith('node:') ? [name] : [name, `node:${name}`]
        )
    )
];

const SESSION_REPOSITORY_NAME = /session/i;

function propertyName(member) {
    if (member.computed) {
        return member.property.type === 'Literal' ? String(member.property.value) : null;
    }
    if (member.property.type === 'Identifier') {
        return member.property.name;
    }
    return member.property.type === 'Literal' ? String(member.property.value) : null;
}

function isSessionRepository(node) {
    switch (node.type) {
        case 'Identifier':
            return SESSION_REPOSITORY_NAME.test(node.name);
        case 'MemberExpression': {
            const name = propertyName(node);
            return name !== null && SESSION_REPOSITORY_NAME.test(name);
        }
        case 'TSAsExpression':
        case 'TSNonNullExpression':
        case 'TSTypeAssertion':
        case 'ChainExpression':
            return isSessionRepository(node.expression);
        default:
            return false;
    }
}

function hasIdCondition(argument) {
    if (argument === undefined || argument.type !== 'ObjectExpression') {
        return false;
    }
    return argument.properties.some((property) => {
        if (property.type !== 'Property' || property.kind !== 'init') {
            return false;
        }
        if (!property.computed && property.key.type === 'Identifier') {
            return property.key.name === '_id';
        }
        return property.key.type === 'Literal' && property.key.value === '_id';
    });
}

/**
 * Local rule: reject `findSync` scans on the session repository unless the
 * query includes an `_id` condition.
 *
 * Heuristic limits: the session repository is recognised by the callee
 * object's name containing `session`, so an aliased binding can slip through;
 * query arguments that are variables or non-object literals are conservatively
 * reported as errors; exact/batched `_id` reads and non-session repositories
 * are allowed.
 */
const sessionFindSyncRule = {
    meta: {
        type: 'problem',
        docs: {
            description:
                'Disallow findSync scans without an _id condition on the session repository'
        },
        schema: [],
        messages: {
            restricted:
                'findSync on the session repository parses every session document on the main ' +
                'thread. Use idsSync() for ids, findFieldsSync(query, fields) for selected fields, ' +
                'or filter by _id to read full documents. See docs/architecture/data.md.'
        }
    },
    create(context) {
        return {
            CallExpression(node) {
                const callee = node.callee;
                if (callee.type !== 'MemberExpression') {
                    return;
                }
                if (propertyName(callee) !== 'findSync') {
                    return;
                }
                if (!isSessionRepository(callee.object)) {
                    return;
                }
                if (hasIdCondition(node.arguments[0])) {
                    return;
                }
                context.report({ node, messageId: 'restricted' });
            }
        };
    }
};

module.exports = tseslint.config(
    {
        ignores: [
            'dist/**',
            'release/**',
            'coverage/**',
            'webpack-visualization/**',
            '.local/**',
            'public/**',
            'node_modules/**'
        ]
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        // Plain Node scripts that lint-staged can hand to eslint (jest setup
        // files, mock helpers): no DOM, CommonJS modules, no TS-only rules.
        files: ['test/**/*.js', 'mocks/**/*.js', '__mocks__/**/*.js'],
        languageOptions: {
            globals: {
                ...globals.node,
                ...globals.commonjs,
                ...globals.jest,
                ...globals.browser
            }
        },
        rules: {
            '@typescript-eslint/no-require-imports': 'off',
            '@typescript-eslint/no-var-requires': 'off'
        }
    },
    {
        files: ['src/**/*.{ts,tsx}', 'test/**/*.ts', 'mocks/**/*.ts'],
        languageOptions: {
            globals: {
                ...globals.node,
                ...globals.browser,
                ...globals.jest
            },
            parserOptions: {
                ecmaFeatures: { jsx: true }
            }
        },
        plugins: {
            'react-hooks': reactHooks
        },
        rules: {
            // TypeScript takes care of unknown identifiers (and knows the globals
            // of every environment this project runs in).
            'no-undef': 'off',
            'no-empty': ['error', { allowEmptyCatch: true }],
            // The rules below are newly enforced by eslint: tslint never checked
            // them and the existing code violates them in places that are
            // unrelated to this migration, so they start as warnings.
            'no-useless-escape': 'warn',
            'no-control-regex': 'warn',
            '@typescript-eslint/no-unused-expressions': 'warn',
            '@typescript-eslint/no-unused-vars': [
                'warn',
                {
                    argsIgnorePattern: '^_',
                    // `React` is used implicitly: `tsconfig.json` compiles JSX
                    // with the classic transform, so every element needs the
                    // binding in scope, but this rule cannot see through JSX.
                    // A file whose only React use is JSX (a test rendering
                    // markup) was therefore reported as unused.
                    varsIgnorePattern: '^_|^React$',
                    caughtErrors: 'none'
                }
            ],
            'react-hooks/rules-of-hooks': 'warn',
            'react-hooks/exhaustive-deps': 'warn',
            '@typescript-eslint/no-explicit-any': 'off',
            '@typescript-eslint/no-unsafe-function-type': 'off',
            '@typescript-eslint/no-empty-function': 'off',
            '@typescript-eslint/no-non-null-assertion': 'off',
            '@typescript-eslint/ban-ts-comment': 'off',
            '@typescript-eslint/no-var-requires': 'off',
            '@typescript-eslint/no-require-imports': 'off'
        }
    },
    {
        files: ['src/**/*.{ts,tsx}'],
        plugins: {
            local: {
                rules: {
                    'session-find-sync': sessionFindSyncRule
                }
            }
        },
        rules: {
            'local/session-find-sync': 'error',
            // Every in-app message goes through the feedback layer, which is what
            // keeps channel (toast / notice / dialog), position, lifetime, styling
            // and copy consistent. Content dialogs go through AppModal so they
            // share the instant software-rendering-friendly motion; use
            // `feedback.confirm` / `feedback.alert` for decisions and
            // acknowledgements.
            'no-restricted-imports': [
                'error',
                {
                    paths: [
                        {
                            name: 'antd',
                            importNames: ['message', 'notification', 'Modal'],
                            message:
                                'Use the feedback layer for toasts/notices and AppModal for ' +
                                'dialogs (src/renderer/components/AppModal).'
                        }
                    ]
                }
            ]
        }
    },
    {
        // Renderer runtime code (including the shared src/components library
        // that sits in the renderer bundle) runs in the browser sandbox: it
        // reaches the main process only through `window.api` and has no Node
        // globals. `import type` is erased before runtime, so main-process
        // payload types stay shareable. Renderer tests may import the real
        // database layer.
        files: ['src/renderer/**/*.{ts,tsx}', 'src/components/**/*.{ts,tsx}'],
        ignores: [
            'src/renderer/**/*.{test,spec}.{ts,tsx}',
            'src/components/**/*.{test,spec}.{ts,tsx}'
        ],
        rules: {
            '@typescript-eslint/no-restricted-imports': [
                'error',
                {
                    paths: [
                        {
                            name: 'electron',
                            allowTypeImports: true,
                            message:
                                'Renderer runtime code must reach the main process through ' +
                                'window.api (preload bridge), not import electron directly. ' +
                                'See docs/architecture/process-ipc.md.'
                        }
                    ],
                    patterns: [
                        {
                            group: nodeBuiltinModules,
                            allowTypeImports: true,
                            message:
                                'Renderer runtime code cannot import Node built-in modules; ' +
                                'the renderer has no Node globals. ' +
                                'See docs/architecture/process-ipc.md.'
                        },
                        {
                            regex: '^(\\.\\./)+main(/|$)|^src/main(/|$)',
                            allowTypeImports: true,
                            message:
                                'Renderer runtime code cannot import main-process modules; ' +
                                'use window.api (preload bridge) or move shared code to ' +
                                'src/shared. See docs/architecture/process-ipc.md.'
                        }
                    ]
                }
            ]
        }
    },
    {
        // AppModal is the one place that imports antd's Modal directly.
        files: ['src/renderer/components/AppModal.tsx'],
        rules: {
            'no-restricted-imports': 'off'
        }
    },
    {
        // The feedback layer is the one place that talks to antd directly.
        files: ['src/renderer/components/feedback/**/*.{ts,tsx}'],
        rules: {
            'no-restricted-imports': 'off'
        }
    },
    {
        // Minimal accessibility subset for TSX: accessible names, ARIA roles
        // and interaction semantics. Stylistic rules (autofocus, mouse hover
        // pairing, ...) are left out because they conflict with deliberate
        // project patterns; the rules behind them live in
        // docs/architecture/renderer.md.
        files: ['**/*.tsx'],
        plugins: {
            'jsx-a11y': jsxA11y
        },
        rules: {
            // Accessible names.
            'jsx-a11y/alt-text': 'error',
            'jsx-a11y/anchor-has-content': 'error',
            'jsx-a11y/control-has-associated-label': [
                'error',
                {
                    // Icon bridges render a glyph rather than text, so they
                    // cannot serve as a control's accessible name. They are
                    // ignored as elements themselves; a button wrapping only
                    // an icon must still carry its own aria-label.
                    controlComponents: ['Icon', 'AntdIcon', 'IconComponent'],
                    ignoreElements: [
                        'audio',
                        'canvas',
                        'embed',
                        'Icon',
                        'AntdIcon',
                        'IconComponent',
                        'input',
                        'textarea',
                        'tr',
                        'video'
                    ],
                    ignoreRoles: [
                        'grid',
                        'listbox',
                        'menu',
                        'menubar',
                        'radiogroup',
                        'row',
                        'tablist',
                        'toolbar',
                        'tree',
                        'treegrid'
                    ],
                    includeRoles: ['alert', 'dialog']
                }
            ],
            'jsx-a11y/label-has-associated-control': 'error',
            // Roles and ARIA attributes.
            'jsx-a11y/aria-props': 'error',
            'jsx-a11y/aria-proptypes': 'error',
            'jsx-a11y/aria-role': 'error',
            'jsx-a11y/aria-unsupported-elements': 'error',
            'jsx-a11y/role-has-required-aria-props': 'error',
            'jsx-a11y/role-supports-aria-props': 'error',
            'jsx-a11y/no-interactive-element-to-noninteractive-role': [
                'error',
                { tr: ['none', 'presentation'], canvas: ['img'] }
            ],
            'jsx-a11y/no-noninteractive-element-to-interactive-role': [
                'error',
                {
                    ul: ['listbox', 'menu', 'menubar', 'radiogroup', 'tablist', 'tree', 'treegrid'],
                    ol: ['listbox', 'menu', 'menubar', 'radiogroup', 'tablist', 'tree', 'treegrid'],
                    li: [
                        'menuitem',
                        'menuitemradio',
                        'menuitemcheckbox',
                        'option',
                        'row',
                        'tab',
                        'treeitem'
                    ],
                    table: ['grid'],
                    td: ['gridcell'],
                    fieldset: ['radiogroup', 'presentation']
                }
            ],
            // Interaction semantics: keyboard access, focusability, handlers.
            'jsx-a11y/interactive-supports-focus': [
                'error',
                {
                    tabbable: [
                        'button',
                        'checkbox',
                        'link',
                        'searchbox',
                        'spinbutton',
                        'switch',
                        'textbox'
                    ]
                }
            ],
            'jsx-a11y/click-events-have-key-events': 'error',
            'jsx-a11y/no-static-element-interactions': [
                'error',
                {
                    allowExpressionValues: true,
                    handlers: [
                        'onClick',
                        'onMouseDown',
                        'onMouseUp',
                        'onKeyPress',
                        'onKeyDown',
                        'onKeyUp'
                    ]
                }
            ],
            'jsx-a11y/no-noninteractive-element-interactions': [
                'error',
                {
                    handlers: [
                        'onClick',
                        'onError',
                        'onLoad',
                        'onMouseDown',
                        'onMouseUp',
                        'onKeyPress',
                        'onKeyDown',
                        'onKeyUp'
                    ],
                    alert: ['onKeyUp', 'onKeyDown', 'onKeyPress'],
                    body: ['onError', 'onLoad'],
                    dialog: ['onKeyUp', 'onKeyDown', 'onKeyPress'],
                    iframe: ['onError', 'onLoad'],
                    img: ['onError', 'onLoad']
                }
            ],
            'jsx-a11y/no-noninteractive-tabindex': [
                'error',
                { tags: [], roles: ['tabpanel'], allowExpressionValues: true }
            ],
            'jsx-a11y/tabindex-no-positive': 'error'
        }
    },
    prettier
);
