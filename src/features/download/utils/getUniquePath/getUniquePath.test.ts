import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { getUniquePath } from './getUniquePath.ts';

describe('getUniquePath Utility Function', () => {
	const file = (name: string) => path.resolve('downloads', name);

	it('Should return the same path When it is not used', () => {
		expect(getUniquePath(file('pack.png'), new Set([file('other.png')]))).toBe(file('pack.png'));
	});

	it('Should add the first free number When the path is used', () => {
		expect(getUniquePath(file('pack.png'), new Set([file('pack.png')]))).toBe(file('pack (1).png'));
		expect(getUniquePath(file('pack.png'), new Set([file('pack.png'), file('pack (1).png')]))).toBe(file('pack (2).png'));
	});

	it('Should add the number at the end When the file has no extension', () => {
		expect(getUniquePath(file('LICENSE'), new Set([file('LICENSE')]))).toBe(file('LICENSE (1)'));
	});
});
