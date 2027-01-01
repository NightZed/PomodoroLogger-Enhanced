import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import os from 'os';
import path from 'path';
import { TextDecoder as NodeTextDecoder } from 'util';

const rootDir = path.resolve(__dirname, '..');
const MINIMUM_WEBPACK_VERSION = '5.114.3';
const BUILD_DOCS = 'docs/architecture/build-release.md';

type PackageJson = {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
};

type WebpackRule = {
    test?: unknown;
    loader?: string;
    use?: unknown;
    rules?: WebpackRule[];
    oneOf?: WebpackRule[];
};

type WebpackConfig = {
    module?: { rules?: WebpackRule[] };
};

const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8')) as PackageJson;

// TypeScript 7 ships a native compiler without the JavaScript compiler API
// that ts-loader / ts-jest depend on. Babel is the only transpiler in this
// repo for webpack and Jest (see docs/architecture/build-release.md), so a
// loader from this list breaks the build or the test pipeline.
const FORBIDDEN_TS_COMPILER_LOADERS = [
    'ts-loader',
    'awesome-typescript-loader',
    'typescript-loader',
    'ts-jest',
];

type ParsedVersion = {
    core: [number, number, number];
    prerelease: string | null;
};

function parseVersion(version: string): ParsedVersion {
    const match = /^(\d+)\.(\d+)\.(\d+)(?:-([^+]+))?/.exec(version);
    if (!match) {
        throw new Error(`无法解析版本号 "${version}"，需要 SemVer 形式（如 5.114.3）`);
    }

    return {
        core: [Number(match[1]), Number(match[2]), Number(match[3])],
        prerelease: match[4] ?? null,
    };
}

function comparePrereleaseIdentifiers(left: string, right: string): number {
    const aParts = left.split('.');
    const bParts = right.split('.');
    const length = Math.max(aParts.length, bParts.length);

    for (let i = 0; i < length; i += 1) {
        const a = aParts[i];
        const b = bParts[i];
        if (a === undefined) {
            return -1;
        }
        if (b === undefined) {
            return 1;
        }
        if (a === b) {
            continue;
        }
        const aNumeric = /^\d+$/.test(a);
        const bNumeric = /^\d+$/.test(b);
        if (aNumeric && bNumeric) {
            return Number(a) - Number(b);
        }
        if (aNumeric) {
            return -1;
        }
        if (bNumeric) {
            return 1;
        }
        return a < b ? -1 : 1;
    }

    return 0;
}

function compareVersions(left: string, right: string): number {
    const a = parseVersion(left);
    const b = parseVersion(right);

    for (let i = 0; i < 3; i += 1) {
        if (a.core[i] !== b.core[i]) {
            return a.core[i] - b.core[i];
        }
    }

    if (a.prerelease === b.prerelease) {
        return 0;
    }
    if (a.prerelease === null) {
        return 1;
    }
    if (b.prerelease === null) {
        return -1;
    }
    return comparePrereleaseIdentifiers(a.prerelease, b.prerelease);
}

function readInstalledWebpackVersion(): string {
    const manifestPath = require.resolve('webpack/package.json', { paths: [rootDir] });
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { version?: unknown };
    if (typeof manifest.version !== 'string' || manifest.version.length === 0) {
        throw new Error(`webpack 的 package.json（${manifestPath}）缺少 version 字段`);
    }
    return manifest.version;
}

function loadWebpackConfigs(): Array<{ file: string; config: WebpackConfig }> {
    const files = [
        'webpack.main.config.js',
        'webpack.main.prod.config.js',
        'webpack.renderer.config.js',
        'webpack.renderer.dev.config.js',
        'webpack.renderer.prod.config.js',
    ];
    const previousCwd = process.cwd();
    // The production configs create ./webpack-visualization in the current
    // working directory when loaded; use a throwaway directory so loading the
    // real configs does not leave files in the repo.
    const scratchDir = mkdtempSync(path.join(os.tmpdir(), 'pomodoro-webpack-config-'));
    // jsdom hides Node's TextDecoder global, but the production configs load
    // webpack-bundle-analyzer (via @discoveryjs/json-ext), which needs it.
    const textGlobals = globalThis as { TextDecoder?: unknown };
    const hadTextDecoder = textGlobals.TextDecoder !== undefined;
    if (!hadTextDecoder) {
        textGlobals.TextDecoder = NodeTextDecoder;
    }
    process.chdir(scratchDir);
    try {
        return files.map((file) => ({
            file,
            config: require(path.join(rootDir, file)) as WebpackConfig,
        }));
    } finally {
        process.chdir(previousCwd);
        if (!hadTextDecoder) {
            delete textGlobals.TextDecoder;
        }
        rmSync(scratchDir, { recursive: true, force: true });
    }
}

