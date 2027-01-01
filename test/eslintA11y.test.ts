import { lintSource, SEVERITY_ERROR, type LintMessage } from './eslintHarness';

const a11yViolations = (messages: LintMessage[]) =>
    messages
        .filter((message) => message.ruleId?.startsWith('jsx-a11y/'))
        .map((message) => ({ rule: message.ruleId, severity: message.severity }));

describe('ESLint accessibility configuration', () => {
    it('reports an icon-only button without an accessible name as an error', async () => {
        const sample = [
            "import React from 'react';",
            "import { Icon } from './antdIcon';",
            'export const CloseButton = () => (',
            '    <button type="button" onClick={() => undefined}>',
            '        <Icon type="close" />',
            '    </button>',
            ');',
        ].join('\n');
        const messages = await lintSource('src/renderer/components/Example.tsx', sample);

        expect({
            sample,
            violations: a11yViolations(messages).filter(
                (violation) => violation.rule === 'jsx-a11y/control-has-associated-label'
            ),
        }).toEqual({
            sample,
            violations: [
                { rule: 'jsx-a11y/control-has-associated-label', severity: SEVERITY_ERROR },
            ],
        });
    });

    it('reports a clickable non-interactive element without keyboard semantics as an error', async () => {
        const sample = [
            "import React from 'react';",
            'export const ClickableBox = () => (',
            '    <div onClick={() => undefined}>click me</div>',
            ');',
        ].join('\n');
        const messages = await lintSource('src/renderer/components/Example.tsx', sample);

        expect({
            sample,
            violations: a11yViolations(messages).sort((a, b) =>
                String(a.rule).localeCompare(String(b.rule))
            ),
        }).toEqual({
            sample,
            violations: [
                { rule: 'jsx-a11y/click-events-have-key-events', severity: SEVERITY_ERROR },
                { rule: 'jsx-a11y/no-static-element-interactions', severity: SEVERITY_ERROR },
            ],
        });
    });

    it('does not flag an icon-only button with a valid aria-label', async () => {
        const sample = [
            "import React from 'react';",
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
            "import React from 'react';",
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
});
