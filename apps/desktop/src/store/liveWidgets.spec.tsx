import { act, render } from '@testing-library/react';
import { emptyFrame, type StandingsCar } from '@pitwall/telemetry';
import {
  BrakeIndicatorWidget,
  DeltaWidget,
  ElectronicsWidget,
  EnergyWidget,
  FuelWidget,
  InputsWidget,
  LmuRaceCraftWidget,
  RadarWidget,
  ReferenceLapProvider,
  RelativeWidget,
  StandingsWidget,
  TelemetryProvider,
  TiresWidget,
  TrackMapWidget,
  WeatherFlagsWidget,
  buildSyntheticReferenceLap,
  displayedTyreTemp,
  tireColor,
} from '@pitwall/ui';
import { toSimState } from './useStoreSimState';

const state = toSimState({ ...emptyFrame('lmu'), fuelLiters: 84, fuelPerLapL: 0 }, null);

it('uses high-rate lap position for driving cues with scoring as fallback', () => {
  const frame = { ...emptyFrame('lmu'), lapDistPct: 0.999 };
  expect(toSimState(frame, null).lapPhase).toBe(0.999);
  expect(toSimState({ ...frame, displayLapDistPct: 0 }, null).lapPhase).toBe(0);
  expect(toSimState({ ...frame, displayLapDistPct: 0.001 }, null).lapPhase).toBe(0.001);
});

