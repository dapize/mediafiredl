import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { finished } from 'node:stream/promises';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PartialFile } from '../PartialFile';
import { FileHasher } from './FileHasher';

describe('FileHasher', () => {
	// Bigger than the memory used to read it
	const content = randomBytes(2_500_000);
	const expectedHash = createHash('sha256').update(content).digest('hex');
	let folder: string;
	let partialFile: PartialFile;

	beforeEach(() => {
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
		partialFile = PartialFile.create(path.join(folder, 'pack.bin'), {
			link: '',
			directLink: '',
			quickKey: null,
			fileName: 'pack.bin',
			size: content.length,
			hash: null,
			startedAt: '',
		});
		partialFile.startSaving();
	});

	afterEach(async () => {
		await partialFile.stopSaving();
		fs.rmSync(folder, { recursive: true, force: true });
	});

	const write = async (from: number, to: number) => {
		const data = content.subarray(from, to);
		const stream = partialFile.createWriteStream(from);
		stream.end(data.subarray(partialFile.keepStart(data, from)));
		await finished(stream);
	};

	it('Should calculate the hash When the parts are written out of order', async () => {
		const hasher = new FileHasher('sha256', partialFile);
		await write(2_000_000, content.length);
		await write(0, 1_500_000);
		await write(1_500_000, 2_000_000);
		expect(await hasher.digest()).toBe(expectedHash);
	});

	it('Should read what is complete from the beginning When the download is still in progress', async () => {
		const read = vi.spyOn(partialFile, 'read');
		const hasher = new FileHasher('sha256', partialFile);
		await write(0, 1_000_000);
		await vi.waitUntil(() => read.mock.calls.length > 1);
		await write(1_000_000, content.length);
		expect(await hasher.digest()).toBe(expectedHash);
	});

	it('Should calculate the hash of an empty file', async () => {
		expect(await new FileHasher('md5', partialFile).digest()).toBe(createHash('md5').digest('hex'));
	});

	it('Should not read anything else When it is stopped', async () => {
		const hasher = new FileHasher('sha256', partialFile);
		await hasher.stop();
		const read = vi.spyOn(partialFile, 'read');
		await write(0, content.length);
		expect(read).not.toHaveBeenCalled();
	});

	it('Should fail at the end When the disk cannot be read', async () => {
		vi.spyOn(partialFile, 'read').mockRejectedValue(new Error('EIO'));
		const hasher = new FileHasher('sha256', partialFile);
		await write(0, content.length);
		await expect(hasher.digest()).rejects.toThrow('EIO');
	});
});
