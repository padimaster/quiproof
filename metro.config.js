// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Configure watchFolders to include assets
config.watchFolders = [path.resolve(__dirname)];

// Configure extraNodeModules for alias resolution
config.resolver.extraNodeModules = {
  '@': path.resolve(__dirname, 'src'),
  'assets': path.resolve(__dirname, 'assets'),
};

module.exports = config;

