import { describe, expect, it } from 'vitest';

import { splitLinkSpeed } from './splitLinkSpeed';

describe('splitLinkSpeed Utility Function', () => {
	it.each([
		'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
		'https://www.mediafire.com/folder/abc123/My+Pack',
		'https://www.mediafire.com/download/yk4df25tarcjvd7/pack.rar.mfdl',
		'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.rar.mfdl/file',
		'pack.rar.mfdl',
		'C:\\My folder\\part 2.rar.MFDL',
	])('Should separate the speed When it is after %s', (link) => {
		expect(splitLinkSpeed(link)).toEqual({ link, speed: '' });
		expect(splitLinkSpeed(`${link} 200K`)).toEqual({ link, speed: '200K' });
		expect(splitLinkSpeed(` ${link} \t 1.5M `)).toEqual({ link, speed: '1.5M' });
	});

	it('Should return everything after the link When it is not a speed', () => {
		const link = 'https://www.mediafire.com/file/yk4df25tarcjvd7/my';
		expect(splitLinkSpeed(`${link} new pack.rar`)).toEqual({ link, speed: 'new pack.rar' });
	});
});
