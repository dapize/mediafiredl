// UTF-8 text that was read as Latin-1, e.g. "cafÃ©". Correct text is not valid UTF-8 when read this way
const fixEncoding = (text: string): string => {
	if (/[\u0100-\uFFFF]/.test(text)) return text;
	const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0));
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return text;
	}
};

export const smartDecode = <T>(text: T): T | string => {
	if (typeof text !== 'string') return text;

	return fixEncoding(text)
		.replace(/[\uFEFF\u200B\u00A0]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
};
