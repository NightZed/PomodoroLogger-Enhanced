import { lintSource, SEVERITY_ERROR, type LintMessage } from './eslintHarness';

const boundaryRule = '@typescript-eslint/no-restricted-imports';
const docsPointer = 'docs/architecture/process-ipc.md';

function boundaryViolations(messages: LintMessage[]) {
    return messages
        .filter((message) => message.ruleId === boundaryRule)
        .map((message) => ({
            severity: message.severity,
            pointsToDocs: message.message.includes(docsPointer),
        }));
}

describe('ESLint renderer runtime boundary', () => {
    it.each([
        {
            scenario: 'main-process module',
            path: 'src/renderer/workers/index.ts',
            sample:
                "import { dbNames } from '../../main/db/types';\n" +
                'export const names = dbNames;\n',
        },
        {
            scenario: 'Node built-in module',
            path: 'src/renderer/components/Example.ts',
            sample: "import fs from 'fs';\nexport const readFile = fs.readFileSync;\n",
        },
        {
            scenario: 'node: prefixed Node built-in module',
            path: 'src/renderer/components/Example.ts',
            sample: "import path from 'node:path';\nexport const join = path.join;\n",
        },
        {
            scenario: 'electron module',
            path: 'src/renderer/components/Example.tsx',
            sample:
                "import { ipcRenderer } from 'electron';\n" +
                'export const renderer = ipcRenderer;\n',
        },
        {
            scenario: 'Node built-in from shared components',
            path: 'src/components/common/Example.ts',
            sample: "import fs from 'fs';\nexport const readFile = fs.readFileSync;\n",
        },
        {
            scenario: 'main-process module from shared components',
            path: 'src/components/common/Example.ts',
            sample:
                "import { dbNames } from '../../../main/db/types';\n" +
                'export const names = dbNames;\n',
        },
    ])(
        'fails lint as an error when renderer source imports a $scenario at runtime',
        async ({ scenario, path, sample }) => {
            const messages = await lintSource(path, sample);

            expect({
                scenario,
                rule: boundaryRule,
                path,
                sample,
                violations: boundaryViolations(messages),
            }).toEqual({
                scenario,
                rule: boundaryRule,
                path,
                sample,
                violations: [
                    {
                        severity: SEVERITY_ERROR,
                        pointsToDocs: true,
                    },
                ],
            });
        }
    );

    it('allows import type from main-process modules, Node built-ins and electron in renderer source', async () => {
        const path = 'src/renderer/components/Example.tsx';
        const sample =
            "import type { DbName } from '../../main/db/types';\n" +
            "import type { Stats } from 'node:fs';\n" +
            "import type { IpcRenderer } from 'electron';\n" +
            'export type Sample = { db: DbName; stats: Stats; ipc: IpcRenderer };\n';
        const messages = await lintSource(path, sample);

        expect({
            path,
            rule: boundaryRule,
            sample,
            violations: boundaryViolations(messages),
        }).toEqual({
            path,
            rule: boundaryRule,
            sample,
            violations: [],
        });
    });

    it('does not apply the boundary rule to renderer test files', async () => {
        const path = 'src/renderer/dataReload.test.ts';
        const sample =
            "import { DBs, runInTransaction } from '../main/db';\n" +
            "import fs from 'node:fs';\n" +
            'export const testDeps = { DBs, runInTransaction, fs };\n';
        const messages = await lintSource(path, sample);

        expect({
            path,
            rule: boundaryRule,
            sample,
            violations: boundaryViolations(messages),
        }).toEqual({
            path,
            rule: boundaryRule,
            sample,
            violations: [],
        });
    });

    it('does not apply the boundary rule to shared component test files', async () => {
        const path = 'src/components/common/Example.test.tsx';
        const sample =
            "import { dbNames } from '../../main/db/types';\n" +
            "import fs from 'node:fs';\n" +
            'export const testDeps = { dbNames, fs };\n';
        const messages = await lintSource(path, sample);

        expect({
            path,
            rule: boundaryRule,
            sample,
            violations: boundaryViolations(messages),
        }).toEqual({
            path,
            rule: boundaryRule,
            sample,
            violations: [],
        });
    });
});