function matchesCondition(condition: unknown, target: string): boolean {
    if (condition === undefined) {
        return true;
    }
    if (condition instanceof RegExp) {
        condition.lastIndex = 0;
        return condition.test(target);
    }
    if (typeof condition === 'string') {
        return target.startsWith(condition);
    }
    if (typeof condition === 'function') {
        return Boolean((condition as (value: string) => boolean)(target));
    }
    if (Array.isArray(condition)) {
        return condition.some((item) => matchesCondition(item, target));
    }
    if (condition && typeof condition === 'object') {
        const group = condition as {
            test?: unknown;
            and?: unknown[];
            or?: unknown[];
            not?: unknown;
        };
        if (Array.isArray(group.and)) {
            return group.and.every((item) => matchesCondition(item, target));
        }
        if (Array.isArray(group.or)) {
            return group.or.some((item) => matchesCondition(item, target));
        }
        if (group.not !== undefined) {
            return !matchesCondition(group.not, target);
        }
        if (group.test !== undefined) {
            return matchesCondition(group.test, target);
        }
    }
    return false;
}

function collectLoaders(use: unknown): string[] {
    if (typeof use === 'string') {
        return [use];
    }
    if (Array.isArray(use)) {
        return use.flatMap(collectLoaders);
    }
    if (use && typeof use === 'object') {
        const entry = use as { loader?: unknown; use?: unknown };
        const own = typeof entry.loader === 'string' ? [entry.loader] : [];
        return [...own, ...collectLoaders(entry.use)];
    }
    return [];
}

function ruleLoaders(rule: WebpackRule): string[] {
    const own = typeof rule.loader === 'string' ? [rule.loader] : [];
    return [...own, ...collectLoaders(rule.use)];
}

function walkRules(
    rules: WebpackRule[] | undefined,
    target: string | null,
    visit: (rule: WebpackRule, matchesTarget: boolean) => void,
    parentMatches = true
): void {
    for (const rule of rules ?? []) {
        const matchesTarget =
            parentMatches && (target === null || matchesCondition(rule.test, target));
        visit(rule, matchesTarget);
        walkRules(rule.rules, target, visit, matchesTarget);
        walkRules(rule.oneOf, target, visit, matchesTarget);
    }
}

function allRules(config: WebpackConfig): WebpackRule[] {
    const rules: WebpackRule[] = [];
    walkRules(config.module?.rules, null, (rule) => rules.push(rule));
    return rules;
}

function loadersForTarget(config: WebpackConfig, target: string): string[] {
    const loaders: string[] = [];
    walkRules(config.module?.rules, target, (rule, matches) => {
        if (matches) {
            loaders.push(...ruleLoaders(rule));
        }
    });
    return loaders;
}

function normalizeLoader(loader: string): string {
    return loader.split('?')[0].replace(/\\/g, '/');
}

function loaderPackageName(loader: string): string | null {
    const normalized = normalizeLoader(loader);
    const marker = '/node_modules/';
    let remainder: string;
    const markerIndex = normalized.lastIndexOf(marker);
    if (markerIndex !== -1) {
        remainder = normalized.slice(markerIndex + marker.length);
    } else if (normalized.startsWith('node_modules/')) {
        remainder = normalized.slice('node_modules/'.length);
    } else if (
        normalized.startsWith('.') ||
        normalized.startsWith('/') ||
        /^[A-Za-z]:\//.test(normalized)
    ) {
        return null;
    } else {
        remainder = normalized;
    }

    const segments = remainder.split('/');
    if (segments[0].startsWith('@')) {
        return segments.length > 1 ? `${segments[0]}/${segments[1]}` : segments[0];
    }
    return segments[0] || null;
}

function isBabelLoader(loader: string): boolean {
    return loaderPackageName(loader) === 'babel-loader';
}

function forbiddenLoaderName(loader: string): string | null {
    const name = loaderPackageName(loader);
    return name !== null && FORBIDDEN_TS_COMPILER_LOADERS.includes(name) ? name : null;
}

