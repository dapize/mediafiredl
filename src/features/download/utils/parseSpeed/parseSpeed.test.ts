import { describe, expect, it } from 'vitest';

import { parseSpeed } from './parseSpeed';

describe('parseSpeed Utility Function', () => {
	it.each([
		['500K', 500 * 1024],
		['2M', 2 * 1024 ** 2],
		['1G', 1024 ** 3],
		['500k', 500 * 1024],
		['2m', 2 * 1024 ** 2],
		['1.5M', 1.5 * 1024 ** 2],
		['2MB', 2 * 1024 ** 2],
		['2mb', 2 * 1024 ** 2],
		['200', 200 * 1024],
		['0', 0],
	])('Should return the bytes per second When the speed is %s', (speed, expected) => {
		expect(parseSpeed(speed)).toBe(expected);
	});

	it.each(['2M/s', '-5MB', '200B', '1,5M', '.5M', '2T', '500 K', 'fast', ''])('Should return null When the speed is "%s"', (speed) => {
		expect(parseSpeed(speed)).toBeNull();
	});
});
