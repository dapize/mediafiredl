import { stripVTControlCharacters } from 'node:util';

import { describe, expect, it } from 'vitest';

import { i18n } from '@i18n/i18n.ts';

import { renderUpgradeProgress } from './renderUpgradeProgress.ts';

describe('renderUpgradeProgress Helper', () => {
	const MiB = 1024 * 1024;

	it('Should show the bar, the percentage, the size and the speed', () => {
		const progress = stripVTControlCharacters(renderUpgradeProgress(15 * MiB, 30 * MiB, 2000));

		expect(progress).toBe(`${i18n.__('upgrade.downloading')} ■■■■■■■■■■･･････････  50%  15.0 / 30.0 MiB  7.5 MiB/s`);
	});

	it.each([
		[0, '････････････････････'],
		[15, '■■■■■■■■■■･･････････'],
		[30, '■■■■■■■■■■■■■■■■■■■■'],
	])('Should fill the bar When %s of 30 MiB are downloaded', (downloaded, bar) => {
		const progress = stripVTControlCharacters(renderUpgradeProgress(downloaded * MiB, 30 * MiB, 2000));

		expect(progress).toContain(` ${bar} `);
	});

	it('Should leave space for the symbol and the timer of the spinner in a terminal of 80 columns', () => {
		const progress = stripVTControlCharacters(renderUpgradeProgress(105 * MiB, 105 * MiB, 4000));

		expect(progress.length).toBeLessThanOrEqual(80 - '◒  '.length - ' [59s]'.length);
	});
});
