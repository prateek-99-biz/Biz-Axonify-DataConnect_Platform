/**
 * Integration interfaces. UI and services depend only on these ports; adapters
 * (mock | bigquery | salesforce) implement them. Every response carries its
 * provenance so the UI can label mock data and explain unavailable sources.
 */

export type SourceKind = "mock" | "bigquery" | "synced" | "salesforce";

export type Result<T> =
  | { status: "ok"; data: T; source: SourceKind; asOf: string }
  | { status: "unavailable"; reason: string; source: SourceKind };

/** Commercial facts about a client from Salesforce. Dates are written YYYY-MM-DD. */
export interface ClientCommercial {
  licenses: number | null;
  licenseValue: number | null;
  currency: string;
  region: string | null;
  contractStart: string | null;
  renewalDate: string | null;
}

export interface ClientSummary {
  /** Unified client key (ClientMapping.id). */
  id: string;
  name: string;
  industry: string;
  csmEmail: string;
  csmName: string;
  axonifyTenantId: string | null;
  salesforceAccountId: string | null;
  /** Present once the client's row has been loaded from the Salesforce CSV. */
  commercial?: ClientCommercial | null;
  /**
   * A Salesforce-only account (ID starting SF-): contract data, no Axonify usage. Never part of the analytics client
   * list; the commercial pages add these accounts themselves, so no usage score can include them.
   */
  salesforceOnly?: boolean;
}

/** One row per client per calendar quarter (target shape of the reporting table). */
export interface ClientPeriodRow {
  clientId: string;
  /** e.g. 2026-Q3 */
  period: string;
  registeredUsers: number;
  activeUsers: number;
  /** Active users with at least one training session in the period (numerator of participation). */
  trainingUsers: number;
  /** Learners that have knowledge scores (weight for averaging avgKnowledge across clients). */
  knowledgeLearners: number;
  /** Average current knowledge, 0-1 (values above 1 are treated as percentages). Null when no learner has a score. */
  avgKnowledge: number | null;
  /** Users active in this quarter that were also active in the previous quarter. */
  retainedUsers: number;
  /** Active users in the previous quarter (denominator for retention). */
  previousActiveUsers: number;
  sessions: number;
  featuresAvailable: number;
  featuresUsed: number;
  /**
   * Active and training users of each month in the quarter, added up (each month's distinct users). Participation uses
   * these when present, as Axonify's Participation report does: the monthly share, not anyone who trained once in the
   * quarter. Filled when the period rows are read, from the monthly rows; absent outside the monthly window.
   */
  monthActiveSum?: number;
  monthTrainingSum?: number;
  /** Logged-in users of each month, added up the same way: Axonify's Average Participation (logged in ÷ active). */
  monthLoggedInSum?: number;
}

/**
 * One row per client per calendar month: how many people used each Axonify feature, and Max (AI assistant) activity.
 * User counts are distinct users in that month. Months are written YYYY-MM.
 */
export interface ClientMonthRow {
  clientId: string;
  month: string;
  /** Distinct users with an active account (Axonify "Employees"). Denominator for every share on the feature pages. */
  activeUsers: number;
  /** Active users with at least one session in the month (Axonify "Logged in"). */
  loggedInUsers: number;
  trainingUsers: number;
  /** Total seconds spent in the platform. */
  learningSeconds: number;
  /** Questions asked to Max, the people who asked them, questions whose answer cited the client's own content, and feedback. */
  maxQueries: number;
  maxUsers: number;
  maxGrounded: number;
  maxRated: number;
  maxNegative: number;
  gameUsers: number;
  gamesPlayed: number;
  rewardUsers: number;
  recognitionsSent: number;
  recognitionUsers: number;
  broadcastsSent: number;
  commsReachUsers: number;
  commsResponseUsers: number;
  chatMessages: number;
  chatUsers: number;
  communityUsers: number;
  discoverUsers: number;
  tasksCompleted: number;
  taskUsers: number;
  formsSubmitted: number;
  formUsers: number;
  eventAttendees: number;
  /**
   * Active, logged-in and training users among users in active training programs only: AdminZone's default
   * Participation view ("Users in Active Training Programs"). The fields above are its "All Users" view. Absent or 0
   * when the month has no team-level data.
   */
  programActiveUsers?: number;
  programLoggedInUsers?: number;
  programTrainingUsers?: number;
  /**
   * For Client 360's month view (see monthPeriodRows). Registered = on the books at the month's end (not deleted by then);
   * retained = active this month and the month before; sessions = sessions in the month's 30-day window. Knowledge is
   * Axonify's current snapshot, so only the month it was captured in has it (kept for that month on later refreshes).
   */
  registeredUsers?: number;
  retainedUsers?: number;
  sessions?: number;
  knowledgeLearners?: number;
  avgKnowledge?: number | null;
}

