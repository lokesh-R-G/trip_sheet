import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./backend/src/test-setup.ts'],
  },
});
