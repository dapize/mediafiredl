import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getCopyPaths } from './getCopyPaths.ts';

describe('getCopyPaths Utility Function', () => {
	let folder: string;

	beforeEach(() => {
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
	});

	afterEach(() => {
		fs.rmSync(folder, { recursive: true, force: true });
	});

	const getCopies = (fileName: string, onDisk: string[]) => {
		for (const name of onDisk) fs.writeFileSync(path.join(folder, name), '');
		return getCopyPaths(path.join(folder, fileName)).map((copyPath) => path.basename(copyPath));
	};

	it('Should return the complete and partial copies in order When there are several', () => {
		const onDisk = ['pack (10).png', 'pack (2).png.mfdl', 'pack.png', 'pack.png.mfdl', 'pack (1).png'];
		expect(getCopies('pack.png', onDisk)).toEqual(['pack.png', 'pack (1).png', 'pack (2).png', 'pack (10).png']);
	});

	it('Should ignore the other files When their name is only similar', () => {
		expect(getCopies('pack.png', ['pack.jpg', 'pack 1.png', 'my pack.png', 'pack.png.zip'])).toEqual([]);
	});

	it('Should not mix the names When the file already has a number', () => {
		expect(getCopies('pack (1).png', ['pack.png', 'pack (1).png', 'pack (1) (1).png'])).toEqual(['pack (1).png', 'pack (1) (1).png']);
	});

	it('Should return nothing When the folder does not exist', () => {
		expect(getCopyPaths(path.join(folder, 'missing', 'pack.png'))).toEqual([]);
	});
});
