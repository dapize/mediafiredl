import { describe, expect, it } from 'vitest';

import { getQuickKey } from './getQuickKey.ts';

describe('getQuickKey Utility Function', () => {
	it.each([
		'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
		'https://www.mediafire.com/file/yk4df25tarcjvd7',
		'https://www.mediafire.com/file_premium/yk4df25tarcjvd7/pack.png/file',
		'https://www.mediafire.com/view/yk4df25tarcjvd7/pack.png/file',
		'https://www.mediafire.com/download/yk4df25tarcjvd7/pack.png',
		'https://www.mediafire.com/download.php?yk4df25tarcjvd7',
		'http://www.mediafire.com/?yk4df25tarcjvd7',
		'mediafire.com/?yk4df25tarcjvd7',
	])('Should get the key When the link is "%s"', (link) => {
		expect(getQuickKey(link)).toBe('yk4df25tarcjvd7');
	});

	it.each([
		'https://www.mediafire.com/folder/g7ngswqmdobu6/Pack+10',
		'https://www.mediafire.com/?sharekey=yk4df25tarcjvd7',
		'https://www.mediafire.com/',
		'https://example.com/file/yk4df25tarcjvd7',
	])('Should return null When the link is "%s"', (link) => {
		expect(getQuickKey(link)).toBeNull();
	});
});
