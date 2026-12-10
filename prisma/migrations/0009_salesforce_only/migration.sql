-- Salesforce-only accounts (client IDs starting SF-) have no Axonify name, so the name is stored with the account.
ALTER TABLE "SalesforceAccount" ADD COLUMN "clientName" TEXT;
