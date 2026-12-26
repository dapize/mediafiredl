import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { finished } from 'node:stream/promises';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import { headerSize, type IPartialMetadata } from '../../helpers/partialFormat';
import { PartialFile } from './PartialFile';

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
	const start = content.subarray(0, headerSize);
	let folder: string;
	let filePath: string;

	beforeEach(() => {
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
		filePath = path.join(folder, 'subfolder', 'pack.png');
	});

	afterEach(() => {
		vi.restoreAllMocks();
		fs.rmSync(folder, { recursive: true, force: true });
	});

	const write = async (partialFile: PartialFile, from: number, to: number) => {
		const stream = partialFile.createWriteStream(from);
		stream.end(content.subarray(Math.max(headerSize, from), to));
		await finished(stream);
	};

	const createWith = async (...parts: [from: number, to: number][]): Promise<PartialFile> => {
		const partialFile = PartialFile.create(filePath, metadata);
		partialFile.start();
		for (const [from, to] of parts) await write(partialFile, from, to);
		await partialFile.stop();
		return partialFile;
	};

	// Partial file of the version 0.8.0, whose size is its progress
	const createPrevious = (downloaded: number): PartialFile => {
		const header = Buffer.alloc(headerSize);
		header.write(`MFDL 1\n${JSON.stringify(metadata)}\n`);
		fs.mkdirSync(path.dirname(filePath), { recursive: true });
		fs.writeFileSync(`${filePath}.mfdl`, Buffer.concat([header, content.subarray(headerSize, downloaded)]));
		return PartialFile.open(`${filePath}.mfdl`) as PartialFile;
	};

	it('Should recover the download When the partial file is moved to another place', async () => {
		const partialFile = PartialFile.create(filePath, metadata);
		expect(partialFile.downloaded).toBe(0);
		partialFile.start();
		await write(partialFile, 0, 6000);
		await partialFile.stop();

		const movedPath = path.join(folder, 'moved.png.mfdl');
		fs.renameSync(partialFile.path, movedPath);
		const moved = PartialFile.open(movedPath) as PartialFile;
		expect(moved.metadata).toEqual(metadata);
		expect(moved.downloaded).toBe(6000);

		moved.start();
		moved.update({ directLink: 'https://download2.mediafire.com/new' });
		await write(moved, 6000, content.length);
		await moved.stop();
		expect(PartialFile.open(movedPath)?.metadata.directLink).toBe('https://download2.mediafire.com/new');

		const saved = await moved.createReadStream().toArray();
		expect(Buffer.concat(saved).equals(content.subarray(headerSize))).toBe(true);

		moved.finish(start, content.length, moved.filePath);
		expect(fs.readFileSync(path.join(folder, 'moved.png')).equals(content)).toBe(true);
		expect(fs.existsSync(movedPath)).toBe(false);
	});

	it('Should keep the parts and the gaps between them When they are received out of order', async () => {
		const partialFile = await createWith([9000, 10_000], [0, 5000], [6000, 7000]);
		const recovered = PartialFile.open(partialFile.path);
		expect(recovered?.received).toEqual([
			[headerSize, 5000],
			[6000, 7000],
			[9000, 10_000],
		]);
		expect(recovered?.downloaded).toBe(7000);
	});

	it('Should not finish the file When there is a gap between its parts', async () => {
		const partialFile = await createWith([0, 5000], [6000, content.length]);
		expect(() => partialFile.finish(start, content.length, filePath)).toThrow(i18n.__('errors.sizeMismatch', { fileName: 'pack.png' }));
		expect(PartialFile.open(partialFile.path)?.downloaded).toBe(9000);
	});

	it('Should not finish the file When it was not completely saved to disk', async () => {
		const partialFile = await createWith([0, 6000]);
		expect(() => partialFile.finish(start, content.length, filePath)).toThrow(i18n.__('errors.sizeMismatch', { fileName: 'pack.png' }));
		expect(PartialFile.open(partialFile.path)?.downloaded).toBe(6000);
	});

	it('Should still be a partial file When it cannot take its final name', async () => {
		const partialFile = await createWith([0, content.length]);
		const rename = vi.spyOn(fs, 'renameSync').mockImplementation(() => {
			throw new Error('EBUSY');
		});
		expect(() => partialFile.finish(start, content.length, filePath)).toThrow('EBUSY');
		rename.mockRestore();
		expect(PartialFile.open(partialFile.path)?.downloaded).toBe(content.length);
	});

	describe('Progress saved during the download', () => {
		it('Should save it every second', async () => {
			const partialFile = PartialFile.create(filePath, metadata);
			partialFile.start();
			await write(partialFile, 0, 6000);
			expect(PartialFile.open(partialFile.path)?.downloaded).toBe(0);
			await vi.waitUntil(() => PartialFile.open(partialFile.path)?.downloaded === 6000, { timeout: 2000 });
			await partialFile.stop();
		});

		it('Should save it at once When the program is going to exit', async () => {
			const partialFile = PartialFile.create(filePath, metadata);
			partialFile.saveNow();
			partialFile.start();
			await write(partialFile, 0, 6000);
			partialFile.saveNow();
			expect(PartialFile.open(partialFile.path)?.downloaded).toBe(6000);
			await partialFile.stop();
		});

		it('Should not include what is written while the previous data is being secured on the disk', async () => {
			const partialFile = PartialFile.create(filePath, metadata);
			partialFile.start();
			await write(partialFile, 0, 6000);
			vi.spyOn(fs, 'fsync').mockImplementationOnce((_file, callback) => {
				write(partialFile, 6000, 7000).then(() => callback(null));
			});
			await partialFile.stop();
			expect(partialFile.downloaded).toBe(7000);
			expect(PartialFile.open(partialFile.path)?.downloaded).toBe(6000);
		});

		it('Should not write anything else When it stops', async () => {
			const partialFile = await createWith([0, content.length]);
			partialFile.finish(start, content.length, filePath);
			partialFile.saveNow();
			await partialFile.stop();
			expect(fs.readFileSync(filePath).equals(content)).toBe(true);
		});
	});

	describe('Previous format', () => {
		it('Should not be modified When it is only opened', () => {
			const partialFile = createPrevious(6000);
			expect(partialFile.downloaded).toBe(6000);
			expect(partialFile.convertedFrom).toBeNull();
			expect(fs.readFileSync(partialFile.path, 'utf8').startsWith('MFDL 1\n')).toBe(true);
		});

		it('Should be converted before receiving more data When the download continues', async () => {
			const partialFile = createPrevious(6000);
			partialFile.start();
			expect(partialFile.convertedFrom).toBe('0.8.0');
			expect(fs.readFileSync(partialFile.path, 'utf8').startsWith('MFDL 2\n')).toBe(true);
			expect(PartialFile.open(partialFile.path)?.received).toEqual([[headerSize, 6000]]);

			await write(partialFile, 6000, content.length);
			await partialFile.stop();
			partialFile.finish(start, content.length, filePath);
			expect(fs.readFileSync(filePath).equals(content)).toBe(true);
		});
	});

	it('Should not open a file When it does not exist or is not a partial file', () => {
		expect(PartialFile.open(`${filePath}.mfdl`)).toBeNull();
		const otherFile = path.join(folder, 'other.mfdl');
		fs.writeFileSync(otherFile, content);
		expect(PartialFile.open(otherFile)).toBeNull();
		expect(PartialFile.getNewerVersion(otherFile)).toBeNull();
	});

	it('Should only recover its version When it has a newer format', () => {
		const newerPath = path.join(folder, 'newer.mfdl');
		fs.writeFileSync(newerPath, 'MFDL 3\n1.0.0\n{}\n');
		expect(PartialFile.open(newerPath)).toBeNull();
		expect(PartialFile.getNewerVersion(newerPath)).toBe('1.0.0');
	});

	it('Should only be deleted as empty When it has no bytes of the real file', async () => {
		const partialFile = await createWith([0, 6000]);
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
	});
});
