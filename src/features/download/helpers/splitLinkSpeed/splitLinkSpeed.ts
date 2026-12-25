import { partialExtension } from '../partialFormat';

const partialPathRegex = new RegExp(`^.+\\${partialExtension}(?=\\s|$)`, 'i');

// Ends the link at its first space, except for the path of a partial file, which can have spaces and ends at its extension
export const splitLinkSpeed = (entry: string): { link: string; speed: string } => {
	const text = entry.trim();
	const link = text.match(partialPathRegex)?.[0] ?? text.split(/\s/, 1)[0];
	return { link, speed: text.slice(link.length).trim() };
};
