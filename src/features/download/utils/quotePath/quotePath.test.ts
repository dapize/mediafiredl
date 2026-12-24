import { describe, expect, it } from 'vitest';

import { quotePath } from './quotePath.ts';

describe('quotePath Utility Function', () => {
	it.each([
		['linux', "/home/user/it's $(id).rar", "'/home/user/it'\\''s $(id).rar'"],
		['win32', "C:\\My folder\\it's.rar", '"C:\\My folder\\it\'s.rar"'],
		['win32', "C:\\it's $(calc).rar", "'C:\\it''s $(calc).rar'"],
		['win32', 'C:\\a”; calc; ’.rar', "'C:\\a”; calc; ’’.rar'"],
	])('Should not run anything When the platform is %s and the path is %s', (platform, filePath, expected) => {
		expect(quotePath(filePath, platform)).toBe(expected);
	});
});
