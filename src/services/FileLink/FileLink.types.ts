import type { HashAlgorithm } from '@utils/getHashAlgorithm/index.ts';

export interface ILinkDetails {
	fileName: string;
	url: string;
	size: number;
}

export interface IFileHash {
	algorithm: HashAlgorithm;
	value: string;
}

export interface IFileInfo {
	hash: IFileHash | null;
	size: number | null;
}

export interface IFileInfoResponse {
	response: {
		result: 'Success' | 'Error';
		file_info?: {
			hash?: string;
			size?: string;
		};
	};
}
