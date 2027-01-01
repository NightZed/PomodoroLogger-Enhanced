import { lintSource, SEVERITY_ERROR, type LintMessage } from './eslintHarness';

const findSyncRule = 'local/session-find-sync';
const samplePath = 'src/main/db/example.ts';

function findSyncViolations(messages: LintMessage[]) {
    return messages
        .filter((message) => message.ruleId === findSyncRule)
        .map((message) => ({
            severity: message.severity,
            pointsToIdsSync: message.message.includes('idsSync'),
            pointsToFindFieldsSync: message.message.includes('findFieldsSync'),
            pointsToDataDoc: message.message.includes('docs/architecture/data.md'),
        }));
}

describe('ESLint configuration', () => {
    describe('session repository findSync scans', () => {
        it.each([
            ['no query argument', 'sessionsRepo.findSync();'],
            ['empty query object', 'sessionsRepo.findSync({});'],
            ['query without _id', "sessionsRepo.findSync({ boardId: 'b1' });"],
            ['sessionDB member query without _id', 'DBs.sessionDB.findSync({ startTime: 1 });'],
            ['sessions member with no query', 'repos.sessions.findSync();'],
        ])(
            'fails lint as an error when findSync on a session repository has %s',
            async (label, statement) => {
                const sample = `${statement}\nexport const done = true;\n`;
                const messages = await lintSource(samplePath, sample);

                expect({
                    label,
                    rule: findSyncRule,
                    sample,
                    violations: findSyncViolations(messages),
                }).toEqual({
                    label,
                    rule: findSyncRule,
                    sample,
                    violations: [
                        {
                            severity: SEVERITY_ERROR,
                            pointsToIdsSync: true,
                            pointsToFindFieldsSync: true,
                            pointsToDataDoc: true,
                        },
                    ],
                });
            }
        );

        it.each([
            ['an exact _id lookup', 'sessionsRepo.findSync({ _id: session._id });'],
            ['a batched _id lookup', 'sessionsRepo.findSync({ _id: { $in: sessionIds } });'],
            [
                'a typed batched _id lookup',
                'sessionsRepo.findSync<PomodoroRecord>({ _id: { $in: sessionIds } });',
            ],
            ['an idsSync call', 'sessionsRepo.idsSync();'],
            ['a findFieldsSync call', "sessionsRepo.findFieldsSync({}, ['boardId']);"],
            ['a non-session repository findSync without query', 'cardsRepo.findSync();'],
            ['a non-session repository findSync with empty query', 'boardsRepo.findSync({});'],
            [
                'a non-session repository findSync without _id',
                "DBs.cardsDB.findSync({ title: 'card' });",
            ],
        ])('does not flag %s', async (label, statement) => {
            const sample = `${statement}\nexport const done = true;\n`;
            const messages = await lintSource(samplePath, sample);

            expect({
                label,
                rule: findSyncRule,
                sample,
                violations: findSyncViolations(messages),
            }).toEqual({
                label,
                rule: findSyncRule,
                sample,
                violations: [],
            });
        });
    });
});