export interface TeamNode {
  id: string;
  name: string;
  parentId: string | null;
  registeredUsers: number;
  activeUsers: number;
}

export type UserLifecycle = "new" | "active" | "at_risk" | "dormant" | "never_active";

export interface UserRow {
  id: string;
  /** Display handle only; no PII beyond what Axonify exposes to the reporting layer. */
  displayName: string;
  teamId: string;
  registeredAt: string;
  lastActiveAt: string | null;
  sessionsInPeriod: number;
  lifecycle: UserLifecycle;
}

export interface SourceCoverageRow {
  clientId: string;
  source: string;
  lastLoadedAt: string | null;
  rowCount: number;
  expectedRowCount: number | null;
}

/**
 * One assigned path (Axonify "program") per client, as AdminZone's Assigned Paths report shows it by default: people
 * currently assigned whose assignment was made in the last 365 days, one row per person (DataConnect repeats some).
 * A snapshot of the latest refresh, not a period figure.
 */
export interface ClientPathRow {
  clientId: string;
  programId: string;
  programName: string;
  /** Released, Paused, ... from the program itself. */
  programStatus: string | null;
  startDate: string | null;
  endDate: string | null;
  assignedUsers: number;
  notStarted: number;
  inProgress: number;
  completed: number;
  /** Average share of the path's items each assigned person has completed, 0-1. */
  avgProgress: number | null;
  /** Average days from a person's first login to the path to their first completion of it. */
  avgDaysToComplete: number | null;
}

/**
 * One milestone per client per month of its due date, as AdminZone's Milestones report counts it (active users, active
 * assignments, active milestones, due by the refresh day). "Not completed" means past due and still in progress.
 */
export interface ClientMilestoneRow {
  clientId: string;
  milestoneId: string;
  milestone: string;
  program: string;
  /** Days allowed to reach the milestone. */
  daysAllowed: number | null;
  /** YYYY-MM of the due date. */
  month: string;
  onTime: number;
  late: number;
  notCompleted: number;
  legacy: number;
  /** Days taken, added up over the on-time and the late completions (for averages across months). */
  onTimeDays: number;
  lateDays: number;
}

export interface AnalyticsPort {
  readonly kind: SourceKind;
  listClients(): Promise<Result<ClientSummary[]>>;
  /** All quarterly rows for the given clients (all clients when omitted). */
  getClientPeriodRows(clientIds?: string[]): Promise<Result<ClientPeriodRow[]>>;
  /** Monthly feature and Max usage for the given clients (all clients when omitted). */
  getClientMonthRows(clientIds?: string[]): Promise<Result<ClientMonthRow[]>>;
  /** Assigned paths (snapshot) and milestones by due month, for the given clients (all clients when omitted). */
  getClientPathRows(clientIds?: string[]): Promise<Result<ClientPathRow[]>>;
  getClientMilestoneRows(clientIds?: string[]): Promise<Result<ClientMilestoneRow[]>>;
  getTeamTree(clientId: string, period: string): Promise<Result<TeamNode[]>>;
  getUsers(clientId: string, period: string): Promise<Result<UserRow[]>>;
  getSourceCoverage(): Promise<Result<SourceCoverageRow[]>>;
}

export interface CrmAccount {
  salesforceAccountId: string;
  contractStart: string | null;
  contractEnd: string | null;
  arr: number | null;
  /** Currency of `arr`, when known. */
  currency?: string | null;
}

export interface CrmPort {
  readonly kind: SourceKind;
  getAccount(salesforceAccountId: string): Promise<Result<CrmAccount>>;
}

export class NotConfiguredError extends Error {
  constructor(what: string) {
    super(`${what} is not configured`);
  }
}
