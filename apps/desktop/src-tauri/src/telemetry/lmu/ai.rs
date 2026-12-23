//! Local LMU references. Only offline, non-player AI. No driver identities,
//! session exports or per-frame IPC. Scoring distance, position, speed and time
//! all come from the same tick. Raw controls are advisory only.
use super::{
    extract_session,
    layout::{cstr_to_string, LmuVehicleTelemetry},
    reader::LmuSnapshot,
};
use crate::telemetry::{
    model::{SessionType, VehicleClass},
    recorder::{now_epoch_ms, sanitize_slug, Conditions},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex, OnceLock,
    },
};

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Meta {
    pub id: String,
    pub track_name: String,
    pub car_name: String,
    pub car_class: VehicleClass,
    pub game_version: i32,
    pub session_type: SessionType,
    pub weather: Conditions,
    pub track_temp_c: f64,
    pub track_length_m: f64,
    pub captured_at_ms: u64,
    pub lap_time_ms: f64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Point {
    d: f64,
    t: f64,
    spd: f64,
    x: f64,
    z: f64,
    g: i32,
    brk: f64,
    thr: f64,
    steer: f64,
}
#[derive(Serialize, Deserialize, Debug)]
pub struct Reference {
    #[serde(flatten)]
    pub meta: Meta,
    samples: Vec<Point>,
}

pub struct Signal {
    id: i32,
    car: String,
    invalid: bool,
    g: i32,
    brk: f64,
    thr: f64,
    steer: f64,
}
impl Signal {
    pub fn from_telemetry(t: &LmuVehicleTelemetry) -> Self {
        Self {
            id: t.m_id,
            car: cstr_to_string(&t.m_vehicle_model),
            invalid: t.m_lap_invalidated != 0,
            g: t.m_gear,
            brk: t.m_unfiltered_brake,
            thr: t.m_unfiltered_throttle,
            steer: t.m_unfiltered_steering,
        }
    }
}
impl Point {
    fn valid(&self) -> bool {
        (0.0..=1.0).contains(&self.d)
            && (0.0..=1800.0).contains(&self.t)
            && (5.0..=450.0).contains(&self.spd)
            && self.x.is_finite()
            && self.z.is_finite()
            && (-1..=12).contains(&self.g)
            && (0.0..=1.0).contains(&self.brk)
            && (0.0..=1.0).contains(&self.thr)
            && (-1.0..=1.0).contains(&self.steer)
    }
}
impl Reference {
    fn valid(&self) -> bool {
        let s = &self.samples;
        let m = &self.meta;
        let duration = m.lap_time_ms / 1000.;
        let mut travel = 0.;
        let mut path_length = 0.;
        (50..=6000).contains(&s.len())
            && (15.0..=1800.).contains(&duration)
            && (800.0..=35000.).contains(&m.track_length_m)
            && m.track_temp_c.is_finite()
            && m.game_version > 0
            && m.session_type != SessionType::Unknown
            && m.weather != Conditions::Mixed
            && m.car_class != VehicleClass::Other
            && !m.car_name.is_empty()
            && !m.track_name.is_empty() && m.track_name != "Unknown Track"
            && s[0].d < 0.025
            && s[0].t < 1.0
            && s[s.len() - 1].d > 0.975
            && (s[s.len() - 1].t - duration).abs() < 1.
            && s.iter().all(Point::valid)
            && s.windows(2).all(|p| {
                let dt = p[1].t - p[0].t;
                let step = (p[1].x - p[0].x).hypot(p[1].z - p[0].z);
                path_length += step;
                travel += dt * (p[1].spd + p[0].spd) / 7.2;
                dt > 0.
                    && dt <= 1.
                    && p[1].d > p[0].d
                    && p[1].d - p[0].d < 0.04
                    && step < dt * 130. + 5.
            })
            // Allow different lines, elevation and the missing few metres at the line.
            && (0.85..=1.15).contains(&(travel / m.track_length_m))
            && (0.90..=1.10).contains(&(path_length / travel))
    }
}

fn path(root: &Path, track: &str, id: &str) -> Result<PathBuf, String> {
    if !id.starts_with("ai-")
        || id.len() > 100
        || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
    {
        return Err("Invalid AI lap".into());
    }
    Ok(root.join(sanitize_slug(track)).join(format!("{id}.json")))
}
pub fn load(root: &Path, track: &str, id: &str) -> Result<Reference, String> {
    let file = path(root, track, id)?;
    let v: Reference = serde_json::from_slice(&fs::read(file).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    if v.meta.track_name != track || v.meta.id != id || !v.valid() {
        return Err("Invalid AI trace".into());
    }
    Ok(v)
}
pub fn delete(root: &Path, track: &str, id: &str) -> Result<(), String> {
    load(root, track, id)?;
    fs::remove_file(path(root, track, id)?).map_err(|e| e.to_string())
}
// Listing and deduplication run on blocking workers. Validate each file when
// it changes, and cache only its metadata. load() always rechecks the trace.
struct IndexEntry {
    modified: std::time::SystemTime,
    bytes: u64,
    meta: Meta,
}
static INDEX: OnceLock<Mutex<HashMap<PathBuf, IndexEntry>>> = OnceLock::new();

pub fn list(root: &Path, track: &str) -> Result<Vec<Meta>, String> {
    let dir = root.join(sanitize_slug(track));
    if !dir.exists() {
        return Ok(vec![]);
    }
    let index = INDEX.get_or_init(Default::default);
    let mut rows: Vec<Meta> = fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            if p.extension()?.to_str()? != "json" {
                return None;
            }
            let file = e.metadata().ok()?;
            let modified = file.modified().ok()?;
            let bytes = file.len();
            if let Some(entry) = index.lock().ok()?.get(&p) {
                if entry.modified == modified && entry.bytes == bytes {
                    return (entry.meta.track_name == track).then(|| entry.meta.clone());
                }
            }
            let meta = load(root, track, p.file_stem()?.to_str()?).ok()?.meta;
            let mut cache = index.lock().ok()?;
            if cache.len() >= 2048 {
                cache.clear();
            }
            cache.insert(
                p,
                IndexEntry {
                    modified,
                    bytes,
                    meta: meta.clone(),
                },
            );
            Some(meta)
        })
        .collect();
    rows.sort_by(|a, b| a.lap_time_ms.total_cmp(&b.lap_time_ms));
    Ok(rows)
}

