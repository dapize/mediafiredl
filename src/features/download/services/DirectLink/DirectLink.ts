import { i18n } from '@i18n/i18n';

import type { IHeaders } from '../../helpers/headers';
import type { Connection } from '../Connection';
import type { IFileMetadata } from '../FileLink';
import type { IDirectLinkConfig } from './DirectLink.types';
import { LostConnectionError } from './LostConnectionError';
import { OutdatedFileError } from './OutdatedFileError';
import { RetryableError } from './RetryableError';

// Direct link of a file, shared by all its connections. When it expires, it is renewed once for all of them
export class DirectLink {
	public metadata: IFileMetadata;
	private headers: IHeaders;
	private getMetadata: () => Promise<IFileMetadata | null>;
	private renewal: Promise<void> | null;

	constructor({ metadata, headers, getMetadata }: IDirectLinkConfig) {
		this.metadata = { ...metadata };
		this.headers = headers;
		this.getMetadata = getMetadata;
		this.renewal = null;
	}

	// Requests a range of the file, in which null is the whole file
	public async request(range: string | null, connection: Connection): Promise<Response> {
		await this.renewal;
		const { url } = this.metadata;
		let response = await this.fetchFile(range, connection);
		if (!this.isFile(response, range)) {
			await response.body?.cancel();
			// Uses the link that another connection may have renewed in the meantime
			if (this.metadata.url === url) await this.renew();
			response = await this.fetchFile(range, connection);
		}
		this.checkResponse(response, range);
		return response;
	}

	// Requests everything again, as the direct link can be expired and the hash outdated
	public async refresh(): Promise<void> {
		const current = await this.getMetadata();
		if (!current) throw new Error(i18n.__('errors.linkUnavailable'));
		this.metadata = { ...current, hash: current.hash ?? this.metadata.hash };
	}

	public isOutdated(hash: IFileMetadata['hash']): boolean {
		return Boolean(hash && this.metadata.hash && hash.value !== this.metadata.hash.value);
	}

	private async fetchFile(range: string | null, connection: Connection): Promise<Response> {
		const headers = range ? { ...this.headers, Range: range } : this.headers;
		try {
			return await connection.waitForData(fetch(this.metadata.url, { headers, signal: connection.signal }));
		} catch (error) {
			throw new LostConnectionError(error);
		}
	}

	private checkResponse(response: Response, range: string | null): void {
		if (!this.isFile(response, range)) {
			const { status, statusText } = response;
			const { fileName } = this.metadata;
			const message = i18n.__('errors.failedDownload', { fileName, responseStatus: String(status), responseStatusText: statusText });
			throw status >= 500 ? new RetryableError(message) : new Error(message);
		}
		const size = Number(response.headers.get('Content-Range')?.split('/')[1]);
		if (range && size !== this.metadata.size) throw new OutdatedFileError({ size });
	}

	// Rules out the page of an expired direct link, which also has a correct status
	private isFile({ status, url }: Response, range: string | null): boolean {
		return status === (range ? 206 : 200) && !url.includes('/download_repair.php');
	}

	private renew(): Promise<void> {
		this.renewal ??= this.requestNewLink().finally(() => {
			this.renewal = null;
		});
		return this.renewal;
	}

	private async requestNewLink(): Promise<void> {
		const current = await this.getMetadata().catch((error: unknown) => {
			throw new RetryableError(error instanceof Error ? error.message : String(error));
		});
		if (!current) throw new Error(i18n.__('errors.linkUnavailable'));
		if (this.isOutdated(current.hash)) throw new OutdatedFileError(current);
		this.metadata.url = current.url;
	}
}
