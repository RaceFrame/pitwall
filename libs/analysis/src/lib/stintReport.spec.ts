import { generateDemoSession, type LapSample, type RecordedLap, type RecordedSession } from './analysisUtils';
import { buildCoaching, evaluateGoal } from './coach';
import { buildStintReport, estimateTrackLengthMetres } from './stintReport';

function makeCornerLap(
  lapNumber: number,
  opts: {
    valid?: boolean;
    extraBrakeEarlyD?: number;
    apexPenaltyKmh?: number;
    extraCornerTimeS?: number;
    veStart?: number;
  } = {},
): RecordedLap {
  const {
    valid = true,
    extraBrakeEarlyD = 0,
    apexPenaltyKmh = 0,
    extraCornerTimeS = 0,
    veStart = 0,
  } = opts;
  const N = 200;
  const samples: LapSample[] = [];
  let t = 0;
  const brakeStart = 0.24 - extraBrakeEarlyD;
  const apexD = 0.30;
  const exitD = 0.36;

  for (let i = 0; i <= N; i++) {
    const d = i / N;
    const angle = d * Math.PI * 2;
    const x = Math.cos(angle) * 700;
    const z = Math.sin(angle) * 450;

    let spd = 250;
    let brk = 0;
    let thr = 1;
    let steer = 0;

    if (d >= brakeStart && d < apexD) {
      const f = (d - brakeStart) / Math.max(0.01, apexD - brakeStart);
      brk = f < 0.7 ? 0.88 : 0.35;
      thr = 0;
      spd = 250 - f * (150 + apexPenaltyKmh);
      steer = f * 48;
    } else if (d >= apexD && d <= exitD) {
      const f = (d - apexD) / (exitD - apexD);
      brk = 0;
      thr = f < 0.25 ? 0.35 : Math.min(1, 0.55 + f * 0.6);
      spd = 100 - apexPenaltyKmh + f * (140 + apexPenaltyKmh * 0.6);
      steer = (1 - f) * 44;
    }

    if (i > 0) {
      const segM = 20;
      const dt = segM / Math.max(15, spd / 3.6);
      const bonus = d >= brakeStart && d <= exitD ? extraCornerTimeS / 24 : 0;
      t += dt + bonus;
    }

    samples.push({
      d,
      t,
      spd,
      rpm: 6500,
      g: spd > 180 ? 5 : 3,
      thr,
      brk,
      steer,
      fuel: 40 - d * 2.4,
      tFl: 88,
      tFr: 89,
      tRl: 86,
      tRr: 87,
      ve: veStart > 0 ? veStart - d * 5.2 : 0,
      x,
      z,
    });
  }

  return {
    lapNumber,
    lapTimeMs: t * 1000,
    valid,
    fuelUsedL: 2.4,
    maxSpeedKmh: 250,
    samples,
  };
}

describe('LMU practice goals',()=>{
 const session=generateDemoSession();
 const repeat=[makeCornerLap(1),makeCornerLap(2,{extraCornerTimeS:0.3}),makeCornerLap(3,{extraCornerTimeS:0.4})];
 const goal=buildCoaching({...session,laps:repeat});
 it('selects a recurring loss and keeps the original distance window across sessions',()=>{
  expect(goal.exercise?.corner.index).toBe(1);
  expect(goal.exercise?.occurrences).toBe(2);
  expect(goal.exercise?.exampleIndex).toBe(1);
  expect(goal.exercise?.typicalLossMs).toBeGreaterThan(200);
  const laps=Array.from({length:5},(_,i)=>makeCornerLap(i+7,{extraCornerTimeS:0.08}));
  // Different inputs on the next visit must not redefine the timed window.
  for(const lap of laps)for(const sample of lap.samples){sample.brk=0;sample.steer=0}
  expect(evaluateGoal(goal,{...session,laps})).toEqual({bestRun:5,hits:5,measured:5,achieved:true});
  expect(evaluateGoal(goal,{...session,laps:repeat}).hits).toBe(1);
 });
 it('resets streaks on invalid, incomplete and missing laps',()=>{
   for(const issue of ['invalid','partial','missing']){
    const laps=Array.from({length:6},(_,i)=>makeCornerLap(i+1));
    if(issue==='invalid')laps[2].valid=false;
    if(issue==='partial')laps[2].samples.splice(20);
    if(issue==='missing')laps.splice(2,1);
    expect(evaluateGoal(goal,{...session,laps})).toEqual({bestRun:3,hits:5,measured:5,achieved:false});
   }
 });
 it('does not turn a single mistake or a spin into a braking recommendation',()=>{
   const fallback=buildCoaching({...session,laps:[...repeat.slice(0,2),makeCornerLap(3,{extraCornerTimeS:4})]});
   expect(fallback.exercise).toBeNull();
   expect(fallback.targetLapMs).toBe(Math.round(repeat[0].lapTimeMs*1.01));
   expect(buildCoaching({...session,laps:[]}).score).toBeNull();
 });
});

describe('stintReport', () => {
  it('computes a full post-session debrief on the built-in Le Mans demo session', () => {
    const demo = generateDemoSession();
    const refLap = demo.laps[2]; // best valid lap
    const cmpLap = demo.laps[0];
    const report = buildStintReport(demo, refLap, cmpLap);

    expect(report.trackLengthM).toBeGreaterThan(2_000);
    expect(report.completeLapCount).toBe(demo.laps.length);
    expect(report.validCompleteCount).toBeGreaterThanOrEqual(2);
    expect(report.axes).toHaveLength(4);
    expect(report.overallScore).toBeGreaterThanOrEqual(0);
    expect(report.overallScore).toBeLessThanOrEqual(100);
    expect(['S', 'A', 'B', 'C']).toContain(report.grade);
    expect(report.corners.length).toBeGreaterThan(0);
    expect(report.lapPoints).toHaveLength(demo.laps.length);
    expect(report.avgFuelPerLapL).toBeGreaterThan(0);
    expect(report.avgVePerLapPct).toBeGreaterThan(0);
  });

  it('detects braking early, slower apex speed, and time loss on a synthetic corner', () => {
    const fast = makeCornerLap(1, { valid: true });
    const slow = makeCornerLap(2, {
      valid: true,
      extraBrakeEarlyD: 0.008,
      apexPenaltyKmh: 12,
      extraCornerTimeS: 0.35,
    });
    const invalid = makeCornerLap(3, { valid: false, extraCornerTimeS: 0.1 });

    const session: RecordedSession = {
      id: 'synth',
      source: 'lmu',
      trackName: 'Interlagos',
      carName: 'Porsche 911 RSR-19',
      sessionType: 'practice',
      startedAtMs: Date.now(),
      trackTempC: 35,
      airTempC: 25,
      laps: [fast, slow, invalid],
    };

    const report = buildStintReport(session, fast, slow);

    expect(estimateTrackLengthMetres(fast.samples)).toBeGreaterThan(3_000);
    expect(report.validCompleteCount).toBe(2);
    expect(report.invalidCompleteCount).toBe(1);
    expect(report.avgVePerLapPct).toBeNull(); // GTE car with ve: 0
    expect(report.topLosses.length).toBeGreaterThanOrEqual(1);
    expect(report.topLosses[0].deltaS).toBeGreaterThan(0.2);
    expect(report.topLosses[0].brakeDiffM).toBeGreaterThan(5);
    expect(report.topLosses[0].apexSpeedDeltaKmh).toBeLessThan(-5);
    expect(report.takeaways.length).toBeGreaterThanOrEqual(1);
  });
});
