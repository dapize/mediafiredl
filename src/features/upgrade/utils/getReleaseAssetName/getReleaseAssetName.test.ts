import { afterEach, describe, expect, it, vi } from 'vitest';

import { getReleaseAssetName } from './getReleaseAssetName.ts';

describe('getReleaseAssetName Utility Function', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('Should return the name defined when compiling', () => {
		vi.stubGlobal('RELEASE_ASSET', 'mediafiredl_linux');

		expect(getReleaseAssetName()).toBe('mediafiredl_linux');
	});

	it('Should return null When it runs from the source code', () => {
		expect(getReleaseAssetName()).toBeNull();
	});
});
