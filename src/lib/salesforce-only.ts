/**
 * Salesforce-only accounts: clients under contract that have no Axonify usage data on the platform (not in DataConnect,
 * or deliberately left out of the refresh). They have no Axonify tenant ID, so they get an ID of their own that starts
 * with SF-, such as SF-ALMARAI. They appear wherever contract data matters and never in health, usage or rankings.
 */
export const SF_ONLY_PREFIX = "SF-";

/** SF- then 1 to 30 capital letters, digits or hyphens, starting with a letter or digit. */
const SF_ONLY_ID = /^SF-[A-Z0-9][A-Z0-9-]{0,29}$/;

export const isSalesforceOnlyId = (id: string | null | undefined): boolean => !!id && id.startsWith(SF_ONLY_PREFIX);

/** Writes an ID the way it is stored: an sf-almarai typed in a sheet becomes SF-ALMARAI. Anything else is returned as it was. */
export const normalizeClientId = (id: string): string => (/^sf-/i.test(id) ? id.toUpperCase() : id);

export const validSalesforceOnlyId = (id: string): boolean => SF_ONLY_ID.test(id);
