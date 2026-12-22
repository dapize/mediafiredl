export interface IMediaFireFile {
	links: {
		normal_download: string;
	};
}

export interface IMediaFireFolder {
	folderkey: string;
	name: string;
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
