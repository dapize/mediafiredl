import { i18n } from '@i18n/i18n';

import type { IHeaders } from '../../helpers/headers';
import type { Connection } from '../Connection';
import type { IFileMetadata } from '../FileLink';
import type { IDirectLinkConfig } from './DirectLink.types';
import { LostConnectionError } from './LostConnectionError';
import { OutdatedFileError } from './OutdatedFileError';
import { RetryableError } from './RetryableError';
import { TooManyRequestsError } from './TooManyRequestsError';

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
		const response = await this.fetchFile(range, connection);
		if (this.isFile(response, range)) return response;

		// Uses the link that another connection may have renewed in the meantime
		if (this.metadata.url === url) await this.renew();
		const newResponse = await this.fetchFile(range, connection);
		if (!this.isFile(newResponse, range)) throw this.createResponseError(newResponse);
		return newResponse;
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
		const request = connection.waitForData(fetch(this.metadata.url, { headers, signal: connection.signal }));
		const response = await request.catch((error: unknown) => {
			throw new LostConnectionError(error);
		});
		// Total size of the file, also included in the rejection of a range that is after its end
		const size = response.headers.get('Content-Range')?.split('/')[1];
		if (size && Number(size) !== this.metadata.size) throw new OutdatedFileError({ size: Number(size) });
		// Does not renew the direct link, which is still valid for the connections that MediaFire already admitted
		if (response.status === 429) throw this.createResponseError(response);
		return response;
	}

	private createResponseError({ status, statusText }: Response): Error {
		const { fileName } = this.metadata;
		const message = i18n.__('errors.failedDownload', { fileName, responseStatus: String(status), responseStatusText: statusText });
		if (status === 429) return new TooManyRequestsError(message);
		return status >= 500 ? new RetryableError(message) : new Error(message);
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
