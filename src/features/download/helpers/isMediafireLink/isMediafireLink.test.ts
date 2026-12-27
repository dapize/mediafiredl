import { describe, expect, it } from 'vitest';

import { isMediafireLink } from './isMediafireLink';

describe('isMediafireLink Utility Function', () => {
	it.each([
		'http://www.mediafire.com/?fp2vb9mlfu6xmd3',
		'https://mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
		'https://download2280.mediafire.com/token/yk4df25tarcjvd7/pack.png',
		'http://www.mediafire.com?fp2vb9mlfu6xmd3',
	])('Should accept the link When it is %s', (link) => {
		expect(isMediafireLink(link)).toBe(true);
	});

	it.each([
		'https://example.com/www.mediafire.com/',
		'https://example.com?www.mediafire.com?fp2vb9mlfu6xmd3',
		'https://mediafire.com.example.com/file',
		'https://notmediafire.com/file',
		'https://www.mediafire.com@example.com/',
		'https://example.com\\.mediafire.com/',
		'file:///C:/www.mediafire.com/',
	])('Should reject the link When it is %s', (link) => {
		expect(isMediafireLink(link)).toBe(false);
	});
});
