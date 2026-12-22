import { describe, expect, it } from 'vitest';

import { getHashAlgorithm } from './getHashAlgorithm.ts';

describe('getHashAlgorithm Utility Function', () => {
	it('Should recognize the algorithm When the hash has a known length', () => {
		expect(getHashAlgorithm('cbad2af572c1bc565fc397f2d3c8fe9b27475ebcc8bf66f8ae4e13d22dcab3cd')).toBe('sha256');
		expect(getHashAlgorithm('D41D8CD98F00B204E9800998ECF8427E')).toBe('md5');
	});

	it.each(['', 'abc123', 'z'.repeat(64), 'a'.repeat(40)])('Should return null When the hash is "%s"', (hash) => {
		expect(getHashAlgorithm(hash)).toBeNull();
	});
});