fn save(root: &Path, lap: &Reference) -> Result<(), String> {
    if !lap.valid() {
        return Err("Incomplete AI lap".into());
    }
    let m = &lap.meta;
    let rows = list(root, &m.track_name)?;
    let similar = rows.iter().filter(|r| {
        r.car_name == m.car_name
            && r.car_class == m.car_class
            && r.game_version == m.game_version
            && r.weather == m.weather
            && r.session_type == m.session_type
    });
    // Keep distinct paces, without silently replacing a user's pinned lap.
    if similar.clone().count() >= 24
        || similar
            .into_iter()
            .any(|r| (r.lap_time_ms - m.lap_time_ms).abs() < 250.)
    {
        return Ok(());
    }
    let file = path(root, &m.track_name, &m.id)?;
    fs::create_dir_all(file.parent().unwrap()).map_err(|e| e.to_string())?;
    let temp = file.with_extension("tmp");
    fs::write(&temp, serde_json::to_vec(lap).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    fs::rename(temp, file).map_err(|e| e.to_string())
}

struct Attempt {
    start: f64,
    completed: i16,
    lap: Reference,
    invalid: bool,
}
#[derive(Default)]
struct Grid {
    cars: HashMap<i32, Attempt>,
    last: Option<f64>,
}
static SEQ: AtomicU64 = AtomicU64::new(0);
impl Grid {
    fn observe(&mut self, s: &LmuSnapshot, signals: Vec<Signal>) -> Vec<Reference> {
        let mut finished = vec![];
        let info = &s.scoring_info;
        let now = info.m_current_et;
        let len = info.m_lap_dist;
        if self.last.is_some_and(|last| now < last || now - last > 1.) {
            self.cars.clear();
        }
        self.last = Some(now);
        // Local AI only. A server, a remote driver or a replay disqualifies this snapshot.
        if !now.is_finite()
            || !(800.0..=35000.).contains(&len)
            || info.m_game_mode != 0
            || info.m_server_public_ip != 0
            || s.vehicles.iter().any(|v| matches!(v.m_control, 2 | 3))
            || !info.m_raining.is_finite()
            || !info.m_avg_path_wetness.is_finite()
        {
            self.cars.clear();
            return finished;
        }
        let session = extract_session(s);
        let weather = if info.m_raining > 0. || info.m_avg_path_wetness >= 0.01 {
            Conditions::Wet
        } else {
            Conditions::Dry
        };
        let signals: HashMap<_, _> = signals.into_iter().map(|t| (t.id, t)).collect();
        self.cars.retain(|id, _| signals.contains_key(id));
        for v in &s.vehicles {
            let id = v.m_id;
            if v.m_control != 1 || v.m_is_player != 0 || id == s.player_telemetry.m_id {
                self.cars.remove(&id);
                continue;
            }
            let Some(sig) = signals.get(&id) else {
                continue;
            };
            let class = VehicleClass::parse_label(&cstr_to_string(&v.m_vehicle_class));
            let started = v.m_lap_start_et;
            let number = v.m_total_laps;
            let speed = v
                .m_local_vel
                .x
                .hypot(v.m_local_vel.y)
                .hypot(v.m_local_vel.z)
                * 3.6;
            let d = v.m_lap_dist / len;
            let t = now - started;
            let point = Point {
                d,
                t,
                spd: speed,
                x: v.m_pos.x,
                z: v.m_pos.z,
                g: sig.g,
                thr: sig.thr,
                brk: sig.brk,
                steer: sig.steer,
            };
            let tainted = sig.invalid
                || v.m_count_lap_flag != 2
                || v.m_in_pits != 0
                || v.m_in_garage_stall != 0
                || v.m_under_yellow != 0
                || !point.valid();
            if let Some(old) = self.cars.get(&id) {
                let m = &old.lap.meta;
                if m.track_name != session.track_name
                    || m.car_name != sig.car
                    || m.car_class != class
                    || m.session_type != session.session_type
                    || m.game_version != s.game_version
                    || (m.track_length_m - len).abs() > 1.
                {
                    self.cars.remove(&id);
                } else if old.completed != number || old.start != started {
                    let mut old = self.cars.remove(&id).unwrap();
                    let official = v.m_last_lap_time;
                    old.lap.meta.lap_time_ms = official * 1000.;
                    if !old.invalid
                        && old.completed.checked_add(1) == Some(number)
                        && (started - old.start - official).abs() < 0.25
                        && old.lap.valid()
                    {
                        finished.push(old.lap)
                    }
                }
            }
            if !self.cars.contains_key(&id) && (tainted || !(0.0..1.0).contains(&t) || d > 0.025) {
                continue;
            }
            let a = self.cars.entry(id).or_insert_with(|| {
                let stamp = now_epoch_ms();
                let meta = Meta {
                    id: format!("ai-{}-{}", stamp, SEQ.fetch_add(1, Ordering::Relaxed)),
                    track_name: session.track_name.clone(),
                    car_name: sig.car.clone(),
                    car_class: class,
                    game_version: s.game_version,
                    session_type: session.session_type,
                    weather,
                    track_temp_c: session.track_temp_c,
                    track_length_m: len,
                    captured_at_ms: stamp,
                    lap_time_ms: 0.,
                };
                Attempt {
                    start: started,
                    completed: number,
                    lap: Reference {
                        meta,
                        samples: Vec::new(),
                    },
                    invalid: false,
                }
            });
            let pts = &mut a.lap.samples;
            a.invalid |= tainted
                || weather != a.lap.meta.weather
                || pts.len() >= 6000
                || pts
                    .last()
                    .is_some_and(|last| point.d < last.d || point.t <= last.t);
            if !a.invalid && pts.last().map_or(true, |last| point.d > last.d) {
                pts.push(point)
            }
        }
        finished
    }
}

pub struct Capture {
    grid: Grid,
    enabled: Arc<AtomicBool>,
    tx: tokio::sync::mpsc::Sender<Reference>,
}
impl Capture {
    pub fn new(dir: PathBuf, enabled: Arc<AtomicBool>) -> Self {
        let (tx, mut rx) = tokio::sync::mpsc::channel(128);
        let active = enabled.clone();
        tokio::task::spawn_blocking(move || {
            while let Some(lap) = rx.blocking_recv() {
                if active.load(Ordering::Relaxed) {
                    if let Err(e) = save(&dir, &lap) {
                        log::warn!("AI reference: {e}")
                    }
                }
            }
        });
        Self {
            grid: Grid::default(),
            enabled,
            tx,
        }
    }
    pub fn previous_tick(&mut self) -> Option<u64> {
        if !self.enabled.load(Ordering::Relaxed) {
            self.reset();
            return None;
        }
        Some(self.grid.last.map(f64::to_bits).unwrap_or(u64::MAX))
    }
    pub fn reset(&mut self) {
        self.grid = Grid::default()
    }
    pub fn update(&mut self, s: &LmuSnapshot, signals: Vec<Signal>) {
        if !self.enabled.load(Ordering::Relaxed) {
            self.reset();
            return;
        }
        if self.grid.last == Some(s.scoring_info.m_current_et) {
            return;
        }
        for lap in self.grid.observe(s, signals) {
            if self.tx.try_send(lap).is_err() {
                log::warn!("AI reference queue full")
            }
        }
    }
}

#[cfg(test)]
mod unit {
    use super::super::layout::{LmuScoringInfo, LmuVehicleScoring};
    use super::*;
    fn grid_lap(change: impl Fn(usize, &mut LmuSnapshot)) -> Vec<Reference> {
        // SDK views contain only numeric primitives, zeroed as in LMU mapping tests.
        let mut info: LmuScoringInfo = unsafe { std::mem::zeroed() };
        info.m_track_name[..4].copy_from_slice(b"Test");
        info.m_lap_dist = 4000.;
        let mut row: LmuVehicleScoring = unsafe { std::mem::zeroed() };
        row.m_vehicle_class[..3].copy_from_slice(b"GT3");
        row.m_control = 1;
        row.m_count_lap_flag = 2;
        row.m_id = 15;
        row.m_local_vel.z = -40.;
        let mut s = LmuSnapshot {
            game_version: 15000,
            poses: HashMap::new(),
            scoring_info: info,
            player_scoring: None,
            player_telemetry: unsafe { std::mem::zeroed() },
            vehicles: vec![row],
        };
        let mut grid = Grid::default();
        let mut out = vec![];
        for i in 0..=500 {
            s.scoring_info = info;
            s.scoring_info.m_current_et = i as f64 / 5.;
            let mut r = row;
            r.m_lap_dist = (i % 500) as f64 * 8.;
            r.m_pos.x = r.m_lap_dist;
            if i == 500 {
                r.m_total_laps = 1;
                r.m_last_lap_time = 100.;
                r.m_lap_start_et = 100.;
            }
            s.vehicles[0] = r;
            change(i, &mut s);
            out.extend(grid.observe(
                &s,
                vec![Signal {
                    id: 15,
                    invalid: false,
                    car: "GT3".into(),
                    g: 4,
                    brk: 0.,
                    thr: 0.9,
                    steer: 0.,
                }],
            ));
        }
        out
    }
    #[test]
    fn rejects_pits_online_gaps_invalid_and_unconfirmed_times() {
        for n in 0..8 {
            assert!(
                grid_lap(|i, s| {
                    if i == 250 {
                        match n {
                            0 => s.vehicles[0].m_in_pits = 1,
                            1 => s.vehicles[0].m_count_lap_flag = 1,
                            2 => s.vehicles[0].m_control = 2,
                            3 => s.vehicles[0].m_is_player = 1,
                            4 => s.scoring_info.m_game_mode = 2,
                            5 => s.scoring_info.m_raining = 0.5,
                            6 => s.scoring_info.m_current_et += 5.,
                            _ => {}
                        }
                    }
                    if i == 500 && n == 7 {
                        s.vehicles[0].m_last_lap_time = -1.
                    }
                })
                .is_empty(),
                "case {n}"
            );
        }
    }
    #[test]
    fn excludes_inconsistent_speed_and_geometry_from_the_index() {
        let mut lap = grid_lap(|_, _| {}).pop().unwrap();
        let root = tempfile::tempdir().unwrap();
        save(root.path(), &lap).unwrap();
        assert_eq!(list(root.path(), "Test").unwrap().len(), 1);
        for point in &mut lap.samples {
            point.spd = 200.;
        }
        assert!(!lap.valid());
        for point in &mut lap.samples {
            point.spd = 144.;
            point.x = 0.;
        }
        assert!(!lap.valid());
        let file = path(root.path(), "Test", &lap.meta.id).unwrap();
        fs::write(&file, serde_json::to_vec_pretty(&lap).unwrap()).unwrap();
        assert!(list(root.path(), "Test").unwrap().is_empty());
        assert!(file.exists());
    }

    #[test]
    #[ignore = "read-only review of local AI captures"]
    fn review_local_captures() {
        let root = PathBuf::from(std::env::var("PITWALL_REVIEW_AI").unwrap()).join("ai");
        let mut checked = 0;
        for dir in fs::read_dir(&root).unwrap().flatten() {
            if !dir.path().is_dir() {
                continue;
            }
            for entry in fs::read_dir(dir.path()).unwrap().flatten() {
                let p = entry.path();
                if !p.extension().is_some_and(|ext| ext == "json") {
                    continue;
                }
                let meta: Meta = serde_json::from_slice(&fs::read(p).unwrap()).unwrap();
                let rows = list(&root, &meta.track_name).unwrap();
                assert!(rows.iter().any(|r| r.id == meta.id));
                checked += 1;
            }
        }
        assert!(checked > 0);
        eprintln!("{checked} local AI traces validated");
    }

    #[test]
    fn references_are_private_bounded_and_separate() {
        let mut lap = grid_lap(|_, _| {}).pop().expect("complete lap");
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("ai");
        save(&root, &lap).unwrap();
        assert_eq!(list(&root, "Test").unwrap().len(), 1);
        assert!(crate::telemetry::recorder::list_sessions(temp.path())
            .unwrap()
            .is_empty());
        assert!(load(&root, "Test", "../test").is_err());
        assert!(load(&root, "Wrong", &lap.meta.id).is_err());
        let id = lap.meta.id.clone();
        let wire = serde_json::to_string(&load(&root, "Test", &id).unwrap()).unwrap();
        assert!(!wire.contains("driver") && !wire.contains("steam") && wire.contains("lapTimeMs"));
        lap.meta.id = "ai-other".into();
        save(&root, &lap).unwrap();
        assert_eq!(list(&root, "Test").unwrap().len(), 1);
        delete(&root, "Test", &id).unwrap();
        assert!(list(&root, "Test").unwrap().is_empty());
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    #[test]
    #[ignore = "requires offline LMU grid with driving AI for two laps"]
    fn live_ai_full_laps() {
        let shm = super::super::reader::LmuSharedMemory::open().unwrap();
        let mut grid = Grid::default();
        let mut ticks = 0;
        let mut n = 0;
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(222);
        let temp = std::env::temp_dir().join(format!("pitwall-ai-test-{}", now_epoch_ms()));
        while std::time::Instant::now() < deadline {
            std::thread::sleep(std::time::Duration::from_millis(55));
            let prev = grid.last.map(f64::to_bits).unwrap_or(u64::MAX);
            let Some((s, signals)) = shm.read_with_ai(Some(prev)) else {
                continue;
            };
            if s.scoring_info.m_current_et.to_bits() == prev {
                continue;
            }
            if ticks % 100 == 0 {
                eprintln!("ticks={ticks} ai={} tracking={} invalid={} mode={} net={} countable={} timing={:?}",signals.len(),grid.cars.len(),grid.cars.values().filter(|a|a.invalid).count(),s.scoring_info.m_game_mode,s.scoring_info.m_server_public_ip!=0,s.vehicles.iter().filter(|v|v.m_count_lap_flag==2).count(),s.player_scoring.map(|p|p.m_count_lap_flag));
            }
            ticks += 1;
            for lap in grid.observe(&s, signals) {
                eprintln!(
                    "{} {:.3}s n={} weather={:?} trackTemp={:.1}",
                    lap.meta.car_name,
                    lap.meta.lap_time_ms / 1000.,
                    lap.samples.len(),
                    lap.meta.weather,
                    lap.meta.track_temp_c
                );
                save(&temp, &lap).unwrap();
                let rows = list(&temp, &lap.meta.track_name).unwrap();
                let loaded = load(&temp, &lap.meta.track_name, &rows[0].id).unwrap();
                assert!(loaded.valid());
                n += 1;
            }
            if n >= 3 {
                break;
            }
        }
        let _ = fs::remove_dir_all(&temp);
        assert!(n > 0, "No complete AI lap collected");
    }
}
