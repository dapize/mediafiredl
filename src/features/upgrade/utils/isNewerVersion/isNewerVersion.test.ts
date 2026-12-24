import { describe, expect, it } from 'vitest';

import { isNewerVersion } from './isNewerVersion.ts';

describe('isNewerVersion Utility Function', () => {
	it.each([
		['0.7.0', '0.6.2'],
		['0.6.10', '0.6.9'],
		['0.10.0', '0.9.9'],
		['1.0.0', '0.99.99'],
	])('Should return true When the version is %s and the current one is %s', (version, currentVersion) => {
		expect(isNewerVersion(version, currentVersion)).toBe(true);
	});

	it.each([
		['0.6.2', '0.6.2'],
		['0.6.2', '0.7.0'],
		['0.9.9', '0.10.0'],
	])('Should return false When the version is %s and the current one is %s', (version, currentVersion) => {
		expect(isNewerVersion(version, currentVersion)).toBe(false);
	});
});
