import { describe, expect, it } from 'vitest';

import { decodeHtml } from './decodeHtml.ts';

describe('decodeHtml Utility Function', () => {
	it('Should decode the entities When the text has them', () => {
		expect(decodeHtml('Jman &amp; Killa P')).toBe('Jman & Killa P');
		expect(decodeHtml('Don&#039;t &#39;stop&#39;')).toBe("Don't 'stop'");
		expect(decodeHtml('&lt;b&gt; &quot;hi&quot;')).toBe('<b> "hi"');
	});

	it('Should return the same text When it has no entities', () => {
		expect(decodeHtml('Rock & Roll.zip')).toBe('Rock & Roll.zip');
	});
});
