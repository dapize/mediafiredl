import { PassThrough } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { i18n } from '@i18n/i18n';

import { Connection } from '../Connection';
import { LostConnectionError } from '../DirectLink';
import type { IBlock, IBlockTransferConfig } from './BlockTransfer.types';

// Receives a block with a connection and writes it to its position in the partial file
export class BlockTransfer {
	private config: IBlockTransferConfig;
	private block: IBlock;
	private connection: Connection;
	private allowedBytes: number;

	constructor(config: IBlockTransferConfig) {
		this.config = config;
		this.block = config.block;
		this.connection = new Connection(config.stallTimeout);
		this.allowedBytes = 0;
	}

	// Whether its connection was closed early to continue the block with another one
	public get isReplaced(): boolean {
		return this.connection.isReplaced;
	}

	public async run(): Promise<void> {
		try {
			await this.receive();
		} finally {
			// Discards what was not read of a rejected response
			this.connection.close();
		}
	}

	public replaceAfter(timeout: number): void {
		if (!this.block.wasReplaced) this.connection.replaceAfter(timeout);
	}

	public abort(): void {
		this.connection.close();
	}

	private async receive(): Promise<void> {
		const { directLink, partialFile, bufferSize, onConnected } = this.config;
		const response = await directLink.request(this.getRange(), this.connection);
		if (response.status === 200) this.useExactSize(response);
		onConnected();

		let lostConnection: LostConnectionError | null = null;
		const chunks = this.readChunks(response, (error) => {
			lostConnection = error;
		});
		await pipeline(chunks, new PassThrough({ highWaterMark: bufferSize }), partialFile.createWriteStream(this.block.position));
		if (lostConnection && !this.isComplete()) throw lostConnection;
		if (this.block.position < this.block.end) throw new LostConnectionError(new Error(i18n.__('errors.incompleteDownload')));
		// Exact size when the response has no Content-Length
		if (this.block.isWholeFile) directLink.metadata.size = this.block.position;
	}

	private getRange(): string | null {
		const { position, end, isWholeFile } = this.block;
		if (isWholeFile && !position) return null;
		return `bytes=${position}-${end < this.config.directLink.metadata.size ? end - 1 : ''}`;
	}

	// Replaces the size of the whole file, which can be rounded or unknown until the server sends it
	private useExactSize(response: Response): void {
		const { metadata } = this.config.directLink;
		metadata.size = Number(response.headers.get('Content-Length')) || metadata.size;
		this.block.end = metadata.size;
	}

	private isComplete(): boolean {
		return this.block.end > 0 && this.block.position >= this.block.end;
	}

	// Ends without throwing when the connection is lost, to allow the writing of the chunks in RAM to the disk
	private async *readChunks(response: Response, onLostConnection: (error: LostConnectionError) => void): AsyncGenerator<Uint8Array> {
		const { partialFile, onData } = this.config;
		const reader = (response.body as ReadableStream<Uint8Array>).getReader();
		try {
			while (true) {
				const { done, value } = await this.connection.waitForData(reader.read());
				if (done) return;
				for await (const chunk of this.limitSpeed(value)) {
					const keptBytes = partialFile.keepStart(chunk, this.block.position);
					this.block.position += chunk.length;
					onData(chunk.length);
					if (keptBytes < chunk.length) yield chunk.subarray(keptBytes);
				}
			}
		} catch (error) {
			onLostConnection(new LostConnectionError(error));
		} finally {
			this.connection.close();
		}
	}

	private async *limitSpeed(data: Uint8Array): AsyncGenerator<Uint8Array> {
		const { speedLimiter, linkSpeed } = this.config;
		let pending = data;
		while (pending.length) {
			// Accumulates the shares, including the fraction of a byte left, until they allow at least one byte
			while (this.allowedBytes < 1) this.allowedBytes += await speedLimiter.take(linkSpeed);
			this.connection.signal.throwIfAborted();
			const chunk = pending.subarray(0, this.allowedBytes);
			this.allowedBytes -= chunk.length;
			pending = pending.subarray(chunk.length);
			yield chunk;
		}
	}
}
