import type { IHeaders } from '../../helpers/headers';
import type { ICustomSingleBar } from '../../ui/ProgressBar';
import type { IFileMetadata } from '../FileLink';
import type { PartialFile } from '../PartialFile';
import type { ILinkSpeed, SpeedLimiter } from '../SpeedLimiter';

export interface IFileTransferConfig {
	link: string;
	filePath: string;
	metadata: IFileMetadata;
	partialFile: PartialFile | null;
	progressBar: ICustomSingleBar;
	headers: IHeaders;
	bufferSize: number;
	speedLimiter: SpeedLimiter;
	linkSpeed?: ILinkSpeed;
	retryDelay?: number;
	stallTimeout?: number;
	getMetadata: () => Promise<IFileMetadata | null>;
}
