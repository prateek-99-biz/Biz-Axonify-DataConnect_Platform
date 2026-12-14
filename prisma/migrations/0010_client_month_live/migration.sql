-- Monthly registered, retained and session counts plus the knowledge snapshot, so Client 360 can show the last 30 days
-- (the current month) and compare it with the month before.
ALTER TABLE "SyncClientMonth" ADD COLUMN "registeredUsers" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SyncClientMonth" ADD COLUMN "retainedUsers" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SyncClientMonth" ADD COLUMN "sessions" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SyncClientMonth" ADD COLUMN "knowledgeLearners" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SyncClientMonth" ADD COLUMN "avgKnowledge" DOUBLE PRECISION;
