import { describe, expect, it } from 'vitest';

import packageJson from '../../../../../package.json' with { type: 'json' };
import type { ByteRange } from '../../utils/byteRanges';
import { getNewerVersion, headerSize, parseHeader, serializeHeader } from './partialFormat';
import type { IPartialMetadata } from './partialFormat.types';

const metadata: IPartialMetadata = {
	link: 'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
	directLink: 'https://download1.mediafire.com/token/yk4df25tarcjvd7/pack.png',
	quickKey: 'yk4df25tarcjvd7',
	fileName: 'please read me 👉👈🥺.txt',
	size: 2_132_879_758,
	hash: { algorithm: 'sha256', value: 'a'.repeat(64) },
	startedAt: '2026-12-25T00:00:00.000Z',
};

const received: ByteRange[] = [
	[headerSize, 50_000],
	[90_000, 100_000],
];
const fileSize = 100_000;

const createHeader = (text: string): Buffer => {
	const header = Buffer.alloc(headerSize);
	header.write(text);
	return header;
};

describe('partialFormat Utility Functions', () => {
	it('Should recover the metadata and the progress When the header was serialized', () => {
		const header = serializeHeader(metadata, received);
		expect(header.length).toBe(headerSize);
		expect(parseHeader(header, fileSize)).toEqual({ metadata, received, previousVersion: null });
	});

	it('Should start with the format and the version, which any version can read', () => {
		expect(serializeHeader(metadata, []).toString().startsWith(`MFDL 2\n${packageJson.version}\n{`)).toBe(true);
	});

	it('Should only count as received what the file has When it was not completely copied', () => {
		const header = serializeHeader(metadata, received);
		expect(parseHeader(header, 95_000)?.received).toEqual([
			[headerSize, 50_000],
			[90_000, 95_000],
		]);
		expect(parseHeader(header, 20_000)?.received).toEqual([[headerSize, 20_000]]);
		expect(parseHeader(header, headerSize)?.received).toEqual([]);
	});

	describe('Format 1', () => {
		const header = createHeader(`MFDL 1\n${JSON.stringify(metadata)}\n`);

		it.each<[string, number, ByteRange[]]>([
			['has data', 60_000, [[headerSize, 60_000]]],
			['only has the header', headerSize, []],
		])('Should count as received everything up to its size When it %s', (_case, size, expected) => {
			expect(parseHeader(header, size)).toEqual({ metadata, received: expected, previousVersion: '0.8.0' });
		});
	});

	describe('Newer formats', () => {
		it.each([
			['is similar', `MFDL 3\n1.0.0\n${JSON.stringify(metadata)}\n`],
			['has another content', 'MFDL 12\n1.0.0\n\x01\x02\x03'],
		])('Should only recover the version When the format %s', (_case, text) => {
			const header = createHeader(text);
			expect(parseHeader(header, fileSize)).toBeNull();
			expect(getNewerVersion(header)).toBe('1.0.0');
		});

		it.each([
			['has the current format', serializeHeader(metadata, received)],
			['has the format 1', createHeader(`MFDL 1\n${JSON.stringify(metadata)}\n`)],
			['is not a partial file', createHeader('Rar!')],
		])('Should not recover a version When the file %s', (_case, header) => {
			expect(getNewerVersion(header)).toBeNull();
		});
	});

	it('Should fit in the header When the file name has the maximum length and is encoded in the links', () => {
		const fileName = '👉'.repeat(61);
		const encodedName = encodeURIComponent(fileName);
		const parts = Array.from({ length: 32 }, (_, index): ByteRange => [headerSize + index * 2_000_000_000, (index + 1) * 2_000_000_000]);
		const longMetadata = {
			...metadata,
			fileName,
			link: `https://www.mediafire.com/file/yk4df25tarcjvd7/${encodeURIComponent(encodedName)}/file`,
			directLink: `https://download1.mediafire.com/${'t'.repeat(175)}/yk4df25tarcjvd7/${encodedName}`,
		};
		expect(parseHeader(serializeHeader(longMetadata, parts), Number.MAX_SAFE_INTEGER)).toMatchObject({
			metadata: longMetadata,
			received: parts,
		});
	});

	it('Should leave out the direct link When it does not fit because of the name', () => {
		const fileName = '文'.repeat(255);
		const encodedName = encodeURIComponent(fileName);
		const longMetadata = {
			...metadata,
			fileName,
			link: `https://www.mediafire.com/file/yk4df25tarcjvd7/${encodedName}/file`,
			directLink: `https://download1.mediafire.com/${'t'.repeat(175)}/yk4df25tarcjvd7/${encodedName}`,
		};
		expect(parseHeader(serializeHeader(longMetadata, received), fileSize)).toMatchObject({
			metadata: { ...longMetadata, directLink: '' },
			received,
		});
	});

	it.each([
		['is empty', Buffer.alloc(0)],
		['is cut', Buffer.concat([serializeHeader(metadata, received).subarray(0, 100), Buffer.alloc(headerSize - 100)])],
		['belongs to another file', Buffer.from('Rar!\x1a\x07\x01\x00')],
	])('Should return null When the header %s', (_case, header) => {
		expect(parseHeader(header, fileSize)).toBeNull();
	});
});
