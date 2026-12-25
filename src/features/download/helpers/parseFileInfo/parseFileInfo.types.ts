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

export interface IApiFile {
	filename?: string;
	size?: string;
	hash?: string;
}
