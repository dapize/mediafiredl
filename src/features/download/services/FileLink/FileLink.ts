import path from 'node:path';

import { i18n } from '@i18n/i18n';

import { getQuickKey } from '../../helpers/getQuickKey';
import { scrapingHeaders } from '../../helpers/headers';
import { mediafireFetch } from '../../helpers/mediafireFetch';
import { type IFileInfo, parseFileInfo } from '../../helpers/parseFileInfo';
import { convertToBytes } from '../../utils/convertToBytes';
import { decodeHtml } from '../../utils/decodeHtml';
import { getRandomUserAgent } from '../../utils/getRandomUserAgent';
import { isCloudflareChallenge } from '../../utils/isCloudflareChallenge';
import { sanitizeFileName } from '../../utils/sanitizeFileName';
import { smartDecode } from '../../utils/smartDecode';
import type { IFileInfoResponse, ILinkDetails } from './FileLink.types';

// Keeps the data from the page and the API of a file, to avoid repeating the requests when it is needed several times
export class FileLink {
	private static readonly maxRedirects = 10;

	private apiUrl: string;
	private apiTimeout: number;
	private rawLink: string;
	private pageLink: string;
	private redirects: number;
	private details: Promise<ILinkDetails | null> | null;
	private info: Promise<IFileInfo | null> | null;

	constructor(link: string) {
		this.apiUrl = 'https://www.mediafire.com/api/1.5/file/get_info.php';
		this.apiTimeout = 10_000;
		this.rawLink = link;
		this.pageLink = link;
		this.redirects = 0;
		this.details = null;
		this.info = null;
	}

	// Details from the page of the file, or null when the file does not exist
	public getDetails(): Promise<ILinkDetails | null> {
		this.details ??= this.openPage();
		return this.details;
	}

	// Info of the file from the API, which does not include the direct link. It is optional: any failure results in null
	public async getFileInfo(): Promise<IFileInfo | null> {
		// Key of the link or, when it has none, of the page it redirects to
		const quickKey = getQuickKey(this.pageLink);
		if (!quickKey) return null;
		this.info ??= this.requestInfo(quickKey);
		return await this.info;
	}

	public async getExactSize({ url, size }: ILinkDetails): Promise<number> {
		const response = await fetch(url, { method: 'HEAD' });
		return Number(response.headers.get('Content-Length')) || size;
	}

	private async requestInfo(quickKey: string): Promise<IFileInfo | null> {
		try {
			const params = new URLSearchParams({ quick_key: quickKey, response_format: 'json' });
			const apiResponse = await mediafireFetch(`${this.apiUrl}?${params}`, { signal: AbortSignal.timeout(this.apiTimeout) });
			const { response } = (await apiResponse.json()) as IFileInfoResponse;
			return parseFileInfo(response.file_info ?? {});
		} catch (_err) {
			return null;
		}
	}

	private async openPage(retryCount = 0): Promise<ILinkDetails | null> {
		const response = await mediafireFetch(this.pageLink, {
			headers: { ...scrapingHeaders, 'User-Agent': getRandomUserAgent() },
			redirect: 'manual',
		});
		if (isCloudflareChallenge(response)) throw new Error(`${i18n.__('errors.cloudflareBlocked')}: ${this.rawLink}`);
		if (response.status >= 400) return null;
		if (response.status >= 300) return await this.followRedirect(response.headers.get('location'));

		const details = this.parsePage(await response.text());
		if (details.url !== '#') return details;
		// Retries the new design of the page, which can have "#" as the direct link
		if (retryCount >= 2) throw this.createDetailsError();
		return await this.openPage(retryCount + 1);
	}

	private async followRedirect(location: string | null): Promise<ILinkDetails | null> {
		if (!location || location.includes('/error.php')) return null;
		const target = new URL(location, this.pageLink);
		if (target.hostname !== 'www.mediafire.com') return await this.getPremiumDetails(target.href);
		// Follows the redirects to the page of the file, e.g. from the links without "www" or in the old format
		this.redirects += 1;
		if (this.redirects > FileLink.maxRedirects) throw this.createDetailsError();
		this.pageLink = target.href;
		return await this.openPage();
	}

	private parsePage(html: string): ILinkDetails {
		const buttonLink = html.match(/<a[^>]*aria-label="Download file"[^>]*href="([^"]+)"/)?.[1];
		const scrambledLink = html.match(/<a[^>]*aria-label="Download file"[^>]*data-scrambled-url="([^"]+)"/)?.[1];
		const url = buttonLink?.includes('javascript:') ? scrambledLink && atob(scrambledLink) : buttonLink;
		const fileName = html.match(/<div[^>]*class="dl-btn-label"[^>]*title="([^"]+)"/)?.[1];
		const size = html.match(/Download \(([\d.]+\s?[KMGT]?[B])\)/)?.[1];
		if (!url || !fileName || !size) throw this.createDetailsError();
		return { url, fileName: sanitizeFileName(smartDecode(decodeHtml(fileName))), size: convertToBytes(size) };
	}

	private createDetailsError(): Error {
		return new Error(`${i18n.__('errors.extractDetails')}: ${this.rawLink}`);
	}

	private async getPremiumDetails(url: string): Promise<ILinkDetails> {
		const response = await fetch(url, { method: 'HEAD' });
		if (!response.ok) {
			throw new Error(i18n.__('errors.fetchPureLink', { statusText: response.statusText }));
		}

		const contentDisposition = response.headers.get('Content-Disposition') as string;
		const fileNameMatch = contentDisposition.match(/filename="([^"]+)"/);
		const fileName = fileNameMatch ? fileNameMatch[1] : decodeURIComponent(path.basename(url));
		const contentLength = response.headers.get('Content-Length');

		return {
			url,
			fileName: sanitizeFileName(smartDecode(fileName)),
			size: Number(contentLength),
		};
	}
}
