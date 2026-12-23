//! Coherent snapshot reader for Le Mans Ultimate's `LMU_Data` shared memory.
//!
//! Unlike the legacy rFactor 2 plugin, `LMU_Data` has no `mVersionUpdateBegin` /
//! `mVersionUpdateEnd` pair. Instead, the Windows reader takes a **witness
//! read**: it samples the scoring clock (`mCurrentET`), the player telemetry
//! clock (`mElapsedTime`), and the vehicle counts/player index both before and
//! after copying the relevant structs, retrying if the game wrote mid-copy.

#![cfg_attr(not(windows), allow(dead_code))]

use super::layout::{LmuScoringInfo, LmuVehicleScoring, LmuVehicleTelemetry};

/// One coherent snapshot of the session scoring info, all active vehicle scoring rows,
/// and the local player's telemetry.
#[derive(Clone)]
pub struct LmuSnapshot {
    pub game_version: i32,
    pub poses: std::collections::HashMap<i32, (super::layout::LmuVect3, [super::layout::LmuVect3; 3])>,
    pub scoring_info: LmuScoringInfo,
    pub player_scoring: Option<LmuVehicleScoring>,
    pub player_telemetry: LmuVehicleTelemetry,
    pub vehicles: Vec<LmuVehicleScoring>,
}

#[cfg(windows)]
mod imp {
    use std::ffi::CString;
    use std::mem::size_of;
    use std::ptr;
    use std::sync::atomic::{fence, Ordering};

    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::Memory::{
        MapViewOfFile, OpenFileMappingA, UnmapViewOfFile, FILE_MAP_READ,
        MEMORY_MAPPED_VIEW_ADDRESS,
    };

    use super::LmuSnapshot;
    use crate::telemetry::lmu::layout::{
        LmuObjectOut, LmuScoringInfo, LmuVehicleScoring, LmuVehicleTelemetry,
        LMU_SHARED_MEMORY_NAME, MAX_MAPPED_VEHICLES, OFF_ACTIVE_VEHICLES, OFF_PLAYER_HAS_VEHICLE,
        OFF_PLAYER_IDX, OFF_SCORING_ET, OFF_SCORING_INFO, OFF_SCORING_NUM_VEHICLES, OFF_TELEM_INFO,
        OFF_VEH_ELAPSED, OFF_VEH_SCORING,
    };

    /// Retries when witnesses move during a copy.
    const MAX_READ_RETRIES: u32 = 5;

    /// Read-only view over LMU's `LMU_Data` Windows file mapping.
    pub struct LmuSharedMemory {
        handle: HANDLE,
        view: MEMORY_MAPPED_VIEW_ADDRESS,
    }

    // The mapping handle + read-only view are exclusively owned by this struct
    // and safe to move across threads (e.g. Tokio worker threads).
    unsafe impl Send for LmuSharedMemory {}

    impl LmuSharedMemory {
        /// Try to open the existing `LMU_Data` shared memory mapping.
        /// Fails while Le Mans Ultimate is not running.
        pub fn open() -> Result<Self, String> {
            let name = CString::new(LMU_SHARED_MEMORY_NAME)
                .map_err(|e| format!("invalid mapping name: {e}"))?;

            // SAFETY: Win32 FFI call with a valid NUL-terminated ASCII name.
            let handle =
                unsafe { OpenFileMappingA(FILE_MAP_READ, 0, name.as_ptr() as *const u8) };
            if handle.is_null() {
                return Err("LMU_Data shared memory not found (is LMU running?)".to_string());
            }

            // SAFETY: `handle` is valid and we request the exact documented mapping size.
            let view =
                unsafe { MapViewOfFile(handle, FILE_MAP_READ, 0, 0, size_of::<LmuObjectOut>()) };
            if view.Value.is_null() {
                unsafe { CloseHandle(handle) };
                return Err("MapViewOfFile failed for LMU_Data".to_string());
            }

            Ok(Self { handle, view })
        }

        #[inline]
        fn base(&self) -> *const u8 {
            self.view.Value as *const u8
        }

        /// Copy `T` from byte offset `offset` inside the mapped view.
        ///
        /// SAFETY: Caller must ensure `offset + size_of::<T>() <= size_of::<LmuObjectOut>()`.
        #[inline]
        unsafe fn read_at<T: Copy>(&self, offset: usize) -> T {
            ptr::read_unaligned(self.base().add(offset) as *const T)
        }

