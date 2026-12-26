export const CONFIG = Object.freeze({
  windows: 4320,
  windowSec: 600,
  changeIndex: 720,
  detectWithinWindows: 60,
  lambda0: 6,
  shifts: Object.freeze([7, 8, 9]),
  rollingWindow: 30,
  cusumReference: 1.0,
  nTrain: 3000,
  nTest: 5000,
  nShift: 1000,
  targetFalseAlarmRate: 0.01,
});

export const DETECTOR_NAMES = Object.freeze(['single', 'rolling', 'cusum']);
