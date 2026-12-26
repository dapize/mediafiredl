import { i18n } from '@i18n/i18n';

// Closes a connection that goes too long without receiving data, e.g. one that was lost without being closed
export class Connection {
	private timeout: number;
	private controller: AbortController;

	constructor(timeout: number) {
		this.timeout = timeout;
		this.controller = new AbortController();
	}

	public get signal(): AbortSignal {
		return this.controller.signal;
	}

	public async waitForData<T>(operation: Promise<T>): Promise<T> {
		const timer = setTimeout(() => this.controller.abort(new Error(i18n.__('errors.noData'))), this.timeout);
		try {
			return await operation;
		} finally {
			clearTimeout(timer);
		}
	}

	public close(): void {
		this.controller.abort();
	}
}
