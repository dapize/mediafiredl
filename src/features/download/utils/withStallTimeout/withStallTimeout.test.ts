import { describe, expect, it } from 'vitest';

import { i18n } from '@i18n/i18n.ts';

import { withStallTimeout } from './withStallTimeout.ts';

describe('withStallTimeout Utility Function', () => {
	const createOperation = (controller: AbortController, delay: number) =>
		new Promise<string>((resolve, reject) => {
			controller.signal.addEventListener('abort', () => reject(controller.signal.reason));
			setTimeout(() => resolve('data'), delay);
		});

	it('Should return the result When the operation finishes in time', async () => {
		const controller = new AbortController();
		expect(await withStallTimeout(createOperation(controller, 1), controller, 50)).toBe('data');
		await new Promise((resolve) => setTimeout(resolve, 60));
		expect(controller.signal.aborted).toBe(false);
	});

	it('Should abort the operation When it takes too long', async () => {
		const controller = new AbortController();
		await expect(withStallTimeout(createOperation(controller, 200), controller, 10)).rejects.toThrow(i18n.__('errors.noData'));
	});
});
