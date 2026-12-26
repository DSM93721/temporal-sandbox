// Three deterministic, streaming-style sentinels for PILOT-002. All alarm on stat > threshold.

export function maxSingle(counts) {
  let max = -Infinity;
  for (let t = 0; t < counts.length; t++) if (counts[t] > max) max = counts[t];
  return max;
}

export function firstSingleExceed(counts, threshold) {
  for (let t = 0; t < counts.length; t++) if (counts[t] > threshold) return t;
  return -1;
}

export function maxRollingZ(counts, mu, sigma, windowLength = 30) {
  const denom = sigma / Math.sqrt(windowLength);
  let sum = 0;
  let max = -Infinity;
  for (let t = 0; t < counts.length; t++) {
    sum += counts[t];
    if (t >= windowLength) sum -= counts[t - windowLength];
    if (t >= windowLength - 1) {
      const z = (sum / windowLength - mu) / denom;
      if (z > max) max = z;
    }
  }
  return max;
}

export function firstRollingZExceed(counts, threshold, mu, sigma, windowLength = 30) {
  const denom = sigma / Math.sqrt(windowLength);
  let sum = 0;
  for (let t = 0; t < counts.length; t++) {
    sum += counts[t];
    if (t >= windowLength) sum -= counts[t - windowLength];
    if (t >= windowLength - 1) {
      const z = (sum / windowLength - mu) / denom;
      if (z > threshold) return t;
    }
  }
  return -1;
}

export function maxCusum(counts, mu, reference = 1.0) {
  let s = 0;
  let max = 0;
  for (let t = 0; t < counts.length; t++) {
    s = Math.max(0, s + counts[t] - mu - reference);
    if (s > max) max = s;
  }
  return max;
}

export function firstCusumExceed(counts, threshold, mu, reference = 1.0) {
  let s = 0;
  for (let t = 0; t < counts.length; t++) {
    s = Math.max(0, s + counts[t] - mu - reference);
    if (s > threshold) return t;
  }
  return -1;
}

export function calibrateThreshold(maxStats, targetRate = 0.01) {
  if (!maxStats || maxStats.length === 0) throw new Error('no max statistics');
  const sorted = Float64Array.from(maxStats).sort();
  const allowed = Math.floor(targetRate * sorted.length);
  const threshold = sorted[sorted.length - allowed - 1];
  let trainFalseAlarms = 0;
  for (let i = 0; i < sorted.length; i++) if (sorted[i] > threshold) trainFalseAlarms++;
  return {
    threshold,
    allowed,
    trainFalseAlarms,
    trainFalseAlarmRate: trainFalseAlarms / sorted.length,
  };
}

export function firstAlarmAll(counts, params) {
  return {
    single: firstSingleExceed(counts, params.singleThreshold),
    rolling: firstRollingZExceed(
      counts, params.rollingThreshold, params.mu, params.sigma, params.rollingWindow,
    ),
    cusum: firstCusumExceed(
      counts, params.cusumThreshold, params.mu, params.cusumReference,
    ),
  };
}
