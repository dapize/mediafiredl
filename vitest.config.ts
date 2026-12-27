import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			"@features": fileURLToPath(new URL("./src/features", import.meta.url)),
			"@i18n": fileURLToPath(new URL("./src/i18n", import.meta.url)),
			"@shared": fileURLToPath(new URL("./src/shared", import.meta.url)),
			"@package.json": fileURLToPath(new URL("./package.json", import.meta.url)),
		},
	},
	test: {
		coverage: {
			include: ["src/**/*.ts"],
			exclude: ["src/**/index.ts", "src/**/*.types.ts", "src/**/*.test.ts", "node_modules/**"],
			reporter: ["html", "json", "lcov", "text"],
		},
		globals: true,
	},
});
