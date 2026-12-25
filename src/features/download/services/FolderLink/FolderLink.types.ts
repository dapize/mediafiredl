import type { IApiFile, IFileInfo } from '../../helpers/parseFileInfo';

// Number of files and subfolders of a folder, without the ones inside its subfolders
export type IFolderCounts = Record<keyof IFolderContent, number>;

export interface IFolderItem {
	link: string;
	info?: IFileInfo | null;
	counts?: IFolderCounts;
}

export interface IMediaFireFile extends IApiFile {
	links: {
		normal_download: string;
	};
}

export interface IMediaFireFolder {
	folderkey: string;
	name: string;
	file_count: string;
	folder_count: string;
}

export interface IFolderContent {
	files: IMediaFireFile[];
	folders: IMediaFireFolder[];
}

export interface IFolderResponse {
	response: {
		result: 'Success' | 'Error';
		message: string;
		folder_content: IFolderContent & { more_chunks: 'yes' | 'no' };
	};
}
