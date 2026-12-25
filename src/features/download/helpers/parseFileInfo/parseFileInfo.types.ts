import type { HashAlgorithm } from '../../utils/getHashAlgorithm';

export interface IFileHash {
	algorithm: HashAlgorithm;
	value: string;
}

export interface IFileInfo {
	fileName: string;
	size: number;
	hash: IFileHash | null;
}

// The file in the answers of the API, both alone and in the content of a folder
export interface IApiFile {
	filename?: string;
	size?: string;
	hash?: string;
}