        /// Read a coherent snapshot for the local player, or `None` when the
        /// player is not currently in a car (e.g. main menu / loading screen).
        pub fn read_snapshot(&self) -> Option<LmuSnapshot> {
            self.read_with_ai(None).map(|(snap,_)|snap)
        }

        pub fn read_with_ai(&self,previous:Option<u64>) -> Option<(LmuSnapshot,Vec<super::super::ai::Signal>)> {
            for _ in 0..MAX_READ_RETRIES {
                // SAFETY: All offsets are compile-time verified to lie inside `LmuObjectOut`.
                unsafe {
                    let active_before: u8 = self.read_at(OFF_ACTIVE_VEHICLES);
                    let player_idx_before: u8 = self.read_at(OFF_PLAYER_IDX);
                    let has_veh_before: u8 = self.read_at(OFF_PLAYER_HAS_VEHICLE);

                    let active_count = (active_before as usize).min(MAX_MAPPED_VEHICLES);
                    let player_idx = player_idx_before as usize;
                    if has_veh_before == 0 || player_idx >= active_count {
                        return None;
                    }

                    let telem_off = OFF_TELEM_INFO + player_idx * size_of::<LmuVehicleTelemetry>();
                    let scoring_et_before: f64 = self.read_at(OFF_SCORING_ET);
                    let scoring_num_before: i32 = self.read_at(OFF_SCORING_NUM_VEHICLES);
                    let player_et_before: f64 = self.read_at(telem_off + OFF_VEH_ELAPSED);

                    fence(Ordering::Acquire);

                    let scoring_info: LmuScoringInfo = self.read_at(OFF_SCORING_INFO);
                    let player_telemetry: LmuVehicleTelemetry = self.read_at(telem_off);

                    // Scoring positions update at ~5 Hz. Read the compact pose fields
                    // at telemetry cadence, matching by slot ID, never by row order.
                    let mut signals=Vec::new();
                    let collect=previous.is_some_and(|last|last!=scoring_et_before.to_bits());
                    let mut slots=std::collections::HashMap::new();
                    let mut poses = std::collections::HashMap::with_capacity(active_count);
                    for i in 0..active_count {
                        let base = OFF_TELEM_INFO + i * size_of::<LmuVehicleTelemetry>();
                        let id: i32 = self.read_at(base + std::mem::offset_of!(LmuVehicleTelemetry, m_id));
                        if collect {slots.insert(id,base);}
                        let pos: super::super::layout::LmuVect3 =
                            self.read_at(base + std::mem::offset_of!(LmuVehicleTelemetry, m_pos));
                        let ori = self.read_at(base + std::mem::offset_of!(LmuVehicleTelemetry, m_ori));
                        if pos.x.is_finite() && pos.y.is_finite() && pos.z.is_finite()
                            && (pos.x != 0.0 || pos.z != 0.0) {
                            poses.insert(id, (pos, ori));
                        }
                    }

                    let scoring_count = scoring_num_before.clamp(0, MAX_MAPPED_VEHICLES as i32) as usize;
                    let player_id = player_telemetry.m_id;
                    let mut player_scoring: Option<LmuVehicleScoring> = None;
                    let mut vehicles: Vec<LmuVehicleScoring> = Vec::with_capacity(scoring_count);
                    for i in 0..scoring_count {
                        let off = OFF_VEH_SCORING + i * size_of::<LmuVehicleScoring>();
                        let row: LmuVehicleScoring = self.read_at(off);
                        // Only the telemetry slot identifies the local car unambiguously online.
                        if row.m_id == player_id {
                            player_scoring = Some(row);
                        }
                        let id=row.m_id;
                        if collect && row.m_control==1 && row.m_is_player==0 && id!=player_id {
                            if let Some(base)=slots.get(&id){
                                let t:LmuVehicleTelemetry=self.read_at(*base);
                                if t.m_id==id {signals.push(super::super::ai::Signal::from_telemetry(&t));}
                            }
                        }
                        vehicles.push(row);
                    }

                    fence(Ordering::Acquire);

                    let active_after: u8 = self.read_at(OFF_ACTIVE_VEHICLES);
                    let player_idx_after: u8 = self.read_at(OFF_PLAYER_IDX);
                    let has_veh_after: u8 = self.read_at(OFF_PLAYER_HAS_VEHICLE);
                    let scoring_et_after: f64 = self.read_at(OFF_SCORING_ET);
                    let scoring_num_after: i32 = self.read_at(OFF_SCORING_NUM_VEHICLES);
                    let player_et_after: f64 = self.read_at(telem_off + OFF_VEH_ELAPSED);

                    let coherent = active_before == active_after
                        && player_idx_before == player_idx_after
                        && has_veh_before == has_veh_after
                        && scoring_num_before == scoring_num_after
                        && scoring_et_before.to_bits() == scoring_et_after.to_bits()
                        && player_et_before.to_bits() == player_et_after.to_bits();

                    if coherent {
                        return Some((LmuSnapshot {
                            game_version: self.read_at(std::mem::offset_of!(LmuObjectOut, generic.game_version)),
                            poses,
                            scoring_info,
                            player_scoring,
                            player_telemetry,
                            vehicles,
                        },signals));
                    }
                }
            }
            None
        }
    }

