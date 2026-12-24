import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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

	const find = (localFiles: LocalFiles, fileLink: string) => {
		const { filePath, partialFile } = localFiles.find(fileLink, folder, 'pack.png');
		return [path.basename(filePath), partialFile !== null];
	};

	it('Should find the partial file When the link has another format', () => {
		createPartial('pack.png', 'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file');
		expect(find(new LocalFiles(), link)).toEqual(['pack.png', true]);
	});

	it('Should find the partial file of each link When they have the same name', () => {
		createPartial('pack.png', otherLink);
		createPartial('pack (1).png', link);
		const localFiles = new LocalFiles();
		expect(find(localFiles, link)).toEqual(['pack (1).png', true]);
		expect(find(localFiles, otherLink)).toEqual(['pack.png', true]);
	});

	it('Should use another name When the partial file belongs to another link', () => {
		createPartial('pack.png', otherLink);
		expect(find(new LocalFiles(), link)).toEqual(['pack (1).png', false]);
	});

	it('Should use another name When the path is already used by another download', () => {
		const localFiles = new LocalFiles();
		expect(find(localFiles, link)).toEqual(['pack.png', false]);
		expect(find(localFiles, otherLink)).toEqual(['pack (1).png', false]);
	});

	it('Should use the same name When the partial file has no header', () => {
		fs.writeFileSync(path.join(folder, 'pack.png.mfdl'), '');
		expect(find(new LocalFiles(), link)).toEqual(['pack.png', false]);
	});
});
