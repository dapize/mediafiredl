import type { DirectLink } from '../DirectLink';
import type { PartialFile } from '../PartialFile';
import type { ILinkSpeed, SpeedLimiter } from '../SpeedLimiter';

// Part of a file that a single connection receives. Its position advances with the data, so that another connection can continue it
export interface IBlock {
	position: number;
	end: number;
	// First bytes of a file that continues, as the header of the partial file replaces them on the disk
	isStart?: boolean;
	// Block whose connection was already replaced for being without data
	wasReplaced?: boolean;
	// File with a single part, which is requested without a range
	isWholeFile?: boolean;
}

export interface IBlockTransferConfig {
	block: IBlock;
	directLink: DirectLink;
	partialFile: PartialFile;
	bufferSize: number;
	speedLimiter: SpeedLimiter;
	linkSpeed?: ILinkSpeed;
	stallTimeout: number;
	onConnected: () => void;
	onData: (bytes: number) => void;
}
