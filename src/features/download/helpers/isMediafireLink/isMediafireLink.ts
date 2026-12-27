// Checks the whole domain, as the links of the partial files are untrusted content
export const isMediafireLink = (link: string): boolean => /^https?:\/\/(?:[a-z0-9-]+\.)*mediafire\.com[/?]/i.test(link);