    // Opt-in check on a running offline grid. No names, identifiers, lap files
    // or network calls. Only aggregate availability of local AI signals.
    #[test]
    #[ignore = "requires LMU with local AI opponents on track"]
    fn live_lmu_ai_channels() {
        use std::collections::HashMap;
        use std::time::{Duration, Instant};

        #[derive(Default)]
        struct Ranges {
            speed: (f64, f64),
            brake: (f64, f64),
            throttle: (f64, f64),
            samples: usize,
        }
        impl Ranges {
            fn add(&mut self, speed: f64, brake: f64, throttle: f64) {
                for (range, value) in [
                    (&mut self.speed, speed),
                    (&mut self.brake, brake),
                    (&mut self.throttle, throttle),
                ] {
                    if self.samples == 0 {
                        *range = (value, value);
                    } else {
                        range.0 = range.0.min(value);
                        range.1 = range.1.max(value);
                    }
                }
                self.samples += 1;
            }
        }

        let shm = LmuSharedMemory::open().expect("LMU_Data");
        let mut cars = HashMap::<i32, Ranges>::new();
        let start = Instant::now();
        let mut max_ai = 0;
        let mut frames = 0;
        while start.elapsed() < Duration::from_secs(12) {
            std::thread::sleep(Duration::from_millis(50));
            let Some(snap) = shm.read_snapshot() else { continue };
            frames += 1;
            let ids: std::collections::HashSet<_> = snap.vehicles.iter()
                .filter(|v| v.m_control == 1 && v.m_is_player == 0)
                .map(|v| v.m_id).collect();
            max_ai = max_ai.max(ids.len());
            // SAFETY: the count is bounded by the fixed array length and each
            // complete telemetry record fits within the read-only mapping.
            let count = unsafe { shm.read_at::<u8>(OFF_ACTIVE_VEHICLES) } as usize;
            for i in 0..count.min(MAX_MAPPED_VEHICLES) {
                let offset = OFF_TELEM_INFO + i * size_of::<LmuVehicleTelemetry>();
                let car: LmuVehicleTelemetry = unsafe { shm.read_at(offset) };
                let id = car.m_id;
                if !ids.contains(&id) { continue; }
                let v = car.m_local_vel;
                let speed = v.x.hypot(v.y).hypot(v.z) * 3.6;
                let brake = car.m_unfiltered_brake;
                let throttle = car.m_unfiltered_throttle;
                if speed.is_finite() && (0.0..=1.0).contains(&brake)
                    && (0.0..=1.0).contains(&throttle) {
                    cars.entry(id).or_default().add(speed, brake, throttle);
                }
            }
        }
        let count = |test: fn(&Ranges) -> bool| cars.values()
            .filter(|c| c.samples >= 10 && test(c)).count();
        println!("snapshots={frames} local_ai={max_ai} matched={} varying_speed={} varying_brake={} varying_throttle={} all_three={}",
            cars.len(), count(|c| c.speed.1 - c.speed.0 > 5.0),
            count(|c| c.brake.1 - c.brake.0 > 0.1),
            count(|c| c.throttle.1 - c.throttle.0 > 0.1),
            count(|c| c.speed.1 - c.speed.0 > 5.0 && c.brake.1 - c.brake.0 > 0.1
                && c.throttle.1 - c.throttle.0 > 0.1));
        assert!(max_ai > 0, "No local AI seen. Load an offline grid with AI opponents.");
    }

    impl Drop for LmuSharedMemory {
        fn drop(&mut self) {
            unsafe {
                UnmapViewOfFile(self.view);
                CloseHandle(self.handle);
            }
        }
    }
}

#[cfg(windows)]
pub use imp::LmuSharedMemory;
