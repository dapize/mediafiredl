import { describe, expect, it } from 'vitest';

import { quoteArgument } from './quoteArgument';

describe('quoteArgument Utility Function', () => {
	it.each([
		['linux', "/home/user/it's $(id).rar", "'/home/user/it'\\''s $(id).rar'"],
		['win32', "C:\\My folder\\it's.rar", '"C:\\My folder\\it\'s.rar"'],
		['win32', "C:\\it's $(calc).rar", "'C:\\it''s $(calc).rar'"],
		['win32', 'C:\\a”; calc; ’.rar', "'C:\\a”; calc; ’’.rar'"],
	])('Should not run anything When the platform is %s and the argument is %s', (platform, argument, expected) => {
		expect(quoteArgument(argument, platform)).toBe(expected);
	});

	describe.each(['linux', 'win32'])('Platform %s', (platform) => {
		it.each([
			'--details',
			'-m',
			'10mb',
			'1.5M',
			'./my-downloads',
			'--output=./vídeos',
			'https://www.mediafire.com/file/abc/a%20b+c.rar/file',
		])('Should not add quotes When the argument is %s', (argument) => {
			expect(quoteArgument(argument, platform)).toBe(argument);
		});

		it.each(['https://www.mediafire.com/file/abc/file 500K', 'https://www.mediafire.com/?abc&dl=1', '~/file.rar', '.\\file.rar', ''])(
			'Should add quotes When the argument is "%s"',
			(argument) => {
				const quote = platform === 'win32' ? '"' : "'";
				expect(quoteArgument(argument, platform)).toBe(`${quote}${argument}${quote}`);
			},
		);
	});

	it.each([
		['.\\my-downloads\\', '".\\my-downloads\\\\"'],
		['.\\my-downloads\\\\', '".\\my-downloads\\\\"'],
		['C:\\$my folder\\', "'C:\\$my folder\\\\'"],
	])('Should keep the closing quote When the argument is %s', (argument, expected) => {
		expect(quoteArgument(argument, 'win32')).toBe(expected);
	});
});
