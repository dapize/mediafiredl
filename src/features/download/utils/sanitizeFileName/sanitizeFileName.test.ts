import { describe, expect, it } from 'vitest';

import { sanitizeFileName } from './sanitizeFileName.ts';

describe('sanitizeFileName Utility Function', () => {
	it.each([
		['is valid', 'please read me 👉👈🥺.txt', 'please read me 👉👈🥺.txt'],
		['has invalid characters', 'a/b\\c:d*e?f"g<h>i|j\x00.zip', 'abcdefghij.zip'],
		['is a path', '..', ''],
		['is reserved by Windows', 'con.txt', ''],
		['has the maximum length', `${'a'.repeat(241)}.rar`, `${'a'.repeat(241)}.rar`],
		['is too long', `${'a'.repeat(251)}.rar`, `${'a'.repeat(241)}.rar`],
		['is too long without extension', 'a'.repeat(255), 'a'.repeat(245)],
		['is cut in the middle of a character', `${'👉'.repeat(62)}.rar`, `${'👉'.repeat(60)}.rar`],
	])('Should return a safe name When it %s', (_case, input, expected) => {
		expect(sanitizeFileName(input)).toBe(expected);
	});
});
