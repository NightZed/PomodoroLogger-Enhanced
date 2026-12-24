const { merge } = require('webpack-merge');
const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer');
const path = require('path');
const fs = require('fs');
const createMinimizer = require('./webpack.minimizer');
const baseConfig = require('./webpack.renderer.config');

if (!fs.existsSync('./webpack-visualization')) {
    fs.mkdirSync('./webpack-visualization');
}

module.exports = merge(baseConfig, {
    mode: 'production',
    optimization: {
        minimizer: createMinimizer(),
    },
    plugins: [
        // Replaces webpack-visualizer-plugin, which only supports webpack 4.
        new BundleAnalyzerPlugin({
            analyzerMode: 'static',
            reportFilename: path.resolve(__dirname, 'webpack-visualization/renderer.html'),
            openAnalyzer: false
        })
    ]
});
