export const isNewerVersion = (version: string, currentVersion: string): boolean => {
	return version.localeCompare(currentVersion, 'en', { numeric: true }) > 0;
};
