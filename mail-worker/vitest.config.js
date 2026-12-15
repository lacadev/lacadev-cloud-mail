import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
	test: {
		exclude: ['test/index.spec.js', 'node_modules/**'],
		poolOptions: {
			workers: {
				wrangler: { configPath: './wrangler-dev.toml' },
			},
		},
	},
});
