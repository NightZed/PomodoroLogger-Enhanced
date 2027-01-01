import path from 'path';
import v8 from 'v8';
import { ESLint } from 'eslint';

const rootDir = path.resolve(__dirname, '..');

export const SEVERITY_ERROR = 2;

export type LintMessage = {
    ruleId: string | null;
    severity: number;
    message: string;
    line: number;
};

// Jest's jsdom environment does not expose Node's structuredClone, which
// ESLint calls while merging rule options. v8.serialize/deserialize covers the
// plain data rule options are made of.
if (typeof globalThis.structuredClone !== 'function') {
    globalThis.structuredClone = ((value: unknown) =>
        v8.deserialize(v8.serialize(value))) as typeof structuredClone;
}

let eslint: ESLint | undefined;

/**
 * Lints an in-memory source snippet against the repository's real flat config.
 *
 * `relativePath` decides which config block applies (business renderer file,
 * main-process file, exempt path, test file, ...), so tests exercise the same
 * overrides that `pnpm lint` uses instead of a copied rule set.
 */
export async function lintSource(relativePath: string, source: string): Promise<LintMessage[]> {
    if (!eslint) {
        // ESLint loads flat configs with dynamic import(), which Jest's VM does
        // not support. Requiring the real config module gives ESLint the exact
        // same config array without copying or trimming any rule.
        const config = require(path.join(rootDir, 'eslint.config.js'));
        eslint = new ESLint({
            cwd: rootDir,
            overrideConfigFile: true,
            overrideConfig: config,
        });
    }

    const [result] = await eslint.lintText(source, {
        filePath: path.join(rootDir, relativePath),
    });

    return result.messages.map(({ ruleId, severity, message, line }) => ({
        ruleId,
        severity,
        message,
        line,
    }));
}
