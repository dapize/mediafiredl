import { sanitizeFileName } from '../../utils/sanitizeFileName';
import { smartDecode } from '../../utils/smartDecode';
import { getLinkId } from '../getLinkId';

// Name after the key of the link, except for the final "/file" of the links without a name
const fileNameRegex = /^\/(?!file(?:[?#]|$))([^/?#]+)/;

const decode = (text: string): string => {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
};

// Name to show until MediaFire sends the real one, which can have spaces instead of underscores
export const getLinkFileName = (link: string): string => {
	const id = getLinkId(link);
	const [, name = ''] = link.slice(link.indexOf(id) + id.length).match(fileNameRegex) ?? [];
	// Double decoding of the symbols that MediaFire encodes twice, e.g. "(" as "%2528"
	return sanitizeFileName(smartDecode(decode(decode(name.replaceAll('+', ' '))))) || id;
};
