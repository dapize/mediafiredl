import type { IFileMetadata } from '../FileLink';

export interface IDownloaderConfig {
	concurrencyLimit: number;
	details?: boolean;
	inspect?: boolean;
	beautify?: boolean;
	bufferSize: number;
	verify?: boolean;
	retryDelay?: number;
	stallTimeout?: number;
}

export interface IDownloaderResult {
	downloadedFiles: number;
	verifiedFiles: number;
	unverifiedFiles: Set<string>;
	invalidLinks: Set<string>;
	failedLinks: Map<string, string>;
}

export interface ILinkQueue {
	link: string;
	output: string;
}

export interface IMetadata extends IFileMetadata {
	link: string;
}
