// Spaces the requests for the content of the folders, as MediaFire rejects them for a few seconds when it receives about 100 in 10 seconds
export class RequestLimiter {
	private static readonly maxRequests = 80;
	private static readonly interval = 10_000;

	private lastRequests: number[];
	private lastTurn: Promise<void>;
	private pausedUntil: number;

	constructor() {
		this.lastRequests = [];
		this.lastTurn = Promise.resolve();
		this.pausedUntil = 0;
	}

	public async take(): Promise<void> {
		this.lastTurn = this.lastTurn.then(() => this.waitTurn());
		return await this.lastTurn;
	}

	// Delays all the requests that have not started, as the limit of MediaFire is shared by all of them
	public pause(duration: number): void {
		this.pausedUntil = performance.now() + duration;
	}

	private async waitTurn(): Promise<void> {
		let delay = this.getDelay();
		// Checks the delay again after each wait, as it can be paused in the meantime
		while (delay > 0) {
			await new Promise((resolve) => setTimeout(resolve, delay));
			delay = this.getDelay();
		}
		this.lastRequests = [...this.lastRequests, performance.now()].slice(-RequestLimiter.maxRequests);
	}

	private getDelay(): number {
		return Math.max(this.getNextStart(), this.pausedUntil) - performance.now();
	}

	// Spaces the requests after the first 80, as MediaFire can reject another 80 at once, even 10 seconds later
	private getNextStart(): number {
		if (this.lastRequests.length < RequestLimiter.maxRequests) return 0;
		const [oldest] = this.lastRequests;
		const latest = this.lastRequests[RequestLimiter.maxRequests - 1];
		return Math.max(oldest + RequestLimiter.interval, latest + RequestLimiter.interval / RequestLimiter.maxRequests);
	}
}
