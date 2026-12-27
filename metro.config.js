const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// The web SQLite worker loads the duel save database through WebAssembly.
config.resolver.assetExts.push('wasm');

module.exports = config;
