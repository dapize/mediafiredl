// The partial files can come from other people, so their links are not reliable
export const isMediafireLink = (link: string): boolean => /^https?:\/\/(?:[a-z0-9-]+\.)*mediafire\.com\//i.test(link);
