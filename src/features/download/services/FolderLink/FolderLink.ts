import { i18n } from '@i18n/i18n';

import { parseFileInfo } from '../../helpers/parseFileInfo';
import { sanitizeFileName } from '../../utils/sanitizeFileName';
import type { RequestLimiter } from '../RequestLimiter';
import type { IFolderContent, IFolderCounts, IFolderItem, IFolderResponse, IMediaFireFolder } from './FolderLink.types';

export class FolderLink {
	private static readonly maxRetries = 5;
	private static readonly retryDelay = 3000;

	private apiBaseUrl: string;
	private link: string;
	private requestLimiter: RequestLimiter;
	private counts?: IFolderCounts;

	constructor(link: string, requestLimiter: RequestLimiter, counts?: IFolderCounts) {
		this.link = link;
		this.requestLimiter = requestLimiter;
		this.counts = counts;
		this.apiBaseUrl = 'https://www.mediafire.com/api/1.4/folder/get_content.php';
	}

	// Gives the first files without waiting for the rest, as the API returns up to 100 in each request
	public async *getItems(): AsyncGenerator<IFolderItem[], void> {
		const folderKey = this.getFolderKey();
		const files = this.getFilesFromFolder(folderKey);
		const [firstFiles, folders] = await Promise.all([files.next(), this.getFoldersFromFolder(folderKey)]);
		if (firstFiles.value) yield firstFiles.value;
		yield* files;
		yield folders;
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

	private async *getFilesFromFolder(folderKey: string): AsyncGenerator<IFolderItem[], void> {
		for await (const files of this.getContent('files', folderKey)) {
			yield files.map((file) => ({ link: decodeURI(file.links.normal_download), info: parseFileInfo(file) }));
		}
	}

	private async getFoldersFromFolder(folderKey: string): Promise<IFolderItem[]> {
		const folders: IMediaFireFolder[] = [];
		for await (const chunk of this.getContent('folders', folderKey)) folders.push(...chunk);
		return folders.map((folder) => ({
			link: `https://www.mediafire.com/folder/${folder.folderkey}/${encodeURIComponent(folder.name)}`,
			counts: { files: Number(folder.file_count), folders: Number(folder.folder_count) },
		}));
	}

	private async *getContent<T extends keyof IFolderContent>(type: T, folderKey: string): AsyncGenerator<IFolderContent[T], void> {
		if (this.counts?.[type] === 0) return;
		let chunk = 1;
		let hasMore = true;
		while (hasMore) {
			const { response } = await this.request(this.generateSearchParams(type, folderKey, chunk));
			if (response.result === 'Error') throw new Error(response.message);
			yield response.folder_content[type];
			hasMore = response.folder_content.more_chunks === 'yes';
			chunk += 1;
		}
	}

	// Repeats the requests that MediaFire rejects for being too many, as its limit also counts the ones of the previous commands
	private async request(params: URLSearchParams): Promise<IFolderResponse> {
		for (let retries = 0; ; retries++) {
			await this.requestLimiter.take();
			const response = await fetch(`${this.apiBaseUrl}?${params}`);
			if (response.status !== 429) return (await response.json()) as IFolderResponse;
			await response.body?.cancel();
			if (retries === FolderLink.maxRetries) throw new Error(i18n.__('errors.tooManyRequests'));
			this.requestLimiter.pause(FolderLink.retryDelay);
		}
	}
}
