import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type ILinkSpeed, SpeedLimiter } from '../SpeedLimiter';
import { FileSpeed } from './FileSpeed';

describe('FileSpeed', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.advanceTimersByTime(1000);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	// Speed of each connection during 10 seconds, without the 50 ms of the first share
	const getSpeeds = async (files: { fileSpeed: FileSpeed; delays: number[] }[]): Promise<number[][]> => {
		const received = files.map(({ delays }) => delays.map(() => 0));
		files.forEach(({ fileSpeed, delays }, file) => {
			delays.forEach(async (delay, connection) => {
				while (true) {
					received[file][connection] += await fileSpeed.take();
					if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
				}
			});
		});
		await vi.advanceTimersByTimeAsync(10_000);
		return received.map((connections) => connections.map((bytes) => Math.round(bytes / 10.05)));
	};

	it('Should not wait When there is no limit', async () => {
		expect(await new FileSpeed(new SpeedLimiter(0)).take()).toBe(Number.POSITIVE_INFINITY);
	});

	it('Should give each file the same speed When they have a different number of connections', async () => {
		const limiter = new SpeedLimiter(80_000);
		const speeds = await getSpeeds([
			{ fileSpeed: new FileSpeed(limiter), delays: [0, 0, 0, 0] },
			{ fileSpeed: new FileSpeed(limiter), delays: [0] },
		]);
		expect(speeds).toEqual([[10_000, 10_000, 10_000, 10_000], [40_000]]);
	});

	it('Should not exceed the speed of the link When it has several connections', async () => {
		const linkSpeed: ILinkSpeed = { maxSpeed: 20_000 };
		const [speeds] = await getSpeeds([{ fileSpeed: new FileSpeed(new SpeedLimiter(0), linkSpeed), delays: [0, 0, 0, 0] }]);
		expect(speeds).toEqual([5000, 5000, 5000, 5000]);
	});

	it('Should give to the others what a connection does not use When it is slow', async () => {
		const [[slow, fast]] = await getSpeeds([{ fileSpeed: new FileSpeed(new SpeedLimiter(100_000)), delays: [1000, 0] }]);
		expect(slow).toBeLessThan(5000);
		expect(slow + fast).toBeCloseTo(100_000, -1);
	});
});
