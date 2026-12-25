import { describe, expect, it } from 'vitest';

import { isFolderLink } from './isFolderLink';

describe('isFolderLink Helper Function', () => {
	it.each([
		['https://www.mediafire.com/folder/n1s8fmweopwc1/My_pack', true],
		['https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file', false],
		['/home/user/folder/pack.rar.mfdl', false],
	])('Should check if it is a folder When the link is %s', (link, expected) => {
		expect(isFolderLink(link)).toBe(expected);
	});
});
