-- Assigned paths per client (a snapshot of the latest refresh), filled by the sync from the clientPaths query.
CREATE TABLE "SyncClientPath" (
    "clientId" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "programName" TEXT NOT NULL,
    "programStatus" TEXT,
    "startDate" TEXT,
    "endDate" TEXT,
    "assignedUsers" INTEGER NOT NULL DEFAULT 0,
    "notStarted" INTEGER NOT NULL DEFAULT 0,
    "inProgress" INTEGER NOT NULL DEFAULT 0,
    "completed" INTEGER NOT NULL DEFAULT 0,
    "avgProgress" DOUBLE PRECISION,
    "avgDaysToComplete" DOUBLE PRECISION,

    CONSTRAINT "SyncClientPath_pkey" PRIMARY KEY ("clientId", "programId")
);

-- Milestones per client per month of their due date, filled by the sync from the clientMilestones query.
CREATE TABLE "SyncClientMilestone" (
    "clientId" TEXT NOT NULL,
    "milestoneId" TEXT NOT NULL,
    "milestone" TEXT NOT NULL,
    "program" TEXT NOT NULL DEFAULT '',
    "daysAllowed" INTEGER,
    "month" TEXT NOT NULL,
    "onTime" INTEGER NOT NULL DEFAULT 0,
    "late" INTEGER NOT NULL DEFAULT 0,
    "notCompleted" INTEGER NOT NULL DEFAULT 0,
    "legacy" INTEGER NOT NULL DEFAULT 0,
    "onTimeDays" INTEGER NOT NULL DEFAULT 0,
    "lateDays" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SyncClientMilestone_pkey" PRIMARY KEY ("clientId", "milestoneId", "month")
);
