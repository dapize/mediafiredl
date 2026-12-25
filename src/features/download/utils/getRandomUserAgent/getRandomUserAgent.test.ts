import { afterEach, describe, expect, it, vi } from 'vitest';

import { getRandomUserAgent } from './getRandomUserAgent';

describe('getRandomUserAgent Utility Function', () => {
	const userAgents = Array.from({ length: 200 }, getRandomUserAgent);

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('Should always be Firefox or Edge', () => {
		for (const userAgent of userAgents) {
			expect(userAgent).toMatch(/^Mozilla\/5\.0 \([^)]+\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) .*(Firefox|Edg)\/\d+\.0[\d.]*$/);
		}
	});

	it('Should not be always the same', () => {
		expect(new Set(userAgents).size).toBeGreaterThan(1);
	});

	it.each([
		['first', 0, 'Windows NT 10.0; Win64; x64', 'Firefox/95.0'],
		['last', 0.999999, 'X11; Ubuntu; Linux x86_64', 'Chrome/115.0.5999.99 Safari/537.36 Edg/115.0.1500.99'],
	])('Should include the %s platform, browser and versions', (_limit, random, platform, browser) => {
		vi.spyOn(Math, 'random').mockReturnValue(random);
		expect(getRandomUserAgent()).toBe(`Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) ${browser}`);
	});
});
