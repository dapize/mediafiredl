import { i18n } from '@i18n/i18n';

// Closes a connection that goes too long without receiving data, e.g. one that was lost without being closed
export class Connection {
	// Whether it was closed before its usual timeout, to replace it with another one
	public isReplaced: boolean;
	private timeout: number;
	private replaceTimeout: number;
	private waitingSince: number | null;
	private timer?: NodeJS.Timeout;
	private controller: AbortController;

	constructor(timeout: number) {
		this.isReplaced = false;
		this.timeout = timeout;
		this.replaceTimeout = Number.POSITIVE_INFINITY;
		this.waitingSince = null;
		this.controller = new AbortController();
	}

	public get signal(): AbortSignal {
		return this.controller.signal;
	}

	public async waitForData<T>(operation: Promise<T>): Promise<T> {
		this.waitingSince = performance.now();
		this.startTimer(this.waitingSince);
		try {
			return await operation;
		} finally {
			clearTimeout(this.timer);
			this.waitingSince = null;
		}
	}

	// Shortens the time that it can go without data, including the one it is already waiting
	public replaceAfter(timeout: number): void {
		this.replaceTimeout = timeout;
		if (this.waitingSince !== null) this.startTimer(this.waitingSince);
	}

	public close(): void {
		this.controller.abort();
	}

	private startTimer(waitingSince: number): void {
		clearTimeout(this.timer);
		const isReplaceable = this.replaceTimeout < this.timeout;
		const timeout = isReplaceable ? this.replaceTimeout : this.timeout;
		this.timer = setTimeout(
			() => {
				this.isReplaced = isReplaceable;
				this.controller.abort(new Error(i18n.__('errors.noData')));
			},
			Math.max(0, waitingSince + timeout - performance.now()),
		);
	}
}
