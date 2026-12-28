import { defineConfig } from 'vitest/config';

export default defineConfig({
  cacheDir: 'artifacts/vitest-cache/browser',
  plugins: [{
    name: 'angular-worker-urls',
    enforce: 'pre',
    transform(code, id) {
      // Angular emits workers at the output root. Vitest serves specs at their source paths.
      if (code.includes('new Worker(')) {
        const fixed = code.replace(/new URL\((["'])(?:\.\/)?(worker-[\w-]+\.js)\1,\s*import\.meta\.url\)/g,
          "new URL('/$2', location.origin)");
        if (fixed !== code) return { code: fixed, map: null };
      }
      return undefined;
    },
  }],
  test: {
    restoreMocks: true,
    maxWorkers: 3,
  },
});
