import EnTranslation from './locales/en.json' with { type: 'json' };
import EsTranslation from './locales/es.json' with { type: 'json' };
import { createTranslator } from './utils/createTranslator';
import { getOsLanguage } from './utils/getOsLanguage';

// Spanish is the default language, also for the systems in other languages
const translation: typeof EsTranslation = getOsLanguage() === 'en' ? EnTranslation : EsTranslation;
const i18n = createTranslator(translation);

export { EnTranslation, EsTranslation, i18n };
