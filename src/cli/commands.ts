import process from 'node:process';

import { Command } from 'commander';

import { i18n } from '@i18n/i18n';

import { download } from '@features/download';
import { removeOldBinary, upgrade } from '@features/upgrade';

import packageJson from '../../package.json' with { type: 'json' };

removeOldBinary(process.execPath);

const program = new Command();

program
	.name('mediafiredl')
	.description(i18n.__('app.description'))
	.version(packageJson.version)
	.argument('[links...]', i18n.__('arguments.links'))
	.option('-o, --output <path>', i18n.__('arguments.output'), './')
	.option('-m, --max-downloads <number>', i18n.__('arguments.maxDownloads'), '2')
	.option('-n, --connections <number>', i18n.__('arguments.connections'), '4')
	.option('-s, --max-speed <speed>', i18n.__('arguments.maxSpeed'))
	.option('-i, --input-file <path>', i18n.__('arguments.inputFile'))
	.option('-d, --details', i18n.__('arguments.details'), false)
	.option('--inspect', i18n.__('arguments.inspect'), false)
	.option('-H, --headers-file <path>', i18n.__('arguments.headersFile'))
	.option('--export-default-headers [path]', i18n.__('arguments.exportHeaders'))
	.option('-B, --buffer-size <number>', i18n.__('arguments.bufferSize'), '64')
	.option('--no-verify', i18n.__('arguments.noVerify'))
	.option('--beautify', i18n.__('arguments.beautify'), false)
	.action(download);

program.command('upgrade').description(i18n.__('upgrade.description')).action(upgrade);

program.addHelpText(
	'after',
	`
💬 ${i18n.__('messages.softwareUseful')} https://github.com/dapize/mediafiredl`,
);

program.parse();
