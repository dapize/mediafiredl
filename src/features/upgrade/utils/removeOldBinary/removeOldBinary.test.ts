import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { removeOldBinary } from './removeOldBinary.ts';

describe('removeOldBinary Utility Function', () => {
	let folder: string;
	let binaryPath: string;

	beforeEach(() => {
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
		binaryPath = path.join(folder, 'mediafiredl.exe');
		fs.writeFileSync(binaryPath, 'current');
		vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
		vi.stubGlobal('RELEASE_ASSET', 'mediafiredl_win-x86_64.exe');
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		fs.rmSync(folder, { recursive: true });
	});

	it('Should only delete the old binary', () => {
		fs.writeFileSync(`${binaryPath}.old`, 'old');

		removeOldBinary(binaryPath);

		expect(fs.readdirSync(folder)).toEqual(['mediafiredl.exe']);
	});

	it('Should do nothing When there is no old binary', () => {
		removeOldBinary(binaryPath);

		expect(fs.readdirSync(folder)).toEqual(['mediafiredl.exe']);
	});

	it('Should keep the file When it runs from the source code, because the binary is the one of Bun', () => {
		vi.unstubAllGlobals();
		fs.writeFileSync(`${binaryPath}.old`, 'old');

		removeOldBinary(binaryPath);

		expect(fs.existsSync(`${binaryPath}.old`)).toBe(true);
	});

	it('Should keep the file When it is not Windows, where the upgrade does not leave an old binary', () => {
		vi.spyOn(process, 'platform', 'get').mockReturnValue('linux');
		fs.writeFileSync(`${binaryPath}.old`, 'old');

		removeOldBinary(binaryPath);

		expect(fs.existsSync(`${binaryPath}.old`)).toBe(true);
	});

	it('Should not fail When the old binary is still running', () => {
		vi.spyOn(fs, 'rmSync').mockImplementationOnce(() => {
			throw new Error('EPERM');
		});

		expect(() => removeOldBinary(binaryPath)).not.toThrow();
	});
});
