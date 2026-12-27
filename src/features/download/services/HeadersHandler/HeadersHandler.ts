import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { isCancel, select, updateSettings } from '@clack/prompts';
import chalk from 'chalk';

import { i18n } from '@i18n/i18n';

import { downloadHeaders, type IHeaders } from '../../helpers/headers';

const parseJSON = (content: string): IHeaders => {
	try {
		const parsed = JSON.parse(content);

		if (typeof parsed !== 'object' || Array.isArray(parsed)) {
			throw new Error(i18n.__('errors.jsonParsedInvalid'));
		}

		const headers: IHeaders = {};
		for (const [key, value] of Object.entries(parsed)) {
			headers[key] = String(value);
		}

		return headers;
	} catch (error) {
		throw new Error(`${i18n.__('errors.jsonFormatInvalid')}: ${error instanceof Error ? error.message : error}`, { cause: error });
	}
};

const parseHTTPRaw = (content: string): IHeaders => {
	const headers: IHeaders = {};
	const lines = content.split('\n');

	for (const line of lines) {
		const trimmedLine = line.trim();

		if (!trimmedLine || trimmedLine.startsWith('#')) {
			continue;
		}

		const colonIndex = trimmedLine.indexOf(':');
		if (colonIndex === -1) {
			console.warn(`${i18n.__('warnings.headerLineInvalid')}: ${trimmedLine}`);
			continue;
		}

		const key = trimmedLine.slice(0, colonIndex).trim();
		const value = trimmedLine.slice(colonIndex + 1).trim();

		if (key && value) {
			headers[key] = value;
		}
	}

	return headers;
};

const parseFile = (filePath: string): IHeaders => {
	if (!fs.existsSync(filePath)) {
		throw new Error(`${i18n.__('errors.notFoundHeadersFile')}: ${filePath}`);
	}

	const content = fs.readFileSync(filePath, 'utf-8').trim();
	const ext = path.extname(filePath).toLowerCase();

	if (ext === '.json' || content.startsWith('{')) {
		return parseJSON(content);
	}

	return parseHTTPRaw(content);
};

const validateCriticalHeaders = (headers: IHeaders): string[] => {
	const warnings: string[] = [];
	const normalizedHeaders = new Headers(headers);
	const acceptEncoding = normalizedHeaders.get('Accept-Encoding');

	if (!acceptEncoding) {
		warnings.push(i18n.__('warnings.acceptEncodingMissing'));
	} else if (!acceptEncoding.includes('identity')) {
		warnings.push(
			i18n.__('warnings.acceptEncodingInvalid', {
				valueHeader: acceptEncoding,
			}),
		);
	}

	if (!normalizedHeaders.has('User-Agent')) {
		warnings.push(i18n.__('warnings.userAgentMissing'));
	}

	return warnings;
};

const mergeWithDefaults = (customHeaders: IHeaders): IHeaders => {
	const customNames = new Set(Object.keys(customHeaders).map((name) => name.toLowerCase()));
	const defaults = Object.entries(downloadHeaders).filter(([name]) => !customNames.has(name.toLowerCase()));
	return {
		...Object.fromEntries(defaults),
		...customHeaders,
	};
};

const askConfirmation = async (message: string): Promise<boolean> => {
	// Makes Ctrl+D cancel the question, as by default it closes the program without a message and with the cursor hidden
	updateSettings({ aliases: { '\x04': 'cancel' } });
	const answer = await select({
		message: chalk.cyan(message),
		options: [
			{ label: i18n.__('answers.no'), value: false },
			{ label: i18n.__('answers.yes'), value: true },
		],
	});
	// Separates the cancellation from the answers, as it is a symbol that would count as a "yes"
	if (isCancel(answer)) {
		console.log(`\n${i18n.__('messages.operationCancelled')}`);
		process.exit(0);
	}
	return answer;
};

const exportDefaultHeaders = async (outputPath?: string) => {
	const defaultPath = outputPath || './headers.txt';
	const resolvedPath = path.resolve(defaultPath);

	if (fs.existsSync(resolvedPath)) {
		const overwrite = await askConfirmation(`${i18n.__('prompts.fileExists')}: ${resolvedPath}`);
		if (!overwrite) {
			console.log(i18n.__('messages.exportCancelled'));
			process.exit(0);
		}
	}

	const content = Object.entries(downloadHeaders)
		.map(([key, value]) => `${key}: ${value}`)
		.join('\n');
	fs.writeFileSync(resolvedPath, content, 'utf-8');

	console.log(`${chalk.green(i18n.__('messages.headersExportedTo'))}: ${resolvedPath}`);
	console.log(`${chalk.cyan(`${i18n.__('messages.exportedHeaders')}`)}: -H ${path.basename(resolvedPath)}`);
	process.exit(0);
};

const buildCustomHeaders = async (headersFilePath: string): Promise<IHeaders> => {
	try {
		const parsedHeaders = parseFile(headersFilePath);
		const warnings = validateCriticalHeaders(parsedHeaders);

		if (warnings.length) {
			console.log(chalk.yellow(`\n⚠️  ${i18n.__('warnings.titleWarnings')}:`));
			warnings.forEach((warning) => {
				console.log(chalk.yellow(`   ${warning}`));
			});
			console.log();
			const confirmed = await askConfirmation(i18n.__('prompts.despiteWarnings'));

			if (!confirmed) {
				process.exit(0);
			}
		}

		console.clear();
		return mergeWithDefaults(parsedHeaders);
	} catch (error) {
		throw new Error(`${i18n.__('errors.failedLoadHeaders')}: ${error instanceof Error ? error.message : error}`, { cause: error });
	}
};

export const HeadersHandler = {
	exportDefaultHeaders,
	buildCustomHeaders,
} as const;
