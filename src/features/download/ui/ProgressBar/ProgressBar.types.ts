import type { HashAlgorithm } from '../../utils/getHashAlgorithm';

export type FileStatus = 'verified' | 'unverified' | 'retrying' | 'corrupted';

export interface IProgressBarConfig {
	details?: boolean;
}

export interface IPayloadFormatBar {
	fileName: string;
	elapsed: string;
	percentage: number;
	value: string;
	total: string;
	speed: string;
	eta: string;
	status?: FileStatus;
	algorithm?: HashAlgorithm;
}
