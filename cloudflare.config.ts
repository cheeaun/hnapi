import { defineConfig, exports, triggers } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'hnapi',
    entrypoint: './src/index.js',
    compatibilityDate: '2026-12-16',
    domains: ['api.hackerwebapp.com'],
    cache: {
      enabled: true,
      crossVersionCache: true,
    },
    exports: {
      default: exports.worker({ cache: { enabled: false } }),
      Api: exports.worker({ cache: { enabled: true } }),
    },
    triggers: [triggers.scheduled({ schedule: '*/5 * * * *' })],
    placement: { mode: 'smart' },
    observability: {
      enabled: true,
    },
  },
});
