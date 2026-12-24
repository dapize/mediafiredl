import fs from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@i18n/i18n.ts';

import { DiskSpace } from './DiskSpace.ts';

describe('DiskSpace', () => {
	const folder = '.';
	const getError = (missing: string) => i18n.__('errors.notEnoughSpace', { missing });
	const realStats = fs.statfsSync(folder);

	// 10 KiB
	beforeEach(() => {
		vi.spyOn(fs, 'statfsSync').mockReturnValue({ ...realStats, bavail: 10, bsize: 1024 });
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('Should accept the download When it fits exactly', () => {
		expect(() => new DiskSpace().reserve(folder, () => 10_240)).not.toThrow();
	});

	it('Should tell how much is missing When the download does not fit', () => {
		expect(() => new DiskSpace().reserve(folder, () => 12_288)).toThrow(getError('2.00 KiB'));
	});

	it('Should count what the downloads in progress still need When another one starts', () => {
		const diskSpace = new DiskSpace();
		let pending = 8192;
		diskSpace.reserve(folder, () => pending);
		expect(() => diskSpace.reserve(folder, () => 4096)).toThrow(getError('2.00 KiB'));

		pending = 6144;
		expect(() => diskSpace.reserve(folder, () => 4096)).not.toThrow();
	});

	it('Should not count the downloads When they already finished', () => {
		const diskSpace = new DiskSpace();
		const release = diskSpace.reserve(folder, () => 8192);
		release();
		expect(() => diskSpace.reserve(folder, () => 8192)).not.toThrow();
	});

	it('Should not count the downloads When they are in another disk', () => {
		const diskSpace = new DiskSpace();
		diskSpace.reserve(folder, () => 8192);
		const stats = fs.statSync(folder);
		vi.spyOn(fs, 'statSync').mockReturnValue(Object.assign(stats, { dev: stats.dev + 1 }));
		expect(() => diskSpace.reserve(folder, () => 8192)).not.toThrow();
	});
});
