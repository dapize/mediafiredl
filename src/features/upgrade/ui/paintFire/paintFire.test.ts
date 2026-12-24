import { stripVTControlCharacters } from 'node:util';

import chalk from 'chalk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { paintFire } from './paintFire.ts';

describe('paintFire Utility Function', () => {
	const { level } = chalk;

	beforeAll(() => {
		chalk.level = 3;
	});

	afterAll(() => {
		chalk.level = level;
	});

	it('Should keep the text', () => {
		expect(stripVTControlCharacters(paintFire('█▀▀ █'))).toBe('█▀▀ █');
		expect(paintFire('')).toBe('');
	});

	it('Should paint from the first color to the last one', () => {
		const painted = paintFire('■■■');

		expect(painted.startsWith(chalk.rgb(255, 122, 26)('■'))).toBe(true);
		expect(painted.endsWith(chalk.rgb(255, 190, 70)('■'))).toBe(true);
	});

	it('Should only paint the beginning of the gradient When the length is longer than the text', () => {
		expect(paintFire('■', 20)).toBe(chalk.rgb(255, 122, 26)('■'));
		expect(paintFire('■■', 20)).not.toContain(chalk.rgb(255, 190, 70)('■'));
	});
});
