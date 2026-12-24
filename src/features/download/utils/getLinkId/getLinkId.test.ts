import { describe, expect, it } from 'vitest';

import { getLinkId } from './getLinkId.ts';

describe('getLinkId Utility Function', () => {
	it('Should be the same When the links have different formats but the same file', () => {
		expect(getLinkId('http://www.mediafire.com/?fp2vb9mlfu6xmd3')).toBe(
			getLinkId('https://www.mediafire.com/file/fp2vb9mlfu6xmd3/1807H3UM8R3114S4E5.rar/file'),
		);
	});

	it('Should be the link itself When it has no quick key', () => {
		const link = 'https://www.mediafire.com/folder/g7ngswqmdobu6/Pack+10';
		expect(getLinkId(link)).toBe(link);
	});
});
