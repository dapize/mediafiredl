import { afterEach, describe, expect, it, vi } from 'vitest';

import { getRandomInt } from './getRandomInt.ts';

describe('getRandomInt Utility Function', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('Should include both limits of the range', () => {
		const random = vi.spyOn(Math, 'random');

		random.mockReturnValue(0);
		expect(getRandomInt(95, 115)).toBe(95);

		random.mockReturnValue(0.999999);
		expect(getRandomInt(95, 115)).toBe(115);
	});
});
