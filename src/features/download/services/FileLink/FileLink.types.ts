import type { HashAlgorithm } from '../../utils/getHashAlgorithm';

export interface ILinkDetails {
	fileName: string;
	url: string;
	size: number;
}

export interface IFileHash {
	algorithm: HashAlgorithm;
	value: string;
}

export interface IFileMetadata extends ILinkDetails {
	hash: IFileHash | null;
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
