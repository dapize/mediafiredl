import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SpeedLimiter } from './SpeedLimiter';
import type { ILinkSpeed } from './SpeedLimiter.types';

describe('SpeedLimiter', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.advanceTimersByTime(1000);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	// Bytes received by each download, with an optional delay after each share
	const run = async (
		limiter: SpeedLimiter,
		downloads: { delay?: number; linkSpeed?: ILinkSpeed }[],
		duration: number,
	): Promise<number[]> => {
		const received = downloads.map(() => 0);
		downloads.forEach(async ({ delay, linkSpeed }, index) => {
			while (true) {
				received[index] += await limiter.take(linkSpeed);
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
		const received = await run(new SpeedLimiter(100_000), Array(count).fill({}), 10_000);
		const total = received.reduce((sum, bytes) => sum + bytes, 0);
		// Bytes of 10 seconds, plus the 50 ms of the first share
		expect(total).toBeCloseTo(1_005_000);
		for (const bytes of received) expect(bytes).toBeCloseTo(total / count);
	});

	it('Should give to the others what a download does not use When it is slow', async () => {
		const [slow, fast] = await run(new SpeedLimiter(100_000), [{ delay: 1000 }, {}], 10_000);
		expect(slow).toBeLessThan(50_000);
		expect(slow + fast).toBeCloseTo(1_005_000);
	});

	describe('Speed of the links', () => {
		// Speed of each download, without the 50 ms of the first share
		const getSpeeds = async (maxSpeed: number, links: (ILinkSpeed | undefined)[]) => {
			const received = await run(
				new SpeedLimiter(maxSpeed),
				links.map((linkSpeed) => ({ linkSpeed })),
				10_000,
			);
			return received.map((bytes) => Math.round(bytes / 10.05));
		};
		const folder = { maxSpeed: 30_000 };

		it.each<[string, number, (ILinkSpeed | undefined)[], number[]]>([
			['there is no total', 0, [{ maxSpeed: 20_000 }, { maxSpeed: 50_000 }], [20_000, 50_000]],
			['the others can use what they leave', 100_000, [undefined, { maxSpeed: 10_000 }, { maxSpeed: 30_000 }], [60_000, 10_000, 30_000]],
			['their speeds exceed the total', 90_000, [{ maxSpeed: 60_000 }, { maxSpeed: 70_000 }, undefined], [30_000, 30_000, 30_000]],
			['all of them use less than the total', 100_000, [{ maxSpeed: 20_000 }, { maxSpeed: 30_000 }], [20_000, 30_000]],
			['a folder shares its speed', 0, [folder, folder, folder], [10_000, 10_000, 10_000]],
			['a folder shares its speed and there is a total', 100_000, [folder, undefined, folder, folder], [10_000, 70_000, 10_000, 10_000]],
		])('Should respect all the limits When %s', async (_case, maxSpeed, links, expected) => {
			expect(await getSpeeds(maxSpeed, links)).toEqual(expected);
		});

		it('Should not wait When the link has no speed and there is no total', async () => {
			const limiter = new SpeedLimiter(0);
			limiter.take(folder);
			expect(await limiter.take()).toBe(Number.POSITIVE_INFINITY);
		});
	});

	it.each([
		['is late', 80, 8000],
		['comes after a pause of the server', 600, 60_000],
		['comes after more than one second', 60_000, 100_000],
	])('Should make up for up to one second When the next share %s', async (_case, elapsed, expected) => {
		const limiter = new SpeedLimiter(100_000);
		const first = limiter.take();
		await vi.advanceTimersByTimeAsync(0);
		// The first share is of one interval, without making up for the previous time
		expect(await first).toBeCloseTo(5000);

		const now = performance.now();
		const second = limiter.take();
		vi.spyOn(performance, 'now').mockReturnValue(now + elapsed);
		await vi.advanceTimersByTimeAsync(50);
		vi.restoreAllMocks();
		expect(await second).toBeCloseTo(expected);
	});

	it('Should make up for the pauses of a link When the others continue', async () => {
		const downloads = [{ delay: 400, linkSpeed: { maxSpeed: 20_000 } }, { linkSpeed: { maxSpeed: 50_000 } }];
		const [paused, other] = await run(new SpeedLimiter(0), downloads, 10_000);
		expect(paused).toBeGreaterThan(190_000);
		expect(paused).toBeLessThanOrEqual(201_000);
		expect(other).toBeCloseTo(502_500);
	});
});
