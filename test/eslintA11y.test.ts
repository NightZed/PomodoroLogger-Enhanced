import { lintSource, SEVERITY_ERROR, type LintMessage } from './eslintHarness';

const a11yViolations = (messages: LintMessage[]) =>
    messages
        .filter((message) => message.ruleId?.startsWith('jsx-a11y/'))
        .map((message) => ({ rule: message.ruleId, severity: message.severity }));

const ruleErrorViolations = (messages: LintMessage[], rule: string) =>
    a11yViolations(messages).filter((violation) => violation.rule === rule);

const violatingSamples = [
    {
        rule: 'jsx-a11y/alt-text',
        sample: 'export const Example = () => <img src="logo.png" />;',
    },
    {
        rule: 'jsx-a11y/anchor-has-content',
        sample: 'export const Example = () => <a href="https://example.com" />;',
    },
    {
        rule: 'jsx-a11y/control-has-associated-label',
        sample: [
            "import { Icon } from './antdIcon';",
            'export const Example = () => (',
            '    <button type="button" onClick={() => undefined}>',
            '        <Icon type="close" />',
            '    </button>',
            ');',
        ].join('\n'),
    },
    {
        rule: 'jsx-a11y/label-has-associated-control',
        sample: 'export const Example = () => <label>Name</label>;',
    },
    {
        rule: 'jsx-a11y/aria-props',
        sample: 'export const Example = () => <div aria-foo="bar" />;',
    },
    {
        rule: 'jsx-a11y/aria-proptypes',
        sample: 'export const Example = () => <div aria-hidden="yes" />;',
    },
    {
        rule: 'jsx-a11y/aria-role',
        sample: 'export const Example = () => <div role="not-a-role" />;',
    },
    {
        rule: 'jsx-a11y/aria-unsupported-elements',
        sample: 'export const Example = () => <meta aria-hidden="true" />;',
    },
    {
        rule: 'jsx-a11y/role-has-required-aria-props',
        sample: 'export const Example = () => <div role="checkbox" />;',
    },
    {
        rule: 'jsx-a11y/role-supports-aria-props',
        sample: 'export const Example = () => <div role="button" aria-checked="true" />;',
    },
    {
        rule: 'jsx-a11y/no-interactive-element-to-noninteractive-role',
        sample: 'export const Example = () => <button type="button" role="none">Save</button>;',
    },
    {
        rule: 'jsx-a11y/no-noninteractive-element-to-interactive-role',
        sample: 'export const Example = () => <h1 role="button">Title</h1>;',
    },
    {
        rule: 'jsx-a11y/interactive-supports-focus',
        sample: [
            'export const Example = () => (',
            '    <div role="button" onClick={() => undefined} onKeyDown={() => undefined}>',
            '        Click',
            '    </div>',
            ');',
        ].join('\n'),
    },
    {
        rule: 'jsx-a11y/click-events-have-key-events',
        sample: 'export const Example = () => <div onClick={() => undefined}>click me</div>;',
    },
    {
        rule: 'jsx-a11y/no-static-element-interactions',
        sample: 'export const Example = () => <div onClick={() => undefined}>click me</div>;',
    },
    {
        rule: 'jsx-a11y/no-noninteractive-element-interactions',
        sample: [
            'export const Example = () => (',
            '    <div role="group" onKeyDown={() => undefined}>',
            '        group',
            '    </div>',
            ');',
        ].join('\n'),
    },
    {
        rule: 'jsx-a11y/no-noninteractive-tabindex',
        sample: 'export const Example = () => <div tabIndex={0}>x</div>;',
    },
    {
        rule: 'jsx-a11y/tabindex-no-positive',
        sample: 'export const Example = () => <button type="button" tabIndex={1}>Save</button>;',
    },
];

describe('ESLint accessibility configuration', () => {
    it.each(violatingSamples)(
        '$rule reports an error for its violating sample',
        async ({ rule, sample }) => {
            const messages = await lintSource('src/renderer/components/Example.tsx', sample);

            expect({
                rule,
                sample,
                violations: ruleErrorViolations(messages, rule),
            }).toEqual({
                rule,
                sample,
                violations: [{ rule, severity: SEVERITY_ERROR }],
            });
        }
    );

    it('does not flag an icon-only button with a valid aria-label', async () => {
        const sample = [
            "import { Icon } from './antdIcon';",
            'export const CloseButton = () => (',
            '    <button type="button" aria-label="Close" onClick={() => undefined}>',
            '        <Icon type="close" />',
            '    </button>',
            ');',
        ].join('\n');
        const messages = await lintSource('src/renderer/components/Example.tsx', sample);

        expect({
            sample,
            violations: a11yViolations(messages),
        }).toEqual({
            sample,
            violations: [],
        });
    });

    it('does not flag native buttons and interactive elements with correct semantics', async () => {
        const sample = [
            'export const Actions = () => (',
            '    <>',
            '        <button type="button" onClick={() => undefined}>',
            '            Save',
            '        </button>',
            '        <div',
            '            role="button"',
            '            tabIndex={0}',
            '            onClick={() => undefined}',
            '            onKeyDown={() => undefined}',
            '        >',
            '            Cancel',
            '        </div>',
            '    </>',
            ');',
        ].join('\n');
        const messages = await lintSource('src/renderer/components/Example.tsx', sample);

        expect({
            sample,
            violations: a11yViolations(messages),
        }).toEqual({
            sample,
            violations: [],
        });
    });

    it('does not flag valid labels, controls and ARIA attributes', async () => {
        const sample = [
            'export const Form = () => (',
            '    <div role="checkbox" aria-checked="false" tabIndex={0}>',
            '        <label htmlFor="name">Name</label>',
            '        <input id="name" aria-describedby="hint" />',
            '        <span id="hint">Your name</span>',
            '    </div>',
            ');',
        ].join('\n');
        const messages = await lintSource('src/renderer/components/Example.tsx', sample);

        expect({
            sample,
            violations: a11yViolations(messages),
        }).toEqual({
            sample,
            violations: [],
        });
    });
});
