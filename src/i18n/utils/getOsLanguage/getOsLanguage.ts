import process from 'node:process';

// Language of the environment variables, in their order of priority. Excludes the locales without a language, e.g. "C.UTF-8"
const getEnvLanguage = (): string | undefined => {
	const { LC_ALL, LC_MESSAGES, LANG } = process.env;
	return (LC_ALL || LC_MESSAGES || LANG)?.match(/^[a-z]{2,3}(?![a-z])/)?.[0];
};

// Uses the environment variables on Linux, as the locale of Bun is always "en-US" there
export const getOsLanguage = (): string => {
	const envLanguage = process.platform === 'linux' ? getEnvLanguage() : undefined;
	return envLanguage ?? Intl.DateTimeFormat().resolvedOptions().locale.split('-')[0];
};
