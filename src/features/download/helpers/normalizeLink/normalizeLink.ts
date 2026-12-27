// Short domain of MediaFire, with the same paths as the main one
const shortDomainRegex = /^(?:https?:\/\/)?(?:www\.)?mfi\.re(?=[/?])/i;
const missingProtocolRegex = /^(?:www\.)?mediafire\.com(?=[/?])/i;

export const normalizeLink = (link: string): string => {
	return link.replace(shortDomainRegex, 'https://www.mediafire.com').replace(missingProtocolRegex, 'https://$&');
};
