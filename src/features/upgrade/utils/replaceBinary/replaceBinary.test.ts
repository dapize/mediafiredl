import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { replaceBinary } from './replaceBinary.ts';

describe('replaceBinary Utility Function', () => {
	let folder: string;
	let binaryPath: string;
	let newBinaryPath: string;

	beforeEach(() => {
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
		binaryPath = path.join(folder, 'mediafiredl');
		newBinaryPath = `${binaryPath}.new`;
		fs.writeFileSync(binaryPath, 'current');
		fs.writeFileSync(newBinaryPath, 'new');
	});

	afterEach(() => {
		vi.restoreAllMocks();
		fs.rmSync(folder, { recursive: true });
	});

	it('Should overwrite the binary When it is not Windows', () => {
		vi.spyOn(process, 'platform', 'get').mockReturnValue('linux');

		replaceBinary(binaryPath, newBinaryPath);

		expect(fs.readFileSync(binaryPath, 'utf-8')).toBe('new');
		expect(fs.readdirSync(folder)).toEqual(['mediafiredl']);
	});

	it('Should keep the previous binary with another name When it is Windows', () => {
		vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');

		replaceBinary(binaryPath, newBinaryPath);

		expect(fs.readFileSync(binaryPath, 'utf-8')).toBe('new');
		expect(fs.readFileSync(`${binaryPath}.old`, 'utf-8')).toBe('current');
	});

	it('Should restore the binary When the new one can not be put in its place on Windows', () => {
		vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
		fs.rmSync(newBinaryPath);

		expect(() => replaceBinary(binaryPath, newBinaryPath)).toThrow('ENOENT');
		expect(fs.readFileSync(binaryPath, 'utf-8')).toBe('current');
		expect(fs.readdirSync(folder)).toEqual(['mediafiredl']);
	});
});
