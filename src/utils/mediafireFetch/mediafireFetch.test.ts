import process from 'node:process';

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { httpsFetch } from '@utils/httpsFetch/index.ts';

import { mediafireFetch } from './mediafireFetch.ts';

vi.mock('@utils/httpsFetch/index.ts', () => ({ httpsFetch: vi.fn() }));

const link = 'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file';
const options = { method: 'HEAD', redirect: 'manual' } as const;

describe('mediafireFetch Utility Function', () => {
	const { versions } = process;

	const setVersions = (value: Partial<NodeJS.ProcessVersions>) => {
		Object.defineProperty(process, 'versions', { value, configurable: true });
	};

	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal('fetch', vi.fn() as Mock);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		Object.defineProperty(process, 'versions', { value: versions, configurable: true });
	});

	it('Should use fetch When it runs on Bun', async () => {
		setVersions({ node: '24.0.0', bun: '1.5.0' });
		await mediafireFetch(link, options);

		expect(fetch).toHaveBeenCalledWith(link, options);
		expect(httpsFetch).not.toHaveBeenCalled();
	});

	it('Should use the HTTPS module When it runs on Node.js', async () => {
		setVersions({ node: '24.0.0' });
		await mediafireFetch(link, options);

		expect(httpsFetch).toHaveBeenCalledWith(link, options);
		expect(fetch).not.toHaveBeenCalled();
	});
});
