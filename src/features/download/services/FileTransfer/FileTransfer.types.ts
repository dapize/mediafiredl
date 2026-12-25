import type { IHeaders } from '../../helpers/headers';
import type { ICustomSingleBar } from '../../ui/ProgressBar';
import type { IFileMetadata } from '../FileLink';
import type { PartialFile } from '../PartialFile';

export interface IFileTransferConfig {
	link: string;
	filePath: string;
	metadata: IFileMetadata;
	partialFile: PartialFile | null;
	progressBar: ICustomSingleBar;
	headers: IHeaders;
	bufferSize: number;
	retryDelay?: number;
	stallTimeout?: number;
	getMetadata: () => Promise<IFileMetadata | null>;
}
