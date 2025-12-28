const { defineConfig } = require('vitest/config');

module.exports = defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'tests/',
        '*.config.js'
      ]
    },
    testTimeout: 10000,
    hookTimeout: 10000,
    // Reset modules between tests to ensure mocks are applied
    clearMocks: true,
    mockReset: true,
  }
});