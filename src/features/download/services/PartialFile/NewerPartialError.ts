import path from 'node:path';

import { i18n } from '@i18n/i18n';

import { getProgramName } from '@shared/helpers/getProgramName';

import packageJson from '../../../../../package.json' with { type: 'json' };

export class NewerPartialError extends Error {
	constructor(partialPath: string, version: string) {
		const command = `${getProgramName()} upgrade`;
		super(i18n.__('errors.newerPartial', { fileName: path.basename(partialPath), version, currentVersion: packageJson.version, command }));
		this.name = 'NewerPartialError';
	}
}
