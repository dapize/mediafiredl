import { describe, expect, it } from 'vitest';

import { isPartialPath } from './isPartialPath.ts';

describe('isPartialPath Utility Function', () => {
	it.each(['pack.rar.mfdl', 'C:\\My folder\\pack.rar.MFDL', '/home/user/folder/pack.rar.mfdl'])(
		'Should be a partial file When it is %s',
		(value) => {
			expect(isPartialPath(value)).toBe(true);
		},
	);

	it.each([
		'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
		'https://www.mediafire.com/download/yk4df25tarcjvd7/pack.rar.mfdl',
		'pack.rar',
	])('Should not be a partial file When it is %s', (value) => {
		expect(isPartialPath(value)).toBe(false);
	});
});
