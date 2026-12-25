import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { IFileHash, IFileInfo } from '../../helpers/parseFileInfo';
import { PartialFile } from '../PartialFile';
import { LocalFiles } from './LocalFiles.ts';

describe('LocalFiles', () => {
	const link = 'http://www.mediafire.com/?yk4df25tarcjvd7';
	const otherLink = 'https://www.mediafire.com/file/v91fqemfiau67jr/pack.png/file';
	let folder: string;

	beforeEach(() => {
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
	});

	afterEach(() => {
		fs.rmSync(folder, { recursive: true, force: true });
	});

	const createPartial = (fileName: string, partialLink: string) =>
		PartialFile.create(path.join(folder, fileName), {
			link: partialLink,
			directLink: '',
			quickKey: null,
			fileName: 'pack.png',
			size: 1,
			hash: null,
			startedAt: '',
		});

	const content = 'mediafire';
	const hash: IFileHash = { algorithm: 'sha256', value: createHash('sha256').update(content).digest('hex') };

	const find = async (localFiles: LocalFiles, fileLink: string, info: Partial<IFileInfo> = {}) => {
		const file = { fileName: 'pack.png', size: content.length, hash, ...info };
		const { filePath, partialFile, isComplete } = await localFiles.find(fileLink, folder, file);
		return [path.basename(filePath), isComplete ? 'complete' : partialFile ? 'partial' : 'new'];
	};

	const save = (fileName: string, text = content) => fs.writeFileSync(path.join(folder, fileName), text);

	it('Should find the partial file When the link has another format', async () => {
		createPartial('pack.png', 'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file');
		expect(await find(new LocalFiles(), link)).toEqual(['pack.png', 'partial']);
	});

	it('Should find the partial file of each link When they have the same name', async () => {
		createPartial('pack.png', otherLink);
		createPartial('pack (1).png', link);
		const localFiles = new LocalFiles();
		expect(await find(localFiles, link)).toEqual(['pack (1).png', 'partial']);
		expect(await find(localFiles, otherLink)).toEqual(['pack.png', 'partial']);
	});

	it('Should use another name When the partial file belongs to another link', async () => {
		createPartial('pack.png', otherLink);
		expect(await find(new LocalFiles(), link)).toEqual(['pack (1).png', 'new']);
	});

	it('Should use another name When the path is already used by another download', async () => {
		const localFiles = new LocalFiles();
		expect(await find(localFiles, link)).toEqual(['pack.png', 'new']);
		expect(await find(localFiles, otherLink)).toEqual(['pack (1).png', 'new']);
	});

	it('Should use the same name When the partial file has no header', async () => {
		fs.writeFileSync(path.join(folder, 'pack.png.mfdl'), '');
		expect(await find(new LocalFiles(), link)).toEqual(['pack.png', 'new']);
	});

	it('Should find the complete file When it has the same size and hash', async () => {
		save('pack.png');
		expect(await find(new LocalFiles(), link)).toEqual(['pack.png', 'complete']);
	});

	it('Should only compare the size When there is no hash', async () => {
		save('pack.png', 'other one');
		expect(await find(new LocalFiles(), link)).toEqual(['pack (1).png', 'new']);
		expect(await find(new LocalFiles(), link, { hash: null })).toEqual(['pack.png', 'complete']);
	});

	it('Should not replace a file When it has another content', async () => {
		save('pack.png', 'my own file');
		save('pack (1).png', 'another one');
		expect(await find(new LocalFiles(), link)).toEqual(['pack (2).png', 'new']);
	});

	it('Should find the file of each link When the order changes', async () => {
		const other = { size: 5, hash: null };
		save('pack.png');
		save('pack (1).png', 'other');
		const localFiles = new LocalFiles();
		expect(await find(localFiles, otherLink, other)).toEqual(['pack (1).png', 'complete']);
		expect(await find(localFiles, link)).toEqual(['pack.png', 'complete']);
	});

	it('Should use one file for each link When they have the same content', async () => {
		save('pack.png');
		save('pack (1).png');
		const localFiles = new LocalFiles();
		const found = await Promise.all([find(localFiles, link), find(localFiles, otherLink)]);
		expect(found.sort()).toEqual([
			['pack (1).png', 'complete'],
			['pack.png', 'complete'],
		]);
	});

	it('Should continue the partial file with another name When its own one is taken', async () => {
		createPartial('pack.png', link);
		save('pack.png', 'my own file');
		expect(await find(new LocalFiles(), link)).toEqual(['pack (1).png', 'partial']);
	});
});
