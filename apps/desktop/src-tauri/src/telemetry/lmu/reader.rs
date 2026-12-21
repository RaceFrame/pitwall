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
                    let mut poses = std::collections::HashMap::with_capacity(active_count);
                    for i in 0..active_count {
                        let base = OFF_TELEM_INFO + i * size_of::<LmuVehicleTelemetry>();
                        let id: i32 = self.read_at(base + std::mem::offset_of!(LmuVehicleTelemetry, m_id));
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
                        if row.m_is_player != 0 || (player_scoring.is_none() && row.m_id == player_id) {
                            player_scoring = Some(row);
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
                        return Some(LmuSnapshot {
                            poses,
                            scoring_info,
                            player_scoring,
                            player_telemetry,
                            vehicles,
                        });
                    }
                }
            }
            None
        }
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
