import { describe, expect, it } from 'vitest';

import { getRandomUserAgent } from './getRandomUserAgent.ts';

describe('getRandomUserAgent Utility Function', () => {
	const userAgents = Array.from({ length: 200 }, getRandomUserAgent);

	it('Should always be Firefox or Edge', () => {
		for (const userAgent of userAgents) {
			expect(userAgent).toMatch(/^Mozilla\/5\.0 \([^)]+\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) .*(Firefox|Edg)\/\d+\.0[\d.]*$/);
		}
	});

	it('Should not be always the same', () => {
		expect(new Set(userAgents).size).toBeGreaterThan(1);
	});
});
