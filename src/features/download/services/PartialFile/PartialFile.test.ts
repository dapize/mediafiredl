import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { finished } from 'node:stream/promises';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@i18n/i18n.ts';

import { headerSize, type IPartialMetadata } from '../../helpers/partialFormat';
import { PartialFile } from './PartialFile.ts';

describe('PartialFile', () => {
	const content = Buffer.alloc(10_000, 'mediafire');
	const metadata: IPartialMetadata = {
		link: 'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
		directLink: 'https://download1.mediafire.com/token/yk4df25tarcjvd7/pack.png',
		quickKey: 'yk4df25tarcjvd7',
		fileName: 'pack.png',
		size: content.length,
		hash: null,
		startedAt: '2026-12-25T00:00:00.000Z',
	};
	let folder: string;
	let filePath: string;

	beforeEach(() => {
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
		filePath = path.join(folder, 'subfolder', 'pack.png');
	});

	afterEach(() => {
		fs.rmSync(folder, { recursive: true, force: true });
	});

	const write = async (partialFile: PartialFile, from: number, to: number) => {
		const stream = partialFile.createWriteStream(from);
		stream.end(content.subarray(Math.max(headerSize, from), to));
		await finished(stream);
	};

	it('Should recover the download When the partial file is moved to another place', async () => {
		const partialFile = PartialFile.create(filePath, metadata);
		expect(partialFile.downloaded).toBe(0);
		await write(partialFile, 0, 6000);

		const movedPath = path.join(folder, 'moved.png.mfdl');
		fs.renameSync(partialFile.path, movedPath);
		const moved = PartialFile.open(movedPath) as PartialFile;
		expect(moved.metadata).toEqual(metadata);
		expect(moved.downloaded).toBe(6000);

		moved.update({ directLink: 'https://download2.mediafire.com/new' });
		expect(moved.downloaded).toBe(6000);
		await write(moved, 6000, content.length);
		expect(PartialFile.open(movedPath)?.metadata.directLink).toBe('https://download2.mediafire.com/new');

		const saved = await moved.createReadStream().toArray();
		expect(Buffer.concat(saved).equals(content.subarray(headerSize))).toBe(true);

		moved.finish(content.subarray(0, headerSize), content.length, moved.filePath);
		expect(fs.readFileSync(path.join(folder, 'moved.png')).equals(content)).toBe(true);
		expect(fs.existsSync(movedPath)).toBe(false);
	});

	it('Should not finish the file When it was not completely saved to disk', async () => {
		const partialFile = PartialFile.create(filePath, metadata);
		await write(partialFile, 0, 6000);
		expect(() => partialFile.finish(content.subarray(0, headerSize), content.length, filePath)).toThrow(
			i18n.__('errors.sizeMismatch', { fileName: 'pack.png' }),
		);
		expect(PartialFile.open(partialFile.path)?.downloaded).toBe(6000);
	});

	it('Should still be a partial file When it cannot take its final name', async () => {
		const partialFile = PartialFile.create(filePath, metadata);
		await write(partialFile, 0, content.length);
		const rename = vi.spyOn(fs, 'renameSync').mockImplementation(() => {
			throw new Error('EBUSY');
		});
		expect(() => partialFile.finish(content.subarray(0, headerSize), content.length, filePath)).toThrow('EBUSY');
		rename.mockRestore();
		expect(PartialFile.open(partialFile.path)?.downloaded).toBe(content.length);
	});

	it('Should not open a file When it does not exist or is not a partial file', () => {
		expect(PartialFile.open(`${filePath}.mfdl`)).toBeNull();
		const otherFile = path.join(folder, 'other.mfdl');
		fs.writeFileSync(otherFile, content);
		expect(PartialFile.open(otherFile)).toBeNull();
	});

	it('Should only be deleted as empty When it has no bytes of the real file', async () => {
		const partialFile = PartialFile.create(filePath, metadata);
		await write(partialFile, 0, 6000);
		partialFile.deleteIfEmpty();
		expect(fs.existsSync(partialFile.path)).toBe(true);

		PartialFile.create(filePath, metadata).deleteIfEmpty();
		expect(fs.existsSync(partialFile.path)).toBe(false);
	});

	it('Should warn the user When it cannot be deleted', () => {
		const partialFile = PartialFile.create(filePath, metadata);
		partialFile.delete();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		partialFile.delete();
		expect(warn).toHaveBeenCalledWith(`${i18n.__('warnings.deletePartial')}: ${partialFile.path}`);
		warn.mockRestore();
	});
});
