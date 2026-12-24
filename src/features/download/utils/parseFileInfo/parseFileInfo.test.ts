import { describe, expect, it } from 'vitest';

import { parseFileInfo } from './parseFileInfo.ts';

describe('parseFileInfo Utility Function', () => {
	const md5 = '7215ee9c7d9dc229d2921a40e899ec5f';

	it('Should have a safe name, the size and the hash When the API sends everything', () => {
		expect(parseFileInfo({ filename: '../cafÃ©.zip', size: '29787', hash: md5.toUpperCase() })).toEqual({
			fileName: '..café.zip',
			size: 29787,
			hash: { algorithm: 'md5', value: md5 },
		});
	});

	it('Should have no hash When the API does not send it', () => {
		expect(parseFileInfo({ filename: 'empty.txt', size: '0' })).toEqual({ fileName: 'empty.txt', size: 0, hash: null });
	});

	it.each([
		['is empty', {}],
		['has no name', { size: '1', hash: md5 }],
		['has no size', { filename: 'pack.zip', size: '', hash: md5 }],
	])('Should return null When the answer %s', (_case, file) => {
		expect(parseFileInfo(file)).toBeNull();
	});
});
