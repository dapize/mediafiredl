import type { IFileMetadata } from '../FileLink';
import type { IFolderItem } from '../FolderLink';
import type { PartialFile } from '../PartialFile';
import type { ILinkSpeed } from '../SpeedLimiter';

export interface IDownloaderConfig {
	concurrencyLimit: number;
	connections: number;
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
	// Number of partial files adapted to the current format, by the version of mediafiredl that saved them
	convertedFiles: Map<string, number>;
}

export interface IQueueItem extends IFolderItem {
	partialFile?: PartialFile;
	linkSpeed?: ILinkSpeed;
	invalidSpeed?: string;
}

export interface ILinkQueue extends IQueueItem {
	output: string;
}

export interface IMetadata extends IFileMetadata {
	link: string;
}
