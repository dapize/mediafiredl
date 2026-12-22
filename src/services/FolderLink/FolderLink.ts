import { i18n } from '@i18n/i18n.ts';

import { sanitizeFileName } from '@helpers/sanitizeFileName.ts';

import type { IFolderContent, IFolderResponse, IMediaFireFile, IMediaFireFolder } from './FolderLink.types.ts';

export class FolderLink {
	private apiBaseUrl: string;
	private link: string;

	constructor(link: string) {
		this.link = link;
		this.apiBaseUrl = 'https://www.mediafire.com/api/1.4/folder/get_content.php';
	}

	public async getLinks(): Promise<string[]> {
		const folderKey = this.getFolderKey();
		const fileLinks = await this.getFilesFromFolder(folderKey);
		const folderLinks = await this.getFoldersFromFolder(folderKey);
		return [...fileLinks, ...folderLinks];
	}

	public getFolderName(): string {
		const parts = this.link.split('/folder/')[1]?.split('/');
		const folderName = parts[1] ? decodeURIComponent(parts[1].replace(/\+/g, ' ')) : this.getFolderKey();
		return this.sanitizeFolderName(folderName as string);
	}

	private generateSearchParams(type: keyof IFolderContent, folderKey: string, chunk: number): URLSearchParams {
		return new URLSearchParams({
			content_type: type,
			filter: 'all',
			order_by: 'name',
			order_direction: 'asc',
			chunk: String(chunk),
			version: '1.5',
			folder_key: folderKey,
			response_format: 'json',
		});
	}

	private getFolderKey(): string {
		const match = this.link.match(/mediafire\.com\/folder\/([a-z0-9]+)(?:\/|$)/i);
		if (!match) throw new Error(i18n.__('errors.gettingFolderKey'));
		return match[1];
	}

	private sanitizeFolderName(name: string): string {
		return sanitizeFileName(name.replace(/[+_]/g, ' ')).trim();
	}

	private async getFilesFromFolder(folderKey: string): Promise<string[]> {
		const files: IMediaFireFile[] = await this.getContent('files', folderKey);
		return files.map((file) => decodeURI(file.links.normal_download));
	}

	private async getFoldersFromFolder(folderKey: string): Promise<string[]> {
		const folders: IMediaFireFolder[] = await this.getContent('folders', folderKey);
		return folders.map((folder) => `https://www.mediafire.com/folder/${folder.folderkey}/${encodeURIComponent(folder.name)}`);
	}

	// The API returns at most 100 items per chunk
	private async getContent<T extends keyof IFolderContent>(type: T, folderKey: string): Promise<IFolderContent[T]> {
		const items: IFolderContent[T][number][] = [];
		let chunk = 1;
		let hasMore = true;
		while (hasMore) {
			const params = this.generateSearchParams(type, folderKey, chunk).toString();
			const { response } = (await (await fetch(`${this.apiBaseUrl}?${params}`)).json()) as IFolderResponse;
			if (response.result === 'Error') throw new Error(response.message);
			items.push(...response.folder_content[type]);
			hasMore = response.folder_content.more_chunks === 'yes';
			chunk += 1;
		}
		return items as IFolderContent[T];
	}
}
