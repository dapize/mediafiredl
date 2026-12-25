import { describe, expect, it } from 'vitest';

import { headerSize, parseHeader, serializeHeader } from './partialFormat.ts';
import type { IPartialMetadata } from './partialFormat.types.ts';

const metadata: IPartialMetadata = {
	link: 'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
	directLink: 'https://download1.mediafire.com/token/yk4df25tarcjvd7/pack.png',
	quickKey: 'yk4df25tarcjvd7',
	fileName: 'please read me 👉👈🥺.txt',
	size: 2_132_879_758,
	hash: { algorithm: 'sha256', value: 'a'.repeat(64) },
	startedAt: '2026-12-25T00:00:00.000Z',
};

describe('partialFormat Utility Functions', () => {
	it('Should recover the metadata When the header was serialized', () => {
		const header = serializeHeader(metadata);
		expect(header.length).toBe(headerSize);
		expect(parseHeader(header)).toEqual(metadata);
	});

	it('Should fit in the header When the file name has the maximum length and is encoded in the links', () => {
		const fileName = '👉'.repeat(61);
		const encodedName = encodeURIComponent(fileName);
		const longMetadata = {
			...metadata,
			fileName,
			link: `https://www.mediafire.com/file/yk4df25tarcjvd7/${encodeURIComponent(encodedName)}/file`,
			directLink: `https://download1.mediafire.com/${'t'.repeat(175)}/yk4df25tarcjvd7/${encodedName}`,
		};
		expect(parseHeader(serializeHeader(longMetadata))).toEqual(longMetadata);
	});

	it.each([
		['is empty', Buffer.alloc(0)],
		['is cut', Buffer.concat([serializeHeader(metadata).subarray(0, 100), Buffer.alloc(headerSize - 100)])],
		['belongs to another file', Buffer.from('Rar!\x1a\x07\x01\x00')],
	])('Should return null When the header %s', (_case, header) => {
		expect(parseHeader(header)).toBeNull();
	});
});
