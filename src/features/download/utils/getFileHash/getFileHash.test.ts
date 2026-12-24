import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getFileHash } from './getFileHash.ts';

describe('getFileHash Utility Function', () => {
	let folder: string;

	beforeEach(() => {
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
	});

	afterEach(() => {
		fs.rmSync(folder, { recursive: true, force: true });
	});

	it.each([
		['sha256', '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'],
		['md5', '5d41402abc4b2a76b9719d911017c592'],
	] as const)('Should get the hash of the file When the algorithm is %s', async (algorithm, expected) => {
		const filePath = path.join(folder, 'hello.txt');
		fs.writeFileSync(filePath, 'hello');
		expect(await getFileHash(filePath, algorithm)).toBe(expected);
	});
});
