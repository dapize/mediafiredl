import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import chalk from 'chalk';

import { i18n } from '@i18n/i18n';

import { getProgramName } from '@shared/helpers/getProgramName';

import { replaceBinary } from '../../utils/replaceBinary';
import { UpgradeError } from './UpgradeError';
import type { IGithubRelease, IRelease, IReleaseAsset, IUpgraderConfig } from './Upgrader.types';

export class Upgrader {
	private static readonly latestReleaseApi = 'https://api.github.com/repos/dapize/mediafiredl/releases/latest';
	private static readonly releasesPage = 'https://github.com/dapize/mediafiredl/releases/latest';

	private binaryPath: string;
	private newBinaryPath: string;
	private assetName: string | null;
	private downloadedDigest: string;

	constructor(config: IUpgraderConfig) {
		this.binaryPath = config.binaryPath;
		this.newBinaryPath = `${config.binaryPath}.new`;
		this.assetName = config.assetName;
		this.downloadedDigest = '';
	}

	public async getLatestRelease(): Promise<IRelease> {
		if (!this.assetName) throw this.notOfficialError();

		const response = await this.request(Upgrader.latestReleaseApi, { signal: AbortSignal.timeout(30_000) });
		const release = (await response.json()) as IGithubRelease;
		const asset = release.assets.find(({ name }) => name === this.assetName);
		if (!asset) throw this.notOfficialError();

		return {
			version: release.tag_name.replace(/^v/, ''),
			notesUrl: release.html_url,
			asset: { url: asset.browser_download_url, size: asset.size, digest: asset.digest },
		};
	}

	// Creates the empty file of the new binary, to know if the folder is writable before downloading it
	public createNewBinary(): void {
		try {
			fs.writeFileSync(this.newBinaryPath, '', { mode: 0o755 });
		} catch (_err) {
			throw new UpgradeError(
				i18n.__('errors.noWritePermission', { folder: chalk.bold(path.dirname(this.binaryPath)) }),
				process.platform === 'win32'
					? i18n.__('hints.useAdmin')
					: `${chalk.dim(i18n.__('hints.tryWith'))} sudo ${getProgramName()} upgrade`,
			);
		}
	}

	public async download({ url }: IReleaseAsset, onProgress: (downloaded: number) => void): Promise<void> {
		const response = await this.request(url);
		if (!response.body) throw new Error(`${i18n.__('errors.emptyResponse')}: ${url}`);

		const hasher = createHash('sha256');
		let downloaded = 0;
		const progress = new Transform({
			transform(chunk, _, cb) {
				downloaded += chunk.length;
				hasher.update(chunk);
				onProgress(downloaded);
				cb(null, chunk);
			},
		});

		await pipeline(response.body, progress, fs.createWriteStream(this.newBinaryPath)).catch((error: NodeJS.ErrnoException) => {
			// Message instead of the code for the timeouts, whose code is only a number
			const reason = typeof error.code === 'string' ? error.code : error.message;
			throw new UpgradeError(i18n.__('errors.interruptedUpgrade', { reason }), this.tryAgainHint());
		});
		this.downloadedDigest = `sha256:${hasher.digest('hex')}`;
	}

	public verify({ digest }: IReleaseAsset): void {
		if (this.downloadedDigest === digest) return;
		throw new UpgradeError(i18n.__('errors.corruptedUpgrade'), this.tryAgainHint());
	}

	public install(): void {
		replaceBinary(this.binaryPath, this.newBinaryPath);
	}

	public discard(): void {
		fs.rmSync(this.newBinaryPath, { force: true });
	}

	private async request(url: string, options?: RequestInit): Promise<Response> {
		const response = await fetch(url, options).catch((error: Error) => {
			throw new UpgradeError(i18n.__('errors.githubConnection'), error.message);
		});
		if (response.ok) return response;

		if (response.headers.get('x-ratelimit-remaining') === '0') {
			const resetTime = new Date(Number(response.headers.get('x-ratelimit-reset')) * 1000);
			const time = resetTime.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
			throw new UpgradeError(i18n.__('errors.githubRateLimit'), i18n.__('hints.tryAgainAt', { time }));
		}
		const status = `${response.status} ${response.statusText}`.trim();
		throw new UpgradeError(i18n.__('errors.githubStatus', { status }), this.tryAgainHint());
	}

	private tryAgainHint(): string {
		return `${chalk.dim(i18n.__('hints.tryAgain'))} ${getProgramName()} upgrade`;
	}

	private notOfficialError(): UpgradeError {
		const hint = `${chalk.dim(i18n.__('hints.downloadIt'))} ${Upgrader.releasesPage}`;
		return new UpgradeError(i18n.__('errors.notOfficialBinary'), hint);
	}
}
