import type { ICustomSingleBar } from '../../ui/ProgressBar';
import type { IBlock } from '../BlockTransfer';
import type { IDirectLinkConfig } from '../DirectLink';
import type { PartialFile } from '../PartialFile';
import type { ILinkSpeed, SpeedLimiter } from '../SpeedLimiter';

export interface IFileTransferConfig extends IDirectLinkConfig {
	link: string;
	filePath: string;
	partialFile: PartialFile | null;
	progressBar: ICustomSingleBar;
	connections: number;
	bufferSize: number;
	speedLimiter: SpeedLimiter;
	linkSpeed?: ILinkSpeed;
	blockSize?: number;
	retryDelay?: number;
	stallTimeout?: number;
	replaceTimeout?: number;
}

// State of one of the connections of a file, which receives a block after another
export interface IFileConnection {
	block: IBlock;
	// Only receives the start of a file that continues, without counting for the maximum of connections
	isAdditional: boolean;
	isReconnecting: boolean;
}
