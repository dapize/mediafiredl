import type { HashAlgorithm } from '../../utils/getHashAlgorithm';

export type FileStatus =
	| 'checking'
	| 'connecting'
	| 'resuming'
	| 'reconnecting'
	| 'changed'
	| 'retrying'
	| 'verified'
	| 'unverified'
	| 'corrupted'
	| 'failed'
	| 'skipped';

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

export interface IScanLine {
	update: (files: number) => void;
	finish: () => void;
}

export interface ICustomSingleBar {
	completed: () => void;
	update: (downloaded: number) => void;
	restart: (totalSize: number, downloaded: number) => void;
	setFileName: (fileName: string) => void;
	setStatus: (status?: FileStatus, algorithm?: HashAlgorithm) => void;
	finish: () => void;
}
