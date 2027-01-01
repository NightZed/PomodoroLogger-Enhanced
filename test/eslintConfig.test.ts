import { lintSource, SEVERITY_ERROR, type LintMessage } from './eslintHarness';

const restrictedImportRule = 'no-restricted-imports';

function restrictedImportViolations(messages: LintMessage[]) {
    return messages
        .filter((message) => message.ruleId === restrictedImportRule)
        .map((message) => ({ severity: message.severity, message: message.message }));
}

describe('ESLint configuration', () => {
    describe('antd message / notification / Modal imports', () => {
        it.each(['message', 'notification', 'Modal'])(
            'fails lint as an error when business renderer code imports antd %s',
            async (name) => {
                const sample = `import { ${name} } from 'antd';\nexport const api = ${name};\n`;
                const messages = await lintSource('src/renderer/components/Example.tsx', sample);

                const violations = restrictedImportViolations(messages);
                expect({
                    name,
                    rule: restrictedImportRule,
                    sample,
                    violations: violations.map((violation) => ({
                        severity: violation.severity,
                        pointsToFeedback: violation.message.includes('feedback'),
                        pointsToAppModal: violation.message.includes('AppModal'),
                    })),
                }).toEqual({
                    name,
                    rule: restrictedImportRule,
                    sample,
                    violations: [
                        {
                            severity: SEVERITY_ERROR,
                            pointsToFeedback: true,
                            pointsToAppModal: true,
                        },
                    ],
                });
            }
        );

        it('does not flag other antd imports in business renderer code', async () => {
            const sample = "import { Button } from 'antd';\nexport const Ui = Button;\n";
            const messages = await lintSource('src/renderer/components/Example.tsx', sample);

            expect({
                rule: restrictedImportRule,
                sample,
                violations: restrictedImportViolations(messages),
            }).toEqual({
                rule: restrictedImportRule,
                sample,
                violations: [],
            });
        });

        it('allows AppModal to import antd Modal directly', async () => {
            const sample = "import { Modal } from 'antd';\nexport const Dialog = Modal;\n";
            const messages = await lintSource('src/renderer/components/AppModal.tsx', sample);

            expect({
                path: 'src/renderer/components/AppModal.tsx',
                rule: restrictedImportRule,
                sample,
                violations: restrictedImportViolations(messages),
            }).toEqual({
                path: 'src/renderer/components/AppModal.tsx',
                rule: restrictedImportRule,
                sample,
                violations: [],
            });
        });

        it('allows the feedback layer to import antd message, notification and Modal directly', async () => {
            const sample =
                "import { message, notification, Modal } from 'antd';\n" +
                'export const feedbackApi = { message, notification, Modal };\n';
            const messages = await lintSource('src/renderer/components/feedback/index.ts', sample);

            expect({
                path: 'src/renderer/components/feedback/index.ts',
                rule: restrictedImportRule,
                sample,
                violations: restrictedImportViolations(messages),
            }).toEqual({
                path: 'src/renderer/components/feedback/index.ts',
                rule: restrictedImportRule,
                sample,
                violations: [],
            });
        });
    });
});
