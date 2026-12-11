import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Nest's DI relies on emitDecoratorMetadata, which esbuild doesn't support: compile with SWC.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: { include: ['test/**/*.test.ts'] },
});
