const quickKeyRegex = /mediafire\.com\/(?:(?:file|file_premium|view|download)\/|(?:download\.php)?\?)([a-z0-9]+)(?=[/?#&]|$)/i;

export const getQuickKey = (link: string): string | null => {
	return link.match(quickKeyRegex)?.[1] ?? null;
};
