import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    testTimeout: 15000,
    // Starting jsdom costs more CPU than most files' tests. Reuse workers, so tests must reset any shared
    // module or window state they change.
    isolate: false,
    maxWorkers: 4,
  },
});
