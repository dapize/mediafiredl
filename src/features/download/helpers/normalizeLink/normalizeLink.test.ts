import { describe, expect, it } from 'vitest';

import { normalizeLink } from './normalizeLink';

describe('normalizeLink Utility Function', () => {
	it.each([
		['mediafire.com/file/yk4df25tarcjvd7/pack.png/file', 'https://mediafire.com/file/yk4df25tarcjvd7/pack.png/file'],
		['www.mediafire.com/folder/g7ngswqmdobu6/Pack+10', 'https://www.mediafire.com/folder/g7ngswqmdobu6/Pack+10'],
		['www.mediafire.com?fp2vb9mlfu6xmd3', 'https://www.mediafire.com?fp2vb9mlfu6xmd3'],
		['WWW.MediaFire.com/?fp2vb9mlfu6xmd3', 'https://WWW.MediaFire.com/?fp2vb9mlfu6xmd3'],
	])('Should add the protocol When the link is %s', (link, expected) => {
		expect(normalizeLink(link)).toBe(expected);
	});

	it.each([
		['mfi.re/?fp2vb9mlfu6xmd3', 'https://www.mediafire.com/?fp2vb9mlfu6xmd3'],
		['http://mfi.re/?fp2vb9mlfu6xmd3', 'https://www.mediafire.com/?fp2vb9mlfu6xmd3'],
		['https://www.mfi.re/?fp2vb9mlfu6xmd3', 'https://www.mediafire.com/?fp2vb9mlfu6xmd3'],
		['https://mfi.re/folder/g7ngswqmdobu6/Pack+10', 'https://www.mediafire.com/folder/g7ngswqmdobu6/Pack+10'],
	])('Should replace the short domain When the link is %s', (link, expected) => {
		expect(normalizeLink(link)).toBe(expected);
	});

	it.each([
		'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
		'http://www.mediafire.com/?fp2vb9mlfu6xmd3',
		'google.com',
		'https://google.com',
		'notmediafire.com/file/yk4df25tarcjvd7',
		'mediafire.com.example.com/file/yk4df25tarcjvd7',
		'mfi.red/?fp2vb9mlfu6xmd3',
		'https://example.com/mfi.re/?fp2vb9mlfu6xmd3',
	])('Should not change the link When it is %s', (link) => {
		expect(normalizeLink(link)).toBe(link);
	});
});
