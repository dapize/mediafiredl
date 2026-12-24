import process from 'node:process';

import { intro, log, outro, S_BAR, spinner } from '@clack/prompts';
import chalk from 'chalk';

import { i18n } from '@i18n/i18n.ts';

import packageJson from '../../../package.json' with { type: 'json' };
import { type IReleaseAsset, UpgradeError, Upgrader } from './services/Upgrader/index.ts';
import { brandBlue, brandOrange } from './ui/brandColors/index.ts';
import { renderLogo } from './ui/renderLogo/index.ts';
import { renderUpgradeProgress } from './ui/renderUpgradeProgress/index.ts';
import { getReleaseAssetName } from './utils/getReleaseAssetName/index.ts';
import { isNewerVersion } from './utils/isNewerVersion/index.ts';
import { toMiB } from './utils/toMiB/index.ts';

const { version: currentVersion } = packageJson;

export const upgrade = async (): Promise<void> => {
	const upgrader = new Upgrader({ binaryPath: process.execPath, assetName: getReleaseAssetName() });
	const search = spinner({ styleFrame: brandBlue });
	const download = spinner({ styleFrame: brandOrange, indicator: 'timer' });
	const notUpgraded = i18n.__('upgrade.notUpgraded', { version: currentVersion });
	let activeSpinner: typeof search | null = null;
	let isFinished = false;

	// The spinners exit with the code 0 on Ctrl+C, so anything that ends before finishing is a cancellation
	process.once('exit', () => {
		if (isFinished) return;
		activeSpinner?.cancel(i18n.__('upgrade.cancelled'));
		outro(chalk.red(notUpgraded));
		upgrader.discard();
		process.exitCode = 130;
	});
	process.once('SIGINT', () => process.exit(130));

	const downloadBinary = async (asset: IReleaseAsset): Promise<void> => {
		const startTime = performance.now();
		activeSpinner = download;
		download.start(i18n.__('upgrade.downloading'));
		await upgrader.download(asset, (downloaded) => {
			download.message(renderUpgradeProgress(downloaded, asset.size, performance.now() - startTime));
		});
		download.stop(`${i18n.__('upgrade.downloaded')} ${chalk.dim(`${toMiB(asset.size)} MiB`)}`);
		activeSpinner = null;
	};

	console.log(`\n${renderLogo()}\n`);
	intro(chalk.bold(i18n.__('upgrade.title')));

	try {
		activeSpinner = search;
		search.start(i18n.__('upgrade.searching'));
		const { version, notesUrl, asset } = await upgrader.getLatestRelease();
		if (!isNewerVersion(version, currentVersion)) {
			search.stop(i18n.__('upgrade.upToDate', { version: chalk.green(currentVersion) }));
			outro(i18n.__('upgrade.nothingToDo'));
			isFinished = true;
			return;
		}
		search.stop(i18n.__('upgrade.newVersion', { current: chalk.dim(currentVersion), latest: chalk.green.bold(version) }));
		activeSpinner = null;

		upgrader.createNewBinary();
		await downloadBinary(asset);
		upgrader.verify(asset);
		log.step(`${i18n.__('upgrade.verified')} ${chalk.dim('SHA256')}`);
		upgrader.install();
		log.step(i18n.__('upgrade.replaced'));

		const done = `${chalk.green.bold(i18n.__('upgrade.done'))} ${i18n.__('upgrade.ready', { version })}`;
		outro(`${done}\n   ${chalk.dim(`${i18n.__('upgrade.releaseNotes')}:`)} ${brandBlue(notesUrl)}`);
	} catch (error) {
		const message = error instanceof Error ? error.message : i18n.__('errors.unknown');
		const hint = error instanceof UpgradeError ? error.hint : null;
		if (activeSpinner) {
			activeSpinner.cancel(message);
			if (hint) console.log(`${chalk.gray(S_BAR)}  ${hint}`);
		} else {
			log.error(hint ? `${message}\n${hint}` : message);
		}
		outro(chalk.red(notUpgraded));
		upgrader.discard();
		process.exitCode = 1;
	}
	isFinished = true;
};
