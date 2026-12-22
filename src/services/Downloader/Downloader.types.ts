import type { SingleBar } from 'cli-progress';

import type { IFileHash, ILinkDetails } from '@services/FileLink/index.ts';

import type { FileStatus } from '@helpers/ProgressBar/index.ts';

import type { HashAlgorithm } from '@utils/getHashAlgorithm/index.ts';

export interface IDownloaderConfig {
	concurrencyLimit: number;
	details?: boolean;
	inspect?: boolean;
	beautify?: boolean;
	bufferSize: number;
	verify?: boolean;
}

export interface IDownloaderResult {
	downloadedFiles: number;
	verifiedFiles: number;
	unverifiedFiles: Set<string>;
	invalidLinks: Set<string>;
	failedLinks: Map<string, string>;
}

export interface IPayloadFormatBar {
	fileName: string;
	elapsed: string;
	percentage: number;
	value: string;
	total: string;
	speed: string;
	eta: string;
}

export interface ICustomSingleBar {
	completed: () => void;
	update: (downloader: number) => void;
	restart: (totalSize: number) => void;
	setStatus: (status: FileStatus, algorithm?: HashAlgorithm) => void;
	instance: SingleBar;
}

export interface IWriteDiskArgs {
	responseBody: ReadableStream<Uint8Array<ArrayBuffer>>;
	filePath: string;
	progressBar: ICustomSingleBar;
	algorithm?: HashAlgorithm;
}

export interface ISaveFileArgs {
	metadata: IFileMetadata;
	responseBody: ReadableStream<Uint8Array<ArrayBuffer>>;
	filePath: string;
	progressBar: ICustomSingleBar;
}

export interface ILinkQueue {
	link: string;
	output: string;
}

export interface IFileMetadata extends ILinkDetails {
	hash: IFileHash | null;
}

export interface IMetadata extends IFileMetadata {
	link: string;
}
