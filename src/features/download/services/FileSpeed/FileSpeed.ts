import type { ILinkSpeed, SpeedLimiter } from '../SpeedLimiter';

// Shares the speed of a file equally among its connections, so that it counts as a single download however many it has
export class FileSpeed {
	private speedLimiter: SpeedLimiter;
	private linkSpeed?: ILinkSpeed;
	private waiting: ((bytes: number) => void)[];

	constructor(speedLimiter: SpeedLimiter, linkSpeed?: ILinkSpeed) {
		this.speedLimiter = speedLimiter;
		this.linkSpeed = linkSpeed;
		this.waiting = [];
	}

	// Waits for the bytes that a connection can receive before asking for more
	public async take(): Promise<number> {
		return await new Promise((resolve) => {
			this.waiting.push(resolve);
			if (this.waiting.length === 1) this.share();
		});
	}

	private async share(): Promise<void> {
		const bytes = await this.speedLimiter.take(this.linkSpeed);
		const connections = this.waiting;
		this.waiting = [];
		for (const resolve of connections) resolve(bytes / connections.length);
	}
}
