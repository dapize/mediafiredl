import process from 'node:process';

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
		// Time without waiting for data, excluded from the timeout
		await wait(80);
		expect(connection.signal.aborted).toBe(false);
	});

	it('Should be closed with the reason When the data does not arrive', async () => {
		const connection = new Connection(10);
		await expect(connection.waitForData(waitUntilAborted(connection.signal))).rejects.toThrow(i18n.__('errors.noData'));
	});

	it.each([
		['before the wait', true],
		['during the wait', false],
	])('Should be closed sooner to replace it When its time is shortened %s', async (_case, isBefore) => {
		const connection = new Connection(5000);
		if (isBefore) connection.replaceAfter(20);
		const startTime = performance.now();
		const data = connection.waitForData(waitUntilAborted(connection.signal));
		if (!isBefore) {
			// Includes the time that it is already waiting
			await wait(40);
			connection.replaceAfter(60);
		}
		await expect(data).rejects.toThrow(i18n.__('errors.noData'));
		expect(connection.isReplaced).toBe(true);
		expect(performance.now() - startTime).toBeLessThan(90);
	});

	it('Should be closed at once, without warnings in the terminal, When it was already waiting longer than the new time', async () => {
		const warnings: string[] = [];
		const saveWarning = ({ name }: Error) => warnings.push(name);
		process.on('warning', saveWarning);
		const connection = new Connection(5000);
		const data = connection.waitForData(waitUntilAborted(connection.signal));
		await wait(40);
		connection.replaceAfter(10);
		await expect(data).rejects.toThrow(i18n.__('errors.noData'));
		await wait(10);
		process.off('warning', saveWarning);
		expect(connection.isReplaced).toBe(true);
		expect(warnings).toEqual([]);
	});

	it('Should not count as replaced When its usual time is shorter', async () => {
		const connection = new Connection(10);
		connection.replaceAfter(1000);
		await expect(connection.waitForData(waitUntilAborted(connection.signal))).rejects.toThrow();
		expect(connection.isReplaced).toBe(false);
	});

	it('Should not be closed When its time is shortened and it receives data', async () => {
		const connection = new Connection(5000);
		connection.replaceAfter(20);
		expect(await connection.waitForData(wait(1))).toBe('data');
		await wait(40);
		expect(connection.signal.aborted).toBe(false);
	});

	it('Should cancel the wait When it is closed', async () => {
		const connection = new Connection(1000);
		const data = connection.waitForData(waitUntilAborted(connection.signal));
		connection.close();
		await expect(data).rejects.toThrow();
	});
});
