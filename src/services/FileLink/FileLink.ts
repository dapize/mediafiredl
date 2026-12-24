import path from 'node:path';

import { i18n } from '@i18n/i18n.ts';

import { sanitizeFileName } from '@helpers/sanitizeFileName.ts';

import { convertToBytes } from '@utils/convertToBytes/index.ts';
import { decodeHtml } from '@utils/decodeHtml/index.ts';
import { getHashAlgorithm } from '@utils/getHashAlgorithm/index.ts';
import { getQuickKey } from '@utils/getQuickKey/index.ts';
import { getRandomUserAgent } from '@utils/getRandomUserAgent/index.ts';
import { scrapingHeaders } from '@utils/headers/index.ts';
import { isCloudflareChallenge } from '@utils/isCloudflareChallenge/index.ts';
import { mediafireFetch } from '@utils/mediafireFetch/index.ts';
import { smartDecode } from '@utils/smartDecode/index.ts';

import type { IFileHash, IFileInfo, IFileInfoResponse, ILinkDetails } from './FileLink.types.ts';

export class FileLink {
	private apiUrl: string;
	private apiTimeout: number;
	private rawLink: string;
	private directLink: string | null;
	private isPremium: boolean;

	constructor(link: string) {
		this.apiUrl = 'https://www.mediafire.com/api/1.5/file/get_info.php';
		this.apiTimeout = 10_000;
		this.rawLink = link;
		this.directLink = null;
		this.isPremium = false;
	}

	public async isAvailable(): Promise<boolean> {
		const response = await mediafireFetch(this.rawLink, {
			method: 'HEAD',
			redirect: 'manual',
		});
		this.checkIfBlocked(response);
		const status = response.status;

		if (status >= 400) {
			return false;
		}

		if (status === 301 || status === 302) {
			const location = response.headers.get('location');
			if (!location) {
				return false;
			}
			if (location.includes('/error.php')) {
				return false;
			}
			// Links without "www" or in the old format redirect to the file page, not to the file itself
			const target = new URL(location, this.rawLink);
			if (target.hostname === 'www.mediafire.com') {
				this.rawLink = target.href;
				return await this.isAvailable();
			}
			this.isPremium = true;
			this.directLink = target.href;
		}

		return true;
	}

	public async getDetails(): Promise<ILinkDetails> {
		if (this.isPremium) {
			return await this.extractDetailsFromPremiumLink();
		}
		return await this.extractDetailsFromNoPremiumLink();
	}

	// Optional information: any failure of the API results in null values
	public async getFileInfo(): Promise<IFileInfo> {
		const quickKey = getQuickKey(this.rawLink);
		if (!quickKey) return { hash: null, size: null };

		try {
			const params = new URLSearchParams({ quick_key: quickKey, response_format: 'json' });
			const apiResponse = await mediafireFetch(`${this.apiUrl}?${params}`, { signal: AbortSignal.timeout(this.apiTimeout) });
			const { response } = (await apiResponse.json()) as IFileInfoResponse;
			const size = Number.parseInt(response.file_info?.size ?? '', 10);
			return {
				hash: this.parseHash(response.file_info?.hash ?? ''),
				size: Number.isNaN(size) ? null : size,
			};
		} catch (_err) {
			return { hash: null, size: null };
		}
	}

	private checkIfBlocked(response: Response): void {
		if (isCloudflareChallenge(response)) {
			throw new Error(`${i18n.__('errors.cloudflareBlocked')}: ${this.rawLink}`);
		}
	}

	private parseHash(value: string): IFileHash | null {
		const algorithm = getHashAlgorithm(value);
		return algorithm && { algorithm, value: value.toLowerCase() };
	}

	private async extractDetailsFromNoPremiumLink(retryCount = 0): Promise<ILinkDetails> {
		const rawLink = this.rawLink;
		const response = await mediafireFetch(rawLink, {
			headers: { ...scrapingHeaders, 'User-Agent': getRandomUserAgent() },
		});
		this.checkIfBlocked(response);
		const html = await response.text();

		let directLinkMatch = html.match(/<a[^>]*aria-label="Download file"[^>]*href="([^"]+)"/);
		if (!directLinkMatch) {
			throw new Error(`${i18n.__('errors.extractDetails')}: ${rawLink}`);
		}

		let pureLink = directLinkMatch[1];
		if (pureLink.includes('javascript:')) {
			directLinkMatch = html.match(/<a[^>]*aria-label="Download file"[^>]*data-scrambled-url="([^"]+)"/);
			if (!directLinkMatch) {
				throw new Error(`${i18n.__('errors.extractDetails')}: ${rawLink}`);
			}
			pureLink = atob(directLinkMatch[1]);
		}

		const fileNameMatch = html.match(/<div[^>]*class="dl-btn-label"[^>]*title="([^"]+)"/);
		const fileSizeMatch = html.match(/Download \(([\d.]+\s?[KMGT]?[B])\)/);

		if (!directLinkMatch || !fileNameMatch || !fileSizeMatch) {
			throw new Error(`${i18n.__('errors.extractDetails')}: ${rawLink}`);
		}

		// fallback logic for new download page UI
		if (pureLink === '#') {
			const retryNumber = retryCount + 1;
			if (retryNumber >= 3) {
				throw new Error(`${i18n.__('errors.extractDetails')}: ${rawLink}`);
			}
			return await this.extractDetailsFromNoPremiumLink(retryNumber);
		}

		const data = {
			url: pureLink,
			fileName: sanitizeFileName(smartDecode(decodeHtml(fileNameMatch[1]))),
			size: convertToBytes(fileSizeMatch[1]),
		};

		return data;
	}

	private async extractDetailsFromPremiumLink(): Promise<ILinkDetails> {
		const pureLink = this.directLink as string;
		const response = await fetch(pureLink, { method: 'HEAD' });
		if (!response.ok) {
			throw new Error(i18n.__('errors.fetchPureLink', { statusText: response.statusText }));
		}

		const contentDisposition = response.headers.get('Content-Disposition') as string;
		const fileNameMatch = contentDisposition.match(/filename="([^"]+)"/);
		const fileName = fileNameMatch ? fileNameMatch[1] : decodeURIComponent(path.basename(pureLink));
		const contentLength = response.headers.get('Content-Length');

		return {
			url: pureLink,
			fileName: sanitizeFileName(smartDecode(fileName)),
			size: Number(contentLength),
		};
	}
}
