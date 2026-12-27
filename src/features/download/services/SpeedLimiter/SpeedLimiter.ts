import type { ILinkSpeed } from './SpeedLimiter.types';

// Shares the maximum speed equally among the downloads that are waiting to receive more data, without exceeding the one of each link
export class SpeedLimiter {
	private static readonly interval = 50;
	// Makes up for the pauses of the server and the delays of the timers, up to one second
	private static readonly maxElapsed = 1000;

	private maxSpeed: number;
	private waiting: Map<ILinkSpeed | undefined, ((bytes: number) => void)[]>;
	private lastShares: Map<ILinkSpeed | undefined, number>;

	constructor(maxSpeed: number) {
		this.maxSpeed = maxSpeed || Number.POSITIVE_INFINITY;
		this.waiting = new Map();
		this.lastShares = new Map();
	}

	// Waits for the bytes that a download can receive before asking for more
	public async take(linkSpeed?: ILinkSpeed): Promise<number> {
		if (this.maxSpeed === Number.POSITIVE_INFINITY && !linkSpeed) return Number.POSITIVE_INFINITY;
		return await new Promise((resolve) => {
			if (!this.waiting.size) {
				const lastShare = this.lastShares.get(undefined) ?? 0;
				setTimeout(() => this.share(), Math.max(0, lastShare + SpeedLimiter.interval - performance.now()));
			}
			this.waiting.set(linkSpeed, [...(this.waiting.get(linkSpeed) ?? []), resolve]);
		});
	}

	// Starts with the downloads that can receive the least, so that the others receive what they leave
	private share(): void {
		const now = performance.now();
		const links = [...this.waiting]
			.map(([linkSpeed, downloads]) => ({
				downloads,
				maxBytes: linkSpeed ? (linkSpeed.maxSpeed * this.getSeconds(now, linkSpeed)) / downloads.length : Number.POSITIVE_INFINITY,
			}))
			.sort((a, b) => a.maxBytes - b.maxBytes);
		this.waiting.clear();

		let available = this.maxSpeed * this.getSeconds(now);
		let pending = links.reduce((total, { downloads }) => total + downloads.length, 0);
		for (const { downloads, maxBytes } of links) {
			const bytes = Math.min(maxBytes, available / pending);
			available -= bytes * downloads.length;
			pending -= downloads.length;
			for (const resolve of downloads) resolve(bytes);
		}
	}

	// Time to share since the last share of a link, or of the total without one. Counts one interval for the first share
	private getSeconds(now: number, linkSpeed?: ILinkSpeed): number {
		const lastShare = this.lastShares.get(linkSpeed) ?? now - SpeedLimiter.interval;
		this.lastShares.set(linkSpeed, now);
		return Math.min(now - lastShare, SpeedLimiter.maxElapsed) / 1000;
	}
}
