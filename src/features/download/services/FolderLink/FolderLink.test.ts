import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import { FolderLink } from './FolderLink';

const exampleLinks = [
	'https://www.mediafire.com/folder/g7ngswqmdobu6/Pack+10',
	'https://www.mediafire.com/folder/oxl2bgt4qpudu/Mapas+de+Halo+CE',
	'https://www.mediafire.com/folder/xqub019s2e2l1/no_more_slimes',
];

globalThis.fetch = vi.fn() as Mock;

const hash = 'cbad2af572c1bc565fc397f2d3c8fe9b27475ebcc8bf66f8ae4e13d22dcab3cd';
const fileInfo = { fileName: 'file1.txt', size: 10, hash: { algorithm: 'sha256', value: hash } };

const mockFilesResponse = {
	response: {
		folder_content: {
			files: [
				{ links: { normal_download: 'https://download1.com/file1.txt' }, filename: 'file1.txt', size: '10', hash },
				{ links: { normal_download: 'https://download2.com/file2.jpg' } },
			],
		},
	},
};

const mockFoldersResponse = {
	response: {
		folder_content: {
			folders: [
				{ folderkey: 'abcd1234', name: 'SubFolder1' },
				{ folderkey: 'efgh5678', name: 'SubFolder2' },
			],
		},
	},
};

describe('FolderLink Class Tests', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('Should get the links and the information of the files When the folder contains files', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			json: vi.fn().mockResolvedValueOnce(mockFilesResponse),
		});

		const folderLink = new FolderLink(exampleLinks[0]);
		const result = await Array.fromAsync(folderLink['getFilesFromFolder']('g7ngswqmdobu6'));
		expect(result.flat()).toEqual([
			{ link: 'https://download1.com/file1.txt', info: fileInfo },
			{ link: 'https://download2.com/file2.jpg', info: null },
		]);
	});

	it('Should fetch folder links correctly When the folder contains subfolders', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			json: vi.fn().mockResolvedValueOnce(mockFoldersResponse),
		});

		const folderLink = new FolderLink(exampleLinks[1]);
		const result = await folderLink['getFoldersFromFolder']('oxl2bgt4qpudu');
		expect(result).toEqual([
			{ link: 'https://www.mediafire.com/folder/abcd1234/SubFolder1' },
			{ link: 'https://www.mediafire.com/folder/efgh5678/SubFolder2' },
		]);
	});

	it('Should get all links (files and folders) correctly When a folder contains both files and subfolders', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			json: vi.fn().mockResolvedValueOnce(mockFilesResponse),
		});
		(fetch as Mock).mockResolvedValueOnce({
			json: vi.fn().mockResolvedValueOnce(mockFoldersResponse),
		});

		const folderLink = new FolderLink(exampleLinks[2]);
		const result = await Array.fromAsync(folderLink.getItems());

		expect(result.flat()).toEqual([
			{ link: 'https://download1.com/file1.txt', info: fileInfo },
			{ link: 'https://download2.com/file2.jpg', info: null },
			{ link: 'https://www.mediafire.com/folder/abcd1234/SubFolder1' },
			{ link: 'https://www.mediafire.com/folder/efgh5678/SubFolder2' },
		]);

		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('Should request the files and the subfolders at the same time When it gets the content', async () => {
		const requests: string[] = [];
		const answer = async (url: string) => {
			requests.push(new URL(url).searchParams.get('content_type') as string);
			// Leaves both requests without an answer until the second one arrives
			await vi.waitUntil(() => requests.length === 2);
			return { json: async () => ({ response: { folder_content: { files: [], folders: [] } } }) };
		};
		(fetch as Mock).mockImplementationOnce(answer).mockImplementationOnce(answer);
		const result = await Array.fromAsync(new FolderLink(exampleLinks[0]).getItems());
		expect(result.flat()).toEqual([]);
		expect(requests).toEqual(['files', 'folders']);
	});

	it('Should get the folder name When the link folder is correct', () => {
		const folderLink = new FolderLink(exampleLinks[2]);
		const folderName = folderLink.getFolderName();
		expect(folderName).toEqual('no more slimes');
	});

	it('Should get the folder name by folder key When the link folder dont have folder name', () => {
		let folderLinkIncompleted: string | string[] = exampleLinks[2].split('/');
		folderLinkIncompleted.pop();
		const folderKey = folderLinkIncompleted[folderLinkIncompleted.length - 1];
		folderLinkIncompleted = folderLinkIncompleted.join('/');

		const folderLink = new FolderLink(folderLinkIncompleted as string);
		const folderName = folderLink.getFolderName();
		expect(folderName).toEqual(folderKey);
	});

	it('Should get the folder key When the url is correct', () => {
		const folderLink = new FolderLink(exampleLinks[2]);
		const folderKey = folderLink['getFolderKey']();
		expect(folderKey).toEqual('xqub019s2e2l1');
	});

	it('Should fail to get the folder key When the url is incorrect', () => {
		const folderLink = new FolderLink('https://www.mediafire.com/folder/no_more_slimes');
		expect(() => folderLink['getFolderKey']()).toThrowError(i18n.__('errors.gettingFolderKey'));
	});

	it('Should give the files of each chunk When the folder has more than 100', async () => {
		const file = { links: { normal_download: 'https://www.mediafire.com/file/a' } };
		(fetch as Mock)
			.mockResolvedValueOnce({ json: async () => ({ response: { folder_content: { files: Array(100).fill(file), more_chunks: 'yes' } } }) })
			.mockResolvedValueOnce({ json: async () => ({ response: { folder_content: { files: Array(50).fill(file), more_chunks: 'no' } } }) });

		const result = await Array.fromAsync(new FolderLink(exampleLinks[0])['getFilesFromFolder']('g7ngswqmdobu6'));

		expect(result.map((files) => files.length)).toEqual([100, 50]);
		expect((fetch as Mock).mock.calls[1][0]).toContain('chunk=2');
	});

	it('Should fail with the reason of the API When the folder does not exist', async () => {
		const message = 'Unknown or invalid FolderKey';
		const answer = { json: async () => ({ response: { result: 'Error', message } }) };
		(fetch as Mock).mockResolvedValueOnce(answer).mockResolvedValueOnce(answer);

		await expect(new FolderLink(exampleLinks[1]).getItems().next()).rejects.toThrow(message);
	});

	it('Should keep the subfolder name When it has special characters', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			json: async () => ({ response: { folder_content: { folders: [{ folderkey: 'abcd1234', name: '100% real' }] } } }),
		});

		const [{ link }] = await new FolderLink(exampleLinks[0])['getFoldersFromFolder']('g7ngswqmdobu6');
		expect(new FolderLink(link).getFolderName()).toBe('100% real');
	});

	it('Should not leave the output directory When the folder name is a path', () => {
		const folderLink = new FolderLink('https://www.mediafire.com/folder/abcd1234/..%2F..%2Foutside');
		expect(folderLink.getFolderName()).not.toMatch(/[\\/]/);
	});
});
