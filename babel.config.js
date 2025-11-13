/* eslint-disable no-undef */
const path = require('path');

module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      [
        'module-resolver',
        {
          root: ['./'],
          alias: {
            'assets': path.resolve(__dirname, 'assets'),
            '@': path.resolve(__dirname, 'src'),
          },
          extensions: ['.ios.js', '.android.js', '.js', '.ts', '.tsx', '.json', '.png', '.jpg', '.jpeg', '.gif', '.webp'],
        },
      ],
      'react-native-reanimated/plugin',
    ],
  };
};