it('paints only the newest delta in a burst and cancels pending frames on unmount', () => {
  let latest = { ...state, hasDelta: true, delta: -0.5 };
  let notify: () => void = () => undefined;
  const feed = {
    get: () => latest,
    subscribe: (fn: (value: typeof state) => void) => {
      notify = () => fn(latest);
      return () => { notify = () => undefined; };
    },
  };
  const request = vi.fn((_paint: FrameRequestCallback) => 7);
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  try {
    const view = render(<TelemetryProvider value={feed}><DeltaWidget /></TelemetryProvider>);
    const bar = view.container.querySelector<HTMLElement>('.bar-fill')!;
    expect(bar.style.transformOrigin).toBe('right');
    for (const delta of [-0.1, 0, 0.25]) {
      latest = { ...latest, delta };
      notify();
    }
    expect(request).toHaveBeenCalledTimes(1);
    act(() => request.mock.calls[0][0](16));
    expect(bar.style.transform).toBe('scaleX(0.25)');
    expect(bar.style.transformOrigin).toBe('left');
    notify();
    view.unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('moves the map marker between frames without rescaling the circuit', () => {
  let paint: FrameRequestCallback = () => undefined;
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { paint = cb; return 1; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  try {
    const ref = buildSyntheticReferenceLap();
    const map = (x: number) => (
      <ReferenceLapProvider value={ref}>
        <TelemetryProvider value={{ ...state, worldPos: [x, 0] }}>
          <TrackMapWidget />
        </TelemetryProvider>
      </ReferenceLapProvider>
    );
    const view = render(map(0));
    const marker = view.container.querySelector('[data-car="player"]')!;
    const before = marker.getAttribute('transform');
    const path = view.container.querySelector('path')!.getAttribute('d');
    clock.mockReturnValue(140);
    view.rerender(map(20));
    paint(160);
    const middle = marker.getAttribute('transform');
    paint(180);
    expect(middle).not.toEqual(before);
    expect(middle).not.toEqual(marker.getAttribute('transform'));
    expect(view.container.querySelector('path')!.getAttribute('d')).toEqual(path);
    view.unmount();
  } finally {
    clock.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('distinguishes missing radar from a clear track', () => {
  const view = render(<TelemetryProvider value={{ ...state, radar: undefined }}><RadarWidget /></TelemetryProvider>);
  expect(view.queryByText('CLEAR')).toBeNull();
  view.rerender(<TelemetryProvider value={{ ...state, radar: [] }}><RadarWidget /></TelemetryProvider>);
  expect(view.getByText('CLEAR')).toBeTruthy();
});

it('preserves quarter points and distinguishes pedal state from LMU progress', () => {
  const live = { ...state, trackLimitsSteps: 1, trackLimitsPerPenalty: 12, trackLimitsPerPoint: 4,
    liftAndCoastPct: 0, speed: 150, gear: 4, clutch: 0, throttle: 0, brake: 0 };
  const view = render(<TelemetryProvider value={live}><LmuRaceCraftWidget /></TelemetryProvider>);
  expect(view.getAllByText('0.25 / 3 PTS').length).toBeGreaterThan(0);
  expect(view.getByText('COAST 0%')).toBeTruthy();
  view.rerender(<TelemetryProvider value={{ ...live, brake: 0.6, liftAndCoastPct: 68 }}>
    <LmuRaceCraftWidget />
  </TelemetryProvider>);
  expect(view.getByText('68%')).toBeTruthy();
  view.rerender(<TelemetryProvider value={{ ...state, trackLimitsPerPoint: 0, liftAndCoastPct: 255 }}>
    <LmuRaceCraftWidget />
  </TelemetryProvider>);
  expect(view.queryByText(/PTS|100%|LAP VALID/)).toBeNull();
});

it('keeps the pit alert distinct from peak rpm and preserves LiCo progress', () => {
  const live = { ...state, gear: 3, speed: 169, rpm: 6961, rpmMax: 7000,
    liftAndCoastPct: 38, throttle: 1, brake: 0 };
  const widget = (pit: boolean) => (
    <TelemetryProvider value={{ ...live, speedLimiterActive: pit }}>
      <LmuRaceCraftWidget />
    </TelemetryProvider>
  );
  const view = render(widget(false));
  expect(view.queryByText('PIT LIMITER')).toBeNull();
  expect(view.getByText('38%')).toBeTruthy();
  view.rerender(widget(true));
  expect(view.getByText('PIT LIMITER')).toBeTruthy();
  view.rerender(widget(false));
  expect(view.queryByText('PIT LIMITER')).toBeNull();
});

it('colours each LMU tyre by its displayed estimate, independent of surface spikes', () => {
  const live = toSimState({ ...emptyFrame('lmu'), tyres: {
    tempC: [125, 92, 100, 111], carcassTempC: [45, 92, 100, 111],
    pressureKpa: [165, 165, 165, 165], optimalTempC: [92, 92, 92, 92],
  } }, null);
  const view = render(<TelemetryProvider value={live}><TiresWidget /></TelemetryProvider>);
  const css = document.createElement('span').style;
  for (const [i, temp] of [55.4, 92, 100, 111].entries()) {
    expect(displayedTyreTemp(live, i)).toBeCloseTo(temp);
    css.color = tireColor(temp, 92);
    expect(view.getByText('≈' + temp.toFixed(1) + '°C').style.color).toBe(css.color);
  }
});

it('shows core and surface separately with the LMU brake temperature', () => {
  const view = render(<TelemetryProvider value={{ ...state, tires: [55, 53, 54, 51],
    tireCarcass: [70, 66, 67, 65], brakeTemps: [374, 371, 327, 326] }}>
    <TiresWidget />
  </TelemetryProvider>);
  expect(view.getByText('70°')).toBeTruthy();
  expect(view.getByText('SURF 55°')).toBeTruthy();
  expect(view.getByText('B 374.0°C')).toBeTruthy();
});

it('keeps LMU estimates separate from raw tyre data and displays kPa and brake decimals', () => {
  const live = toSimState({ ...emptyFrame('lmu'), tyres: {
    tempC: [88, 146, 124, 164], carcassTempC: [67, 71, 75, 75],
    pressureKpa: [162.4, 163.7, 164.5, 163.8], brakeTempC: [163.5, 172.6, 197.6, 199.4],
  } }, null);
  const view = render(<TelemetryProvider value={live}><TiresWidget /></TelemetryProvider>);
  expect(live.tires).toEqual([88, 146, 124, 164]);
  [69.5, 80.7, 81.7, 86.4].forEach((actual, i) => {
    const estimated = live.tireEstimateC![i]!;
    expect(Math.abs(actual - estimated)).toBeLessThan(0.4);
    expect(view.getByText('≈' + estimated.toFixed(1) + '°C')).toBeTruthy();
  });
  expect(view.getByText('163.7 kPa')).toBeTruthy();
  expect(view.getByText('B 172.6°C')).toBeTruthy();
  expect(view.queryByText(/psi|SURF|CORE/)).toBeNull();
});

it('keeps the driver in the fourth row as traffic enters the pits', () => {
  const player: StandingsCar = {
    id: 1, driverName: 'YOU', carName: 'BMW', carClass: 'hypercar',
    place: 2, classPlace: 2, lapDistPct: 0.3, totalLaps: 2,
    gapToLeaderS: 1, lapsBehindLeader: 0, inPits: false, isPlayer: true,
  };
  const widget = (inPits: boolean) => (
    <TelemetryProvider value={{ ...state, field: [player, {
      ...player, id: 2, driverName: 'Rival', isPlayer: false, lapDistPct: 0.31, inPits,
    }] }}>
      <RelativeWidget />
    </TelemetryProvider>
  );
  const view = render(widget(false));
  expect(view.getByText('Rival')).toBeTruthy();
  expect(view.getByText('YOU').parentElement?.style.gridRow).toBe('4');
  view.rerender(widget(true));
  expect(view.queryByText('Rival')).toBeNull();
  expect(view.getByText('YOU').parentElement?.style.gridRow).toBe('4');
});

it('waits for live fuel data and uses the reported tank size', () => {
  const view = render(<TelemetryProvider value={state}><FuelWidget /></TelemetryProvider>);
  expect(view.container.querySelector('.bar-fill')).toBeNull();
  expect(view.getAllByText('--')).toHaveLength(3);
  view.rerender(
    <TelemetryProvider value={{ ...state, fuelCapacity: 100, fuelPerLap: 2.69, lapsLeft: 31 }}>
      <FuelWidget />
    </TelemetryProvider>,
  );
  expect(view.container.querySelector<HTMLElement>('.bar-fill')?.style.width).toBe('84%');
  expect(view.getByText('31')).toBeTruthy();
});

it('hides bogus zero delta and lap times before a personal best exists', () => {
  const view = render(
    <TelemetryProvider value={state}>
      <DeltaWidget />
    </TelemetryProvider>,
  );
  expect(view.getByText('---')).toBeTruthy();
  expect(view.queryByText('−0.000')).toBeNull();
  expect(view.queryByText('0:00.000')).toBeNull();
  expect(view.getAllByText('--:--.---').length).toBeGreaterThanOrEqual(2);

  view.rerender(
    <TelemetryProvider value={{ ...state, hasDelta: true, delta: -0.245, bestLap: 99.5, lastLap: 100.1 }}>
      <DeltaWidget />
    </TelemetryProvider>,
  );
  expect(view.getByText('−0.245')).toBeTruthy();
  expect(view.getByText('1:39.500')).toBeTruthy();
});

it('displays real steering angles past 90 degrees and hides GHOST tag without a PB', () => {
  const turned = toSimState({ ...emptyFrame('lmu'), steeringAngle: (140 * Math.PI) / 180, gear: 3 }, null);
  const view = render(
    <ReferenceLapProvider value={null}>
      <TelemetryProvider value={turned}>
        <InputsWidget />
      </TelemetryProvider>
    </ReferenceLapProvider>,
  );
  expect(view.getByText('140°')).toBeTruthy();
  expect(view.queryByText('GHOST')).toBeNull();
});

it('hides unavailable VE/Hybrid/ABS/MAP readouts on LMP3 cars', () => {
  const lmp3 = toSimState(
    {
      ...emptyFrame('lmu'),
      fuelLiters: 95.8,
      endurance: {
        virtualEnergyPct: 0,
        hasVirtualEnergy: false,
        socPct: 0,
        regenKw: 0,
        motorState: 'unavailable',
        brakeBiasPct: 52.5,
        tc: 7,
        tcMax: 8,
        tcSlip: 7,
        tcSlipMax: 8,
        tcCut: 5,
        tcCutMax: 8,
        abs: 0,
        absMax: 0,
        motorMap: 0,
        motorMapMax: 0,
        tcActive: false,
        absActive: false,
        speedLimiterActive: false,
        lapInvalidated: false,
      },
    },
    null,
  );
  const energy = render(
    <TelemetryProvider value={lmp3}>
      <EnergyWidget />
    </TelemetryProvider>,
  );
  expect(energy.queryByText('0.0%')).toBeNull();
  expect(energy.queryByText('M0')).toBeNull();
  expect(energy.getAllByText('--').length).toBe(3);
  energy.unmount();

  const elec = render(
    <TelemetryProvider value={lmp3}>
      <ElectronicsWidget />
    </TelemetryProvider>,
  );
  expect(elec.getByText('52.5%')).toBeTruthy();
  expect(elec.queryByText('M0')).toBeNull();
  expect(elec.getAllByText('--')).toHaveLength(2);
});

it('maps LMU cloud coverage enums, sector yellows, and missing weather cleanly', () => {
  const view = render(
    <TelemetryProvider value={{ ...state, weather: undefined }}>
      <WeatherFlagsWidget />
    </TelemetryProvider>,
  );
  expect(view.getByText('NO WEATHER DATA')).toBeTruthy();
  expect(view.queryByText('HIGH')).toBeNull();

  view.rerender(
    <TelemetryProvider
      value={{
        ...state,
        weather: {
          raining: 0,
          avgWetness: 0,
          minWetness: 0,
          maxWetness: 0,
          cloudCoverage: 1,
          trackGripLevel: 3,
          trackTempC: 48.2,
          airTempC: 30.0,
          windSpeedMs: 0,
          yellowFlagState: 0,
          sectorFlags: [1, 11, 11],
        },
      }}
    >
      <WeatherFlagsWidget />
    </TelemetryProvider>,
  );
  expect(view.getByText('SKY LIGHT CLOUDS')).toBeTruthy();
  expect(view.getByText('YELLOW · S1')).toBeTruthy();
  expect(view.queryByText('CLOUDS 1%')).toBeNull();
});

it('renders LMP3 badges and ignores unranked place 0 in Standings', () => {
  const field: StandingsCar[] = [
    {
      id: 21,
      driverName: 'Dawid Bury',
      carName: 'Duqueine D09 P3',
      carClass: 'lmp3',
      place: 1,
      classPlace: 1,
      lapDistPct: 0.4,
      totalLaps: 11,
      gapToLeaderS: 0,
      lapsBehindLeader: 0,
      bestLapMs: 99_968,
      inPits: false,
      isPlayer: false,
    },
    {
      id: 31,
      driverName: 'Joining',
      carName: 'ADESS AD25 LMP3',
      carClass: 'lmp3',
      place: 0,
      classPlace: 2,
      lapDistPct: 0.1,
      totalLaps: 0,
      gapToLeaderS: 0,
      lapsBehindLeader: 0,
      inPits: false,
      isPlayer: true,
    },
  ];
  const view = render(
    <TelemetryProvider value={{ ...state, field }}>
      <StandingsWidget />
    </TelemetryProvider>,
  );
  expect(view.getAllByText('P3')).toHaveLength(2);
  expect(view.getAllByText('LEAD')).toHaveLength(1);
});

it('suppresses Brake Coach alerts when stopped or on pit speed limiter', () => {
  const refLap = buildSyntheticReferenceLap();
  const view = render(
    <ReferenceLapProvider value={refLap}>
      <TelemetryProvider value={{ ...state, lapPhase: 0.05, speed: 0, gear: 0 }}>
        <BrakeIndicatorWidget />
      </TelemetryProvider>
    </ReferenceLapProvider>,
  );
  expect(view.getByText('CLEAR')).toBeTruthy();
  expect(view.getByText('N')).toBeTruthy();
});
