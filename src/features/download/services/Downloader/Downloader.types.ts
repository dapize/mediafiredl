import type { IFileMetadata } from '../FileLink';
import type { IFolderItem } from '../FolderLink';
import type { PartialFile } from '../PartialFile';

export interface IDownloaderConfig {
	concurrencyLimit: number;
	details?: boolean;
	inspect?: boolean;
	beautify?: boolean;
	bufferSize: number;
	maxSpeed?: number;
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
	partialPaths: string[];
}

export interface IQueueItem extends IFolderItem {
	partialFile?: PartialFile;
}

export interface ILinkQueue extends IQueueItem {
	output: string;
}

export interface IMetadata extends IFileMetadata {
	link: string;
}
