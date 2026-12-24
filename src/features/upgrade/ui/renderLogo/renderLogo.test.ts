import { stripVTControlCharacters } from 'node:util';

import { describe, expect, it } from 'vitest';

import { renderLogo } from './renderLogo.ts';

describe('renderLogo Helper', () => {
	it('Should render three lines that fit in a narrow terminal', () => {
		const lines = stripVTControlCharacters(renderLogo()).split('\n');

		expect(lines).toHaveLength(3);
		for (const line of lines) expect(line.length).toBeLessThan(60);
	});
});
