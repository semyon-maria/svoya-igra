import { defineConfig, exports } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'svoya-igra',
    entrypoint: './worker/index.ts',
    compatibilityDate: '2026-12-11',
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    exports: {
      GameRoom: exports.durableObject({ storage: 'sqlite' }),
    },
  },
});
