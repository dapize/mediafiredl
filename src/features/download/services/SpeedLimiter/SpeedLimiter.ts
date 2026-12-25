// Shares the maximum speed equally among the downloads that are waiting to receive more data. Zero is no limit
export class SpeedLimiter {
	private static readonly interval = 50;
	// Makes up for the delays of the timers, without accumulating the time in which nothing was downloaded
	private static readonly maxElapsed = 100;

	private maxSpeed: number;
	private waiting: ((bytes: number) => void)[];
	private lastShare: number;

	constructor(maxSpeed: number) {
		this.maxSpeed = maxSpeed;
		this.waiting = [];
		this.lastShare = 0;
	}

	// Waits for the bytes that a download can receive before asking for more
	public async take(): Promise<number> {
		if (!this.maxSpeed) return Number.POSITIVE_INFINITY;
		return await new Promise((resolve) => {
			this.waiting.push(resolve);
			if (this.waiting.length > 1) return;
			setTimeout(() => this.share(), Math.max(0, this.lastShare + SpeedLimiter.interval - performance.now()));
		});
	}

	private share(): void {
		const now = performance.now();
		const elapsed = Math.min(now - this.lastShare, SpeedLimiter.maxElapsed);
		this.lastShare = now;
		const waiting = this.waiting.splice(0);
		const bytes = (this.maxSpeed * elapsed) / 1000 / waiting.length;
		for (const resolve of waiting) resolve(bytes);
	}
}
