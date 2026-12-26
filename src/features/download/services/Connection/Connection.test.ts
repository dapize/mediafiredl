import { describe, expect, it } from 'vitest';

import { i18n } from '@i18n/i18n';

import { Connection } from './Connection';

describe('Connection', () => {
	const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms, 'data'));

	const waitUntilAborted = (signal: AbortSignal) =>
		new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));

	it('Should return the data When it arrives before the timeout', async () => {
		const connection = new Connection(50);
		expect(await connection.waitForData(wait(1))).toBe('data');
		// The time without waiting for data does not count
		await wait(80);
		expect(connection.signal.aborted).toBe(false);
	});

	it('Should be closed with the reason When the data does not arrive', async () => {
		const connection = new Connection(10);
		await expect(connection.waitForData(waitUntilAborted(connection.signal))).rejects.toThrow(i18n.__('errors.noData'));
	});

	it('Should cancel the wait When it is closed', async () => {
		const connection = new Connection(1000);
		const data = connection.waitForData(waitUntilAborted(connection.signal));
		connection.close();
		await expect(data).rejects.toThrow();
	});
});
