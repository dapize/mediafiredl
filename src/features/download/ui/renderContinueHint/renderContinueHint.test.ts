import { stripVTControlCharacters } from 'node:util';

import { describe, expect, it } from 'vitest';

import { i18n } from '@i18n/i18n.ts';

import { quotePath } from '../../utils/quotePath';
import { renderContinueHint } from './renderContinueHint.ts';

describe('renderContinueHint', () => {
	it('Should show one command with all the files When there are several', () => {
		const paths = ['/downloads/one.rar.mfdl', '/downloads/my file.rar.mfdl'];
		const expected = `${i18n.__('hints.continue')}\n  mediafiredl ${quotePath(paths[0])} ${quotePath(paths[1])}`;
		expect(stripVTControlCharacters(renderContinueHint(paths))).toBe(expected);
	});
});
