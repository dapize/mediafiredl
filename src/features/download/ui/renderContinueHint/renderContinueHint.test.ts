import { stripVTControlCharacters } from 'node:util';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import { getProgramName } from '../../helpers/getProgramName';
import { quoteArgument } from '../../utils/quoteArgument';
import { renderContinueHint } from './renderContinueHint';

vi.mock('../../helpers/getProgramName');

describe('renderContinueHint', () => {
	beforeEach(() => {
		vi.mocked(getProgramName).mockReturnValue('mediafiredl');
	});

	it('Should suggest the partial file with the same options When there is a single file', () => {
		const entry = 'https://www.mediafire.com/file/xedfdiwm2roanbb/video.mp4/file';
		const partialPath = '/my downloads/video.mp4.mfdl';
		const hint = renderContinueHint(['--details', '-s', '10mb', entry, '-o', '/my downloads'], { entry, partialPath });
		const command = `mediafiredl --details -s 10mb ${quoteArgument(partialPath)}`;
		expect(stripVTControlCharacters(hint)).toBe(`${i18n.__('hints.continue')}\n  ${command}`);
	});

	it('Should suggest the same command When there are several files', () => {
		const args = ['--details', '-m', '7', '-o', './my-downloads', 'https://www.mediafire.com/folder/n1s8fmweopwc1/My_pack'];
		const command = `mediafiredl ${args.join(' ')}`;
		expect(stripVTControlCharacters(renderContinueHint(args))).toBe(`${i18n.__('hints.repeat')}\n  ${command}`);
	});

	it.each([
		['.\\mediafiredl', '.\\mediafiredl'],
		['./my tools/mediafiredl', quoteArgument('./my tools/mediafiredl')],
	])('Should quote the program only if it has spaces When it is %s', (program, expected) => {
		vi.mocked(getProgramName).mockReturnValue(program);
		expect(stripVTControlCharacters(renderContinueHint(['-d']))).toBe(`${i18n.__('hints.repeat')}\n  ${expected} -d`);
	});
});
