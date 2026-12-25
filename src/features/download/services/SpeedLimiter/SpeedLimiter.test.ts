import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SpeedLimiter } from './SpeedLimiter';

describe('SpeedLimiter', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.advanceTimersByTime(1000);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	// Bytes received by each download, which uses its share in the indicated time
	const run = async (limiter: SpeedLimiter, delays: number[], duration: number): Promise<number[]> => {
		const received = delays.map(() => 0);
		delays.forEach(async (delay, index) => {
			while (true) {
				received[index] += await limiter.take();
				if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
			}
		});
		await vi.advanceTimersByTimeAsync(duration);
		return received;
	};

	it('Should not wait When there is no limit', async () => {
		expect(await new SpeedLimiter(0).take()).toBe(Number.POSITIVE_INFINITY);
		expect(vi.getTimerCount()).toBe(0);
	});

	it.each([1, 4])('Should share the speed equally When the downloads are %i', async (count) => {
		const received = await run(new SpeedLimiter(100_000), Array(count).fill(0), 10_000);
		const total = received.reduce((sum, bytes) => sum + bytes, 0);
		// The speed of 10 seconds and the 100 ms of the first share
		expect(total).toBeCloseTo(1_010_000);
		for (const bytes of received) expect(bytes).toBeCloseTo(total / count);
	});

	it('Should give to the others what a download does not use When it is slow', async () => {
		const [slow, fast] = await run(new SpeedLimiter(100_000), [1000, 0], 10_000);
		expect(slow).toBeLessThan(50_000);
		expect(slow + fast).toBeCloseTo(1_010_000);
	});

	it('Should make up for the delay When the timers are late', async () => {
		const limiter = new SpeedLimiter(100_000);
		let sharedAt = 0;
		const first = limiter.take().then(() => {
			sharedAt = performance.now();
		});
		await vi.advanceTimersByTimeAsync(1);
		await first;

		const second = limiter.take();
		const clock = vi.spyOn(performance, 'now').mockReturnValue(sharedAt + 80);
		await vi.advanceTimersByTimeAsync(50);
		clock.mockRestore();
		expect(await second).toBeCloseTo(8000);
	});

	it('Should not accumulate the time without downloads When one starts later', async () => {
		const limiter = new SpeedLimiter(100_000);
		const first = limiter.take();
		await vi.advanceTimersByTimeAsync(1);
		await first;
		await vi.advanceTimersByTimeAsync(60_000);

		const second = limiter.take();
		await vi.advanceTimersByTimeAsync(1);
		expect(await second).toBe(10_000);
	});
});
