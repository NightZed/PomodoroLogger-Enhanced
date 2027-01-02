const os = require('os');

const babelJest = (presets) => [
    'babel-jest',
    {
        babelrc: false,
        configFile: false,
        presets,
    },
];

const nodeEnvPreset = ['@babel/preset-env', { targets: { node: 'current' }, modules: 'commonjs' }];
const typescriptPreset = ['@babel/preset-typescript', { onlyRemoveTypeImports: false }];

module.exports = {
    // Coverage instrumentation slows every suite down. Run `pnpm test:coverage`
    // when a report is actually needed.
    collectCoverage: false,
    // Without this, Jest only reports files that a test happened to import, so
    // a module nobody exercises is simply missing from the report (the old
    // "76%" excluded 67 of 185 source files). Count every source file instead;
    // the report is lower but it is the real number.
    collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}', '!src/**/*.d.ts'],
    // Pins NODE_ENV=test and installs DOM polyfills the environment lacks before
    // any test module.
    setupFiles: ['<rootDir>/test/setup-env.js'],
    setupFilesAfterEnv: [
        '<rootDir>/test/react-act-environment.js',
        // Environment-level happy-dom alignment shims. Loaded before the
        // textarea wrapper in test/jsdom-compat.js because both wrap
        // getComputedStyle; the textarea proxy then sits on top of the
        // colour-normalising one.
        '<rootDir>/test/happy-dom-compat.js',
        '<rootDir>/test/jsdom-compat.js',
        '<rootDir>/test/console-gate.js',
        '<rootDir>/test/dbBridge.ts',
        '<rootDir>/test/i18n.ts',
    ],
    // jest 27+ defaults to the node environment, but the component tests need a
    // DOM. The default is happy-dom; jsdom remains available as a per-file
    // exception via the `@jest-environment jsdom` docblock (see docs/testing_standards.md
    // for the export-conditions caveat that comes with removing
    // customExportConditions). The shared environment shims in
    // `setupFilesAfterEnv` align happy-dom with the behaviour the suite was
    // written against.
    //
    // No `testEnvironmentOptions.customExportConditions` is needed here:
    // jest-environment-jsdom added the "browser" condition, which resolved
    // nanoid (src/utils/uid.ts) to its ESM browser entry and broke Jest's
    // CommonJS runtime. @happy-dom/jest-environment does not inject the
    // "browser" condition, so the resolver's require/node/default conditions
    // pick the CJS entries.
    testEnvironment: '@happy-dom/jest-environment',
    testMatch: ['**/*.(spec|test).[jt]s?(x)'],
    // TypeScript 7 has no JavaScript compiler API, so ts-jest cannot be used.
    // Babel strips the types for Jest; `pnpm typecheck` is the type-checking
    // step (the previous ts-jest setup already had diagnostics disabled).
    //
    // Keep the transform options free of RegExp/function values: Jest sends the
    // project config to parallel workers with JSON serialization, which turns a
    // RegExp into `{}`. A `test` override would then fail Babel validation
    // ("overrides[0].test must be a string/Function/RegExp"), so `.ts` and `.tsx`
    // use separate transform entries instead of one transform with overrides.
    transform: {
        '^.+\\.tsx$': babelJest([nodeEnvPreset, typescriptPreset, '@babel/preset-react']),
        '^.+\\.ts$': babelJest([nodeEnvPreset, typescriptPreset]),
        // marked 18 and react-hotkeys-hook 5 are ESM-only (no CJS entry).
        // Jest's VM runtime cannot require() their ESM files directly, so
        // transpile those dependencies.
        'node_modules[/\\\\](marked|react-hotkeys-hook)[/\\\\].+\\.js$': babelJest([nodeEnvPreset]),
    },
    // Keep the default node_modules exclusion, but allow the ESM dependencies
    // above through the transform. Other dependencies stay untouched.
    transformIgnorePatterns: ['/node_modules/(?!(marked|react-hotkeys-hook)/)'],
    moduleFileExtensions: ['ts', 'tsx', 'js', 'json', 'node'],
    moduleNameMapper: {
        '\\.(jpg|jpeg|png|gif|eot|otf|webp|svg|ttf|woff|woff2|mp4|webm|wav|mp3|m4a|aac|oga|dat)$':
            '<rootDir>/__mocks__/fileMock.js',
        '\\.(s?css|sass)$': '<rootDir>/__mocks__/styleMock.js',
        '(^|/)nativeWorkerFactory$': '<rootDir>/__mocks__/nativeWorkerFactory.js',
        // @ant-design/colors@v8 ships ESM 'es/'; icons@6 CJS build requires
        // '@ant-design/colors/es/generate', which breaks under Jest CJS.
        '^@ant-design/colors/es/generate$':
            '<rootDir>/node_modules/@ant-design/colors/lib/generate.js',
    },
    // Action tests exercise real SQLite transactions; give them room so a
    // loaded machine does not trip the default 5s per-test timeout.
    testTimeout: 30000,
    // Most of the wall time is DOM/antd setup and timer waiting rather than
    // raw CPU work, so Jest's default (cores - 1) leaves a core idle. Use all
    // available cores, capped so a many-core machine does not spawn a worker
    // per test file.
    maxWorkers: Math.min(8, os.cpus().length),
    // Keep the Babel output cache inside the project instead of the OS temp
    // directory, so CI can restore it with actions/cache (the default `/tmp`
    // location dies with the runner). Jest still keys every entry by the source
    // text and the resolved Babel options, so a stale cache cannot hide a
    // source change. Restoring it after `pnpm install` keeps the step
    // independent of how pnpm treats node_modules.
    cacheDirectory: '<rootDir>/node_modules/.cache/jest',
    // DOM (default happy-dom) + antd suites accumulate heap across the files a
    // worker runs; a worker used to die with "Zone Allocation failed" near the
    // end of a full run (UserGuide/Dialog.test.tsx was the usual last straw).
    // Restart a worker once it goes idle above this ceiling instead of letting
    // it die.
    workerIdleMemoryLimit: '1GB',
    // Nothing consumes the HTML coverage report (locally or in CI), so emit flat
    // files only. This also avoids Windows-specific problems in reporters that
    // turn source paths into directories.
    coverageReporters: ['text', 'lcovonly', 'json-summary'],
    roots: ['<rootDir>'],
    modulePaths: ['<rootDir>'],
    moduleDirectories: ['node_modules'],
    // For Circle CI
    reporters: ['default', 'jest-junit'],
};
