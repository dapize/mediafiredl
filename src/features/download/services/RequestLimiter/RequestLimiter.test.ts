import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RequestLimiter } from './RequestLimiter';

describe('RequestLimiter', () => {
	let limiter: RequestLimiter;
	let startTime: number;
	let requests: { id: number; time: number }[];

	const request = async (id: number) => {
		await limiter.take();
		requests.push({ id, time: performance.now() - startTime });
	};

	const requestMany = (count: number) => {
		for (let id = 0; id < count; id++) request(id);
	};

	beforeEach(() => {
		vi.useFakeTimers();
		limiter = new RequestLimiter();
		startTime = performance.now();
		requests = [];
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('Should not wait When there are up to 80 requests', async () => {
		requestMany(80);
		await vi.advanceTimersByTimeAsync(0);
		expect(requests).toHaveLength(80);
	});

	it('Should start them in order and one by one after the first 80 When there are more', async () => {
		requestMany(200);
		await vi.advanceTimersByTimeAsync(9_999);
		expect(requests).toHaveLength(80);
		await vi.advanceTimersByTimeAsync(1);
		expect(requests).toHaveLength(81);
		await vi.advanceTimersByTimeAsync(125);
		expect(requests).toHaveLength(82);
		await vi.runAllTimersAsync();
		expect(requests.map(({ id }) => id)).toEqual(Array.from({ length: 200 }, (_, id) => id));
	});

	it('Should not exceed 80 in any 10 seconds When the requests are spread', async () => {
		for (let id = 0; id < 300; id++) {
			request(id);
			await vi.advanceTimersByTimeAsync(id % 100 < 50 ? 10 : 150);
		}
		await vi.runAllTimersAsync();
		expect(requests).toHaveLength(300);
		for (let index = 80; index < requests.length; index++) {
			expect(requests[index].time - requests[index - 80].time).toBeGreaterThanOrEqual(10_000);
		}
	});

	it('Should delay the next requests When it is paused', async () => {
		requestMany(1);
		await vi.advanceTimersByTimeAsync(0);
		limiter.pause(3_000);
		requestMany(2);
		await vi.advanceTimersByTimeAsync(2_999);
		expect(requests).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(requests).toHaveLength(3);
	});

	it('Should delay the requests that are already waiting When it is paused', async () => {
		requestMany(81);
		await vi.advanceTimersByTimeAsync(9_000);
		limiter.pause(3_000);
		await vi.advanceTimersByTimeAsync(2_999);
		expect(requests).toHaveLength(80);
		await vi.advanceTimersByTimeAsync(1);
		expect(requests).toHaveLength(81);
	});
});
