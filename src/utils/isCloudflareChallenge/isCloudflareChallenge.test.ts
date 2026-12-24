import { describe, expect, it } from 'vitest';

import { isCloudflareChallenge } from './isCloudflareChallenge.ts';

describe('isCloudflareChallenge Utility Function', () => {
	it.each([
		['the verification page', 403, { 'cf-mitigated': 'challenge' }, true],
		['another 403', 403, {}, false],
		['the file page', 200, {}, false],
	])('Should recognize %s', (_case, status, headers, expected) => {
		expect(isCloudflareChallenge(new Response(null, { status, headers }))).toBe(expected);
	});
});
