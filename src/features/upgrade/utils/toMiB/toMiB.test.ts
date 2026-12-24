import { describe, expect, it } from 'vitest';

import { toMiB } from './toMiB.ts';

describe('toMiB Utility Function', () => {
	it.each([
		[0, '0.0'],
		[1024 * 1024, '1.0'],
		[94_116_352, '89.8'],
	])('Should convert %s bytes to %s', (bytes, expected) => {
		expect(toMiB(bytes)).toBe(expected);
	});
});
