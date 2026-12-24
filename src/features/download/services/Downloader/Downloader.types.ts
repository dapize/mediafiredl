import type { IFileMetadata } from '../FileLink';
import type { IFolderItem } from '../FolderLink';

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
	skippedFiles: number;
	invalidLinks: Set<string>;
	failedLinks: Map<string, string>;
}

export interface ILinkQueue extends IFolderItem {
	output: string;
}

export interface IMetadata extends IFileMetadata {
	link: string;
}
