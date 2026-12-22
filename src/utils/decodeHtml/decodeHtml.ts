const htmlEntities: Record<string, string> = {
	'&amp;': '&',
	'&lt;': '<',
	'&gt;': '>',
	'&quot;': '"',
	'&#39;': "'",
	'&#039;': "'",
};

export const decodeHtml = (text: string): string => {
	return text.replace(/&(?:amp|lt|gt|quot|#0?39);/g, (entity) => htmlEntities[entity]);
};
