import { createLearningReport, sanitizeLearningReport, type LearningReport } from "./adaptive-report";
import type { PlayerLearningSummary } from "./player-learning";
import type { AiLevel } from "./types";

export interface AdaptiveMemoryOptions {
  capacity?: number;
}

export class AdaptiveMemoryStore {
  private readonly capacity: number;
  private records: LearningReport[] = [];

  constructor(options: AdaptiveMemoryOptions = {}) {
    this.capacity = Math.max(1, Math.min(100, Math.floor(options.capacity ?? 20)));
  }

  record(report: LearningReport): void {
    const safe = sanitizeLearningReport(report);
    if (!safe) return;
    this.records = [safe, ...this.records.filter((item) => !(item.playerId === safe.playerId && item.generatedAt === safe.generatedAt))].slice(0, this.capacity);
  }

  latest(playerId?: string): LearningReport | null {
    return this.records.find((report) => playerId === undefined || report.playerId === playerId) ?? null;
  }

  list(playerId?: string): LearningReport[] {
    return this.records.filter((report) => playerId === undefined || report.playerId === playerId).map((report) => ({ ...report, activePolicies: report.activePolicies.map((policy) => ({ ...policy })), adjustments: { ...report.adjustments } }));
  }

  size(): number {
    return this.records.length;
  }

  clear(playerId?: string): void {
    if (playerId === undefined) {
      this.records = [];
      return;
    }
    this.records = this.records.filter((report) => report.playerId !== playerId);
  }
}

export const adaptiveMemory = new AdaptiveMemoryStore({ capacity: 20 });

export function recordAdaptiveReport(report: LearningReport): void {
  adaptiveMemory.record(report);
}

export function recordLearningSummary(summary: PlayerLearningSummary, difficulty: AiLevel = "متوازن", now = Date.now(), resetCount = 0): LearningReport {
  const report = createLearningReport(summary, difficulty, now, resetCount);
  recordAdaptiveReport(report);
  return report;
}

export function getAdaptiveReports(playerId?: string): LearningReport[] {
  return adaptiveMemory.list(playerId);
}

export function getLatestAdaptiveReport(playerId?: string): LearningReport | null {
  return adaptiveMemory.latest(playerId);
}

export function clearAdaptiveReports(playerId?: string): void {
  adaptiveMemory.clear(playerId);
}
