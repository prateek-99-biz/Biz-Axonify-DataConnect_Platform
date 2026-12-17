import type { ClientPeriodRow } from "@/server/data/ports";
import { HEALTH_WEIGHTS, RISK_THRESHOLDS } from "./definitions";

export type RiskLevel = "healthy" | "moderate" | "at_risk" | "critical" | "unknown";

/** Safe ratio: null when the denominator is zero/missing (never fabricate a 0%). */
export function ratio(num: number, den: number): number | null {
  return den > 0 ? num / den : null;
}

/** Knowledge arrives as 0-1 or 0-100; the report normalises the same way. */
export const normKnowledge = (v: number) => (v > 1 ? v / 100 : v);

export interface Totals {
  registeredUsers: number;
  activeUsers: number;
  trainingUsers: number;
  /** Learners with a knowledge score and the sum of their scores (weight and numerator of the average). */
  knowledgeLearners: number;
  knowledgeWeighted: number;
  retainedUsers: number;
  previousActiveUsers: number;
  sessions: number;
  featuresAvailable: number;
  featuresUsed: number;
  /** Monthly active and training users added over the months (see ClientPeriodRow). */
  monthActiveSum: number;
  monthTrainingSum: number;
  monthLoggedInSum: number;
  /** False when a row with active users has no monthly figures, so the monthly basis would leave part of the period out. */
  monthlyComplete: boolean;
}

const ZERO: Totals = {
  registeredUsers: 0, activeUsers: 0, trainingUsers: 0, knowledgeLearners: 0, knowledgeWeighted: 0,
  retainedUsers: 0, previousActiveUsers: 0, sessions: 0, featuresAvailable: 0, featuresUsed: 0,
  monthActiveSum: 0, monthTrainingSum: 0, monthLoggedInSum: 0, monthlyComplete: true,
};

export function sumRows(rows: ClientPeriodRow[]): Totals {
  return rows.reduce<Totals>((t, r) => {
    const hasKnowledge = r.avgKnowledge != null && r.knowledgeLearners > 0;
    const hasMonthly = (r.monthActiveSum ?? 0) > 0;
    return {
      monthActiveSum: t.monthActiveSum + (r.monthActiveSum ?? 0),
      monthTrainingSum: t.monthTrainingSum + (r.monthTrainingSum ?? 0),
      monthLoggedInSum: t.monthLoggedInSum + (r.monthLoggedInSum ?? 0),
      monthlyComplete: t.monthlyComplete && (hasMonthly || r.activeUsers === 0),
      registeredUsers: t.registeredUsers + r.registeredUsers,
      activeUsers: t.activeUsers + r.activeUsers,
      trainingUsers: t.trainingUsers + r.trainingUsers,
      knowledgeLearners: t.knowledgeLearners + (hasKnowledge ? r.knowledgeLearners : 0),
      knowledgeWeighted: t.knowledgeWeighted + (hasKnowledge ? normKnowledge(r.avgKnowledge!) * r.knowledgeLearners : 0),
      retainedUsers: t.retainedUsers + r.retainedUsers,
      previousActiveUsers: t.previousActiveUsers + r.previousActiveUsers,
      sessions: t.sessions + r.sessions,
      featuresAvailable: t.featuresAvailable + r.featuresAvailable,
      featuresUsed: t.featuresUsed + r.featuresUsed,
    };
  }, { ...ZERO });
}

export interface DerivedMetrics extends Totals {
  engagementRate: number | null;
  /** Trained ÷ active users, by month: Axonify's Average Training Participation (the Health Score input). */
  participationRate: number | null;
  /**
   * How participation was worked out: "monthly" (the report's monthly share) or "quarterly" (anyone who trained in the
   * quarter, the fallback where months are missing, which reads about twice as high). Two periods are only compared on
   * participation and health when this matches (see comparable).
   */
  participationBasis: "monthly" | "quarterly" | null;
  /** Logged in ÷ active users, by month: Axonify's Average Participation. Null without monthly figures. */
  loggedInRate: number | null;
  avgKnowledge: number | null;
  retentionRate: number | null;
  featureAdoption: number | null;
  healthScore: number | null;
  risk: RiskLevel;
}

/** Report formula: 100 × (0.5·participation + 0.5·knowledge); null when either input is missing. */
export function healthScore(participation: number | null, knowledge: number | null): number | null {
  if (participation == null || knowledge == null) return null;
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  return 100 * (HEALTH_WEIGHTS.participation * clamp(participation) + HEALTH_WEIGHTS.knowledge * clamp(knowledge));
}

export function riskLevel(score: number | null): RiskLevel {
  if (score == null) return "unknown";
  if (score >= RISK_THRESHOLDS.healthy) return "healthy";
  if (score >= RISK_THRESHOLDS.moderate) return "moderate";
  if (score >= RISK_THRESHOLDS.atRisk) return "at_risk";
  return "critical";
}

/** Retention on fewer previous active users than this says nothing: 3 of 3 retained is not "100%". */
export const MIN_RETENTION_BASE = 10;

