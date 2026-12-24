const MinimizerPlugin = require('minimizer-webpack-plugin');

/**
 * JS minimizer for production bundles.
 *
 * Explicit Terser: webpack 5.114's built-in `jsMinify` has already
 * miscompiled React 19's update queue (blank window) and rc-motion's
 * visibility state machine (dialogs close immediately, mask stays behind),
 * both silently. See docs/architecture/build-release.md; do not fall back to
 * webpack's default minimizer.
 */
module.exports = () => [
    new MinimizerPlugin({
        minify: {
            implementation: MinimizerPlugin.terserMinify,
            // Matches the passes webpack itself configured for its minimizer.
            options: { compress: { passes: 2 } },
        },
    }),
];