function jestTransformerName(transformer: unknown): string | null {
    if (typeof transformer === 'string') {
        return transformer;
    }
    if (Array.isArray(transformer) && typeof transformer[0] === 'string') {
        return transformer[0];
    }
    return null;
}

describe('build toolchain contract', () => {
    // Regression: webpack 5.114.0 ~ 5.114.2 shipped a minifier that silently
    // miscompiled React 19.3.1 and @rc-component/dialog (see
    // docs/architecture/build-release.md). A downgrade must fail here with
    // the installed version visible.
    it('installs webpack 5.114.3 or newer', () => {
        const actualVersion = readInstalledWebpackVersion();

        expect({
            webpackVersion: actualVersion,
            minimumVersion: MINIMUM_WEBPACK_VERSION,
            satisfiesMinimum: compareVersions(actualVersion, MINIMUM_WEBPACK_VERSION) >= 0,
            docs: BUILD_DOCS,
        }).toEqual({
            webpackVersion: actualVersion,
            minimumVersion: MINIMUM_WEBPACK_VERSION,
            satisfiesMinimum: true,
            docs: BUILD_DOCS,
        });
    });

    it('does not declare or install a TypeScript compiler API loader', () => {
        const declared = new Set([
            ...Object.keys(pkg.dependencies ?? {}),
            ...Object.keys(pkg.devDependencies ?? {}),
        ]);

        for (const loader of FORBIDDEN_TS_COMPILER_LOADERS) {
            expect({
                loader,
                declaredInManifest: declared.has(loader),
                installed: existsSync(path.join(rootDir, 'node_modules', loader, 'package.json')),
                docs: BUILD_DOCS,
            }).toEqual({
                loader,
                declaredInManifest: false,
                installed: false,
                docs: BUILD_DOCS,
            });
        }
    });

    describe('real webpack configurations', () => {
        const webpackConfigs = loadWebpackConfigs();

        it('do not reference a TypeScript compiler API loader in any rule', () => {
            for (const { file, config } of webpackConfigs) {
                const rules = allRules(config);
                expect({
                    file,
                    ruleCount: rules.length,
                    hasRules: rules.length > 0,
                    docs: BUILD_DOCS,
                }).toEqual({
                    file,
                    ruleCount: expect.any(Number),
                    hasRules: true,
                    docs: BUILD_DOCS,
                });
                for (const rule of rules) {
                    for (const loader of ruleLoaders(rule)) {
                        expect({
                            file,
                            loader,
                            forbiddenLoader: forbiddenLoaderName(loader),
                            docs: BUILD_DOCS,
                        }).toEqual({
                            file,
                            loader,
                            forbiddenLoader: null,
                            docs: BUILD_DOCS,
                        });
                    }
                }
            }
        });

        it('transpile TypeScript and TSX only through babel-loader', () => {
            for (const { file, config } of webpackConfigs) {
                for (const target of ['src/example.ts', 'src/example.tsx']) {
                    const loaders = loadersForTarget(config, target);
                    expect({
                        file,
                        target,
                        loaders,
                        onlyBabelLoader: loaders.length > 0 && loaders.every(isBabelLoader),
                        docs: BUILD_DOCS,
                    }).toEqual({
                        file,
                        target,
                        loaders,
                        onlyBabelLoader: true,
                        docs: BUILD_DOCS,
                    });
                }
            }
        });
    });

    it('transforms TypeScript test files only through babel-jest', () => {
        const jestConfig = require(path.join(rootDir, 'jest.config.js')) as {
            transform?: Record<string, unknown>;
        };
        const transform = jestConfig.transform ?? {};

        for (const target of ['src/example.ts', 'src/example.tsx']) {
            const matching = Object.entries(transform)
                .filter(([pattern]) => new RegExp(pattern).test(`/${target}`))
                .map(([pattern, transformer]) => ({
                    pattern,
                    transformer: jestTransformerName(transformer),
                }));

            expect({
                target,
                matching,
                onlyBabelJest:
                    matching.length > 0 &&
                    matching.every((entry) => entry.transformer === 'babel-jest'),
                docs: BUILD_DOCS,
            }).toEqual({
                target,
                matching,
                onlyBabelJest: true,
                docs: BUILD_DOCS,
            });
        }
    });
});
