// Bounded wake packet. This module can serialize only whitelisted summary fields, never a raw trace.

export const REPORT_SCHEMA = 'ts.wake.v0';
export const REPORT_KEYS = Object.freeze([
  'schema', 'world_id', 'world_version', 'rule', 'sim_time_s',
  'observed', 'summary', 'evidence',
]);
export const OBSERVED_KEYS = Object.freeze(['queue', 'threshold', 'sustained_s']);
export const EVIDENCE_KEYS = Object.freeze(['replay_ref', 'events', 'arrivals', 'completions']);

export function buildWakeReport(alarm, facts) {
  if (alarm === null) return null;
  if (!facts || typeof facts.worldId !== 'string' || typeof facts.replayRef !== 'string') {
    throw new TypeError('facts.worldId and facts.replayRef are required');
  }
  const budget = facts.reportBudgetBytes ?? 512;
  const report = {
    schema: REPORT_SCHEMA,
    world_id: facts.worldId,
    world_version: facts.worldVersion ?? 'v1',
    rule: 'queue>=threshold sustained',
    sim_time_s: alarm.simTimeSec,
    observed: {
      queue: alarm.queueLength,
      threshold: alarm.threshold,
      sustained_s: alarm.sustainedSimSec,
    },
    summary: `Queue >=${alarm.threshold} for ${alarm.sustainedSimSec} simulated seconds.`,
    evidence: {
      replay_ref: facts.replayRef,
      events: facts.eventCount,
      arrivals: facts.arrivals,
      completions: facts.completions,
    },
  };
  const bytes = Buffer.byteLength(JSON.stringify(report), 'utf8');
  if (bytes > budget) throw new RangeError(`wake report ${bytes} B exceeds ${budget} B`);
  return report;
}

export function reportBytes(report) {
  return report === null ? 0 : Buffer.byteLength(JSON.stringify(report), 'utf8');
}

export function buildParentInbox(reports) {
  return {
    schema: 'ts.parent-inbox.v0',
    messages: reports.filter((r) => r !== null),
  };
}