/** Fewer than this share of registered users active, for an account of real size, looks like a source problem rather than a decline. */
export const LOW_ACTIVITY_SHARE = 0.1;
export const lowActivity = (m: { registeredUsers: number; activeUsers: number }) => m.registeredUsers >= 50 && m.activeUsers / m.registeredUsers < LOW_ACTIVITY_SHARE;

/** Derived metrics from already-summed counts (ratio-of-sums, so portfolio rates are user-weighted). */
export function derive(t: Totals): DerivedMetrics {
  const engagementRate = ratio(t.activeUsers, t.registeredUsers);
  // Axonify's Participation report (Average Training Participation) is a monthly share: people who trained in the month ÷
  // people active in it, combined over the months of the period. Counting anyone who trained once in a quarter reads far
  // higher (2026-Q3: Tira 34% against 16%, flydubai 57% against 28%), so the quarterly count is only the fallback when months are missing.
  const monthly = t.monthlyComplete && t.monthActiveSum > 0;
  const participationRate = monthly ? ratio(t.monthTrainingSum, t.monthActiveSum) : ratio(t.trainingUsers, t.activeUsers);
  // Logged-in counts exist only by month, so before the monthly data there is no Average Participation.
  const loggedInRate = monthly && t.monthLoggedInSum > 0 ? ratio(t.monthLoggedInSum, t.monthActiveSum) : null;
  const avgKnowledge = ratio(t.knowledgeWeighted, t.knowledgeLearners);
  const retentionRate = t.previousActiveUsers >= MIN_RETENTION_BASE ? ratio(t.retainedUsers, t.previousActiveUsers) : null;
  const featureAdoption = ratio(t.featuresUsed, t.featuresAvailable);
  const score = healthScore(participationRate, avgKnowledge);
  const participationBasis = participationRate == null ? null : monthly ? "monthly" : "quarterly";
  return { ...t, engagementRate, participationRate, participationBasis, loggedInRate, avgKnowledge, retentionRate, featureAdoption, healthScore: score, risk: riskLevel(score) };
}

/**
 * A comparison period's metrics as far as they can be compared with `current`: when participation was worked out the
 * other way (monthly against the quarterly fallback, as for quarters before the monthly data), its participation and
 * the health score built on it are blanked, so no change, alert or decline is shown between unlike numbers.
 */
export function comparable(current: DerivedMetrics, other: DerivedMetrics): DerivedMetrics {
  if (current.participationBasis == null || other.participationBasis == null || current.participationBasis === other.participationBasis) return other;
  return { ...other, participationRate: null, participationBasis: null, healthScore: null, risk: "unknown" };
}

export interface Delta {
  abs: number | null;
  /** relative change vs prior; null when prior is 0/missing */
  pct: number | null;
}

export function delta(current: number | null, prior: number | null): Delta {
  if (current == null || prior == null) return { abs: null, pct: null };
  return { abs: current - prior, pct: prior === 0 ? null : (current - prior) / prior };
}

/** Which factor moved the health score most between two periods (weighted contribution). */
export function contributingFactor(cur: DerivedMetrics, prev: DerivedMetrics) {
  const parts = [
    { key: "participation", label: "Training participation", d: diff(cur.participationRate, prev.participationRate) * HEALTH_WEIGHTS.participation },
    { key: "knowledge", label: "Knowledge", d: diff(cur.avgKnowledge, prev.avgKnowledge) * HEALTH_WEIGHTS.knowledge },
  ].map((p) => ({ ...p, points: p.d * 100 }));
  return parts.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
}

function diff(a: number | null, b: number | null) {
  return a == null || b == null ? 0 : a - b;
}

/** Aggregate rows for a set of quarter keys. */
export function aggregate(rows: ClientPeriodRow[], quarters: string[]): DerivedMetrics {
  const set = new Set(quarters);
  const inPeriod = rows.filter((r) => set.has(r.period));
  const t = sumRows(inPeriod);
  // Registered users are a point-in-time stock: use the latest quarter, not the sum across quarters.
  if (quarters.length > 1 && inPeriod.length) {
    // A year in progress has fewer than four quarters of data: use (and divide by) the quarters that actually have rows.
    const withData = quarters.filter((q) => inPeriod.some((r) => r.period === q));
    const last = withData[withData.length - 1];
    const lastRows = inPeriod.filter((r) => r.period === last);
    t.registeredUsers = sumRows(lastRows).registeredUsers;
    // Knowledge is a current snapshot, like the report's Current Knowledge: use the latest quarter.
    const lastTotals = sumRows(lastRows);
    t.knowledgeLearners = lastTotals.knowledgeLearners;
    t.knowledgeWeighted = lastTotals.knowledgeWeighted;
    // Active users across a year is not the sum of quarterly actives (double counting); average of quarters
    // is a documented approximation until DataConnect supports distinct-over-year. Training users follow the same rule.
    t.activeUsers = Math.round(t.activeUsers / withData.length);
    t.trainingUsers = Math.round(t.trainingUsers / withData.length);
  }
  return derive(t);
}
