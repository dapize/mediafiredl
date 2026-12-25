import type { IApiFile, IFileInfo } from '../../helpers/parseFileInfo';

export interface ILinkDetails {
	fileName: string;
	url: string;
	size: number;
}

export interface IFileMetadata extends IFileInfo {
	url: string;
}

export interface IFileInfoResponse {
	response: {
		result: 'Success' | 'Error';
		file_info?: IApiFile;
	};
}
