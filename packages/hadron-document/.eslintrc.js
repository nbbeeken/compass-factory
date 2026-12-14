'use strict';
module.exports = {
  root: true,
  extends: ['@mongodb-js/eslint-config-compass'],
  parserOptions: {
    tsconfigRootDir: __dirname,
    project: ['./tsconfig.json'],
  },
  overrides: [
    {
      // Elements with Object or Array values are expanded into child elements,
      // so editors only ever stringify leaf values, which have a meaningful
      // String() form even though BSONValue includes plain objects
      files: ['src/editor/**/*.ts'],
      rules: {
        '@typescript-eslint/no-base-to-string': 'off',
      },
    },
  ],
};
