//! Binary layout of Le Mans Ultimate's native `LMU_Data` shared memory.
//!
//! Mirrors Studio 397's `SharedMemoryInterface.hpp` / `InternalsPlugin.hpp`
//! (shipped under `Le Mans Ultimate\Support\SharedMemoryInterface\`). Every
//! struct is `#[repr(C, packed(4))]` to match the C++ `#pragma pack(push, 4)`
//! layout on Windows x86_64.
//!
//! All C++ `bool` fields are represented as `u8` so reading raw bytes from
//! shared memory can never produce an invalid Rust `bool` bit pattern.

// Every field must remain present to preserve exact C++ byte offsets, even when
// PITWALL does not consume it yet.
#![allow(dead_code)]

use std::mem::{offset_of, size_of};

/// Windows named file-mapping exposed natively by Le Mans Ultimate (v1.2+).
pub const LMU_SHARED_MEMORY_NAME: &str = "LMU_Data";

/// Maximum vehicle slots in `LMU_Data` (104, unlike the legacy rF2 plugin's 128).
pub const MAX_MAPPED_VEHICLES: usize = 104;

/// Windows `MAX_PATH` used in `SharedMemoryPathData`.
pub const MAX_PATH_LENGTH: usize = 260;

#[repr(C, packed(4))]
#[derive(Clone, Copy, Default)]
pub struct LmuVect3 {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuWheel {
    pub m_suspension_deflection: f64,
    pub m_ride_height: f64,
    pub m_susp_force: f64,
    pub m_brake_temp: f64,
    pub m_brake_pressure: f64,
    pub m_rotation: f64,
    pub m_lateral_patch_vel: f64,
    pub m_longitudinal_patch_vel: f64,
    pub m_lateral_ground_vel: f64,
    pub m_longitudinal_ground_vel: f64,
    pub m_camber: f64,
    pub m_lateral_force: f64,
    pub m_longitudinal_force: f64,
    pub m_tire_load: f64,
    pub m_grip_fract: f64,
    /// Tyre pressure in kPa.
    pub m_pressure: f64,
    /// Surface temperatures [left, center, right] in Kelvin.
    pub m_temperature: [f64; 3],
    /// Wear fraction `0.0..=1.0`.
    pub m_wear: f64,
    pub m_terrain_name: [u8; 16],
    pub m_surface_type: u8,
    pub m_flat: u8,
    pub m_detached: u8,
    pub m_static_undeflected_radius: u8,
    pub m_vertical_tire_deflection: f64,
    pub m_wheel_y_location: f64,
    pub m_toe: f64,
    /// Carcass temperature in Kelvin.
    pub m_tire_carcass_temperature: f64,
    /// Inner layer temperatures [left, center, right] in Kelvin.
    pub m_tire_inner_layer_temperature: [f64; 3],
    /// Optimal temperature in °C.
    pub m_optimal_temp: f32,
    pub m_compound_index: u8,
    pub m_compound_type: u8,
    pub m_expansion: [u8; 18],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuVehicleTelemetry {
    pub m_id: i32,
    pub m_delta_time: f64,
    pub m_elapsed_time: f64,
    pub m_lap_number: i32,
    pub m_lap_start_et: f64,
    pub m_vehicle_name: [u8; 64],
    pub m_track_name: [u8; 64],
    pub m_pos: LmuVect3,
    pub m_local_vel: LmuVect3,
    pub m_local_accel: LmuVect3,
    pub m_ori: [LmuVect3; 3],
    pub m_local_rot: LmuVect3,
    pub m_local_rot_accel: LmuVect3,
    /// -1 = reverse, 0 = neutral, 1+ = forward gears.
    pub m_gear: i32,
    pub m_engine_rpm: f64,
    pub m_engine_water_temp: f64,
    pub m_engine_oil_temp: f64,
    pub m_clutch_rpm: f64,
    /// 0.0..=1.0
    pub m_unfiltered_throttle: f64,
    /// 0.0..=1.0
    pub m_unfiltered_brake: f64,
    /// -1.0..=1.0 (left to right)
    pub m_unfiltered_steering: f64,
    /// 0.0..=1.0
    pub m_unfiltered_clutch: f64,
    pub m_filtered_throttle: f64,
    pub m_filtered_brake: f64,
    pub m_filtered_steering: f64,
    pub m_filtered_clutch: f64,
    pub m_steering_shaft_torque: f64,
    pub m_front_3rd_deflection: f64,
    pub m_rear_3rd_deflection: f64,
    pub m_front_wing_height: f64,
    pub m_front_ride_height: f64,
    pub m_rear_ride_height: f64,
    pub m_drag: f64,
    pub m_front_downforce: f64,
    pub m_rear_downforce: f64,
    /// Remaining fuel in litres.
    pub m_fuel: f64,
    pub m_engine_max_rpm: f64,
    pub m_scheduled_stops: u8,
    pub m_overheating: u8,
    pub m_detached: u8,
    pub m_headlights: u8,
    pub m_dent_severity: [u8; 8],
    pub m_last_impact_et: f64,
    pub m_last_impact_magnitude: f64,
    pub m_last_impact_pos: LmuVect3,
    pub m_engine_torque: f64,
    pub m_current_sector: i32,
    pub m_speed_limiter: u8,
    pub m_max_gears: u8,
    pub m_front_tire_compound_index: u8,
    pub m_rear_tire_compound_index: u8,
    pub m_fuel_capacity: f64,
    pub m_front_flap_activated: u8,
    pub m_rear_flap_activated: u8,
    pub m_rear_flap_legal_status: u8,
    pub m_ignition_starter: u8,
    pub m_front_tire_compound_name: [u8; 18],
    pub m_rear_tire_compound_name: [u8; 18],
    pub m_speed_limiter_available: u8,
    pub m_anti_stall_activated: u8,
    pub m_unused: [u8; 2],
    pub m_visual_steering_wheel_range: f32,
    pub m_rear_brake_bias: f64,
    pub m_turbo_boost_pressure: f64,
    pub m_physics_to_graphics_offset: [f32; 3],
    pub m_physical_steering_wheel_range: f32,
    /// Delta vs personal best lap in seconds (negative = faster).
    pub m_delta_best: f64,
    pub m_battery_charge_fraction: f64,
    pub m_electric_boost_motor_torque: f64,
    pub m_electric_boost_motor_rpm: f64,
    pub m_electric_boost_motor_temperature: f64,
    pub m_electric_boost_water_temperature: f64,
    pub m_electric_boost_motor_state: u8,
    pub m_lap_invalidated: u8,
    pub m_abs_active: u8,
    pub m_tc_active: u8,
    pub m_speed_limiter_active: u8,
    pub m_wiper_state: u8,
    pub m_tc: u8,
    pub m_tc_max: u8,
    pub m_tc_slip: u8,
    pub m_tc_slip_max: u8,
    pub m_tc_cut: u8,
    pub m_tc_cut_max: u8,
    pub m_abs: u8,
    pub m_abs_max: u8,
    pub m_motor_map: u8,
    pub m_motor_map_max: u8,
    pub m_migration: u8,
    pub m_migration_max: u8,
    pub m_front_anti_sway: u8,
    pub m_front_anti_sway_max: u8,
    pub m_rear_anti_sway: u8,
    pub m_rear_anti_sway_max: u8,
    pub m_lift_and_coast_progress: u8,
    pub m_track_limits_steps: u8,
    pub m_regen: f32,
    pub m_state_of_charge: f32,
    pub m_virtual_energy: f32,
    pub m_time_gap_car_ahead: f32,
    pub m_time_gap_car_behind: f32,
    pub m_time_gap_place_ahead: f32,
    pub m_time_gap_place_behind: f32,
    pub m_vehicle_model: [u8; 30],
    pub m_vehicle_class: u8,
    pub m_vehicle_championship: u8,
    pub m_expansion: [u8; 20],
    /// Ordered `[FL, FR, RL, RR]`.
    pub m_wheels: [LmuWheel; 4],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuVehicleScoring {
    pub m_id: i32,
    pub m_driver_name: [u8; 32],
    pub m_vehicle_name: [u8; 64],
    pub m_total_laps: i16,
    pub m_sector: i8,
    pub m_finish_status: i8,
    pub m_lap_dist: f64,
    pub m_path_lateral: f64,
    pub m_track_edge: f64,
    pub m_best_sector1: f64,
    pub m_best_sector2: f64,
    pub m_best_lap_time: f64,
    pub m_last_sector1: f64,
    pub m_last_sector2: f64,
    pub m_last_lap_time: f64,
    pub m_cur_sector1: f64,
    pub m_cur_sector2: f64,
    pub m_num_pitstops: i16,
    pub m_num_penalties: i16,
    pub m_is_player: u8,
    pub m_control: i8,
    pub m_in_pits: u8,
    pub m_place: u8,
    pub m_vehicle_class: [u8; 32],
    pub m_time_behind_next: f64,
    pub m_laps_behind_next: i32,
    pub m_time_behind_leader: f64,
    pub m_laps_behind_leader: i32,
    pub m_lap_start_et: f64,
    pub m_pos: LmuVect3,
    pub m_local_vel: LmuVect3,
    pub m_local_accel: LmuVect3,
    pub m_ori: [LmuVect3; 3],
    pub m_local_rot: LmuVect3,
    pub m_local_rot_accel: LmuVect3,
    pub m_headlights: u8,
    pub m_pit_state: u8,
    pub m_server_scored: u8,
    pub m_individual_phase: u8,
    pub m_qualification: i32,
    pub m_time_into_lap: f64,
    pub m_estimated_lap_time: f64,
    pub m_pit_group: [u8; 24],
    pub m_flag: u8,
    pub m_under_yellow: u8,
    pub m_count_lap_flag: u8,
    pub m_in_garage_stall: u8,
    pub m_upgrade_pack: [u8; 16],
    pub m_pit_lap_dist: f32,
    pub m_best_lap_sector1: f32,
    pub m_best_lap_sector2: f32,
    pub m_steam_id: u64,
    pub m_veh_filename: [u8; 32],
    pub m_attack_mode: i16,
    pub m_fuel_fraction: u8,
    pub m_drs_state: u8,
    pub m_expansion: [u8; 4],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuScoringInfo {
    pub m_track_name: [u8; 64],
    pub m_session: i32,
    pub m_current_et: f64,
    pub m_end_et: f64,
    pub m_max_laps: i32,
    pub m_lap_dist: f64,
    pub m_results_stream_pointer: [u8; 8],
    pub m_num_vehicles: i32,
    pub m_game_phase: u8,
    pub m_yellow_flag_state: i8,
    pub m_sector_flag: [u8; 3],
    pub m_start_light: u8,
    pub m_num_red_lights: u8,
    pub m_in_realtime: u8,
    pub m_player_name: [u8; 32],
    pub m_plr_file_name: [u8; 64],
    pub m_dark_cloud: f64,
    pub m_raining: f64,
    pub m_ambient_temp: f64,
    pub m_track_temp: f64,
    pub m_wind: LmuVect3,
    pub m_min_path_wetness: f64,
    pub m_max_path_wetness: f64,
    pub m_game_mode: u8,
    pub m_is_password_protected: u8,
    pub m_server_port: u16,
    pub m_server_public_ip: u32,
    pub m_max_players: i32,
    pub m_server_name: [u8; 32],
    pub m_start_et: f32,
    pub m_avg_path_wetness: f64,
    pub m_session_time_remaining: f32,
    pub m_time_of_day: f32,
    pub m_is_fixed_setup: u8,
    pub m_track_grip_level: u8,
    pub m_cloud_coverage: u8,
    pub m_track_limits_steps_per_penalty: u8,
    pub m_track_limits_steps_per_point: u8,
    pub m_expansion: [u8; 187],
    pub m_vehicle_pointer: [u8; 8],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuApplicationState {
    pub m_app_window: u64,
    pub m_width: u32,
    pub m_height: u32,
    pub m_refresh_rate: u32,
    pub m_windowed: u32,
    pub m_options_location: u8,
    pub m_options_page: [u8; 31],
    pub m_expansion: [u8; 204],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuEvent {
    pub sme_enter: u32,
    pub sme_exit: u32,
    pub sme_startup: u32,
    pub sme_shutdown: u32,
    pub sme_load: u32,
    pub sme_unload: u32,
    pub sme_start_session: u32,
    pub sme_end_session: u32,
    pub sme_enter_realtime: u32,
    pub sme_exit_realtime: u32,
    pub sme_update_scoring: u32,
    pub sme_update_telemetry: u32,
    pub sme_init_application: u32,
    pub sme_uninit_application: u32,
    pub sme_set_environment: u32,
    pub sme_ffb: u32,
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuGeneric {
    pub events: LmuEvent,
    pub game_version: i32,
    pub ffb_torque: f32,
    pub app_info: LmuApplicationState,
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuPathData {
    pub user_data: [u8; MAX_PATH_LENGTH],
    pub custom_variables: [u8; MAX_PATH_LENGTH],
    pub steward_results: [u8; MAX_PATH_LENGTH],
    pub player_profile: [u8; MAX_PATH_LENGTH],
    pub plugins_folder: [u8; MAX_PATH_LENGTH],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuScoringData {
    pub scoring_info: LmuScoringInfo,
    pub scoring_stream_size: [u8; 12],
    pub veh_scoring_info: [LmuVehicleScoring; MAX_MAPPED_VEHICLES],
    pub scoring_stream: [u8; 65536],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuTelemetryData {
    pub active_vehicles: u8,
    pub player_vehicle_idx: u8,
    pub player_has_vehicle: u8,
    pub telem_info: [LmuVehicleTelemetry; MAX_MAPPED_VEHICLES],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
pub struct LmuObjectOut {
    pub generic: LmuGeneric,
    pub paths: LmuPathData,
    pub scoring: LmuScoringData,
    pub telemetry: LmuTelemetryData,
}

// ----------------------------------------------------------------------
// Compile-time layout assertions (verified against SharedMemoryInterface.hpp)
// ----------------------------------------------------------------------

const _: () = assert!(size_of::<LmuVect3>() == 24);
const _: () = assert!(size_of::<LmuWheel>() == 260);
const _: () = assert!(size_of::<LmuVehicleTelemetry>() == 1_888);
const _: () = assert!(size_of::<LmuVehicleScoring>() == 584);
const _: () = assert!(size_of::<LmuScoringInfo>() == 548);
const _: () = assert!(size_of::<LmuApplicationState>() == 260);
const _: () = assert!(size_of::<LmuEvent>() == 64);
const _: () = assert!(size_of::<LmuGeneric>() == 332);
const _: () = assert!(size_of::<LmuPathData>() == 1_300);
const _: () = assert!(size_of::<LmuScoringData>() == 126_832);
const _: () = assert!(size_of::<LmuTelemetryData>() == 196_356);
const _: () = assert!(size_of::<LmuObjectOut>() == 324_820);

// ----------------------------------------------------------------------
// Byte offsets used by the partial-copy reader
// ----------------------------------------------------------------------

pub const OFF_SCORING_INFO: usize =
    offset_of!(LmuObjectOut, scoring) + offset_of!(LmuScoringData, scoring_info);
pub const OFF_SCORING_ET: usize = OFF_SCORING_INFO + offset_of!(LmuScoringInfo, m_current_et);
pub const OFF_SCORING_NUM_VEHICLES: usize =
    OFF_SCORING_INFO + offset_of!(LmuScoringInfo, m_num_vehicles);
pub const OFF_VEH_SCORING: usize =
    offset_of!(LmuObjectOut, scoring) + offset_of!(LmuScoringData, veh_scoring_info);

pub const OFF_ACTIVE_VEHICLES: usize =
    offset_of!(LmuObjectOut, telemetry) + offset_of!(LmuTelemetryData, active_vehicles);
pub const OFF_PLAYER_IDX: usize =
    offset_of!(LmuObjectOut, telemetry) + offset_of!(LmuTelemetryData, player_vehicle_idx);
pub const OFF_PLAYER_HAS_VEHICLE: usize =
    offset_of!(LmuObjectOut, telemetry) + offset_of!(LmuTelemetryData, player_has_vehicle);
pub const OFF_TELEM_INFO: usize =
    offset_of!(LmuObjectOut, telemetry) + offset_of!(LmuTelemetryData, telem_info);
pub const OFF_VEH_ELAPSED: usize = offset_of!(LmuVehicleTelemetry, m_elapsed_time);

/// Decode a NUL-terminated C byte buffer into a trimmed Rust `String`.
pub fn cstr_to_string(buf: &[u8]) -> String {
    let end = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
    String::from_utf8_lossy(&buf[..end]).trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn top_level_offsets_match_shared_memory_interface() {
        assert_eq!(offset_of!(LmuObjectOut, generic), 0);
        assert_eq!(offset_of!(LmuObjectOut, paths), 332);
        assert_eq!(offset_of!(LmuObjectOut, scoring), 1_632);
        assert_eq!(offset_of!(LmuObjectOut, telemetry), 128_464);

        assert_eq!(offset_of!(LmuScoringData, scoring_info), 0);
        assert_eq!(offset_of!(LmuScoringData, scoring_stream_size), 548);
        assert_eq!(offset_of!(LmuScoringData, veh_scoring_info), 560);
        assert_eq!(offset_of!(LmuScoringData, scoring_stream), 61_296);

        assert_eq!(offset_of!(LmuTelemetryData, active_vehicles), 0);
        assert_eq!(offset_of!(LmuTelemetryData, player_vehicle_idx), 1);
        assert_eq!(offset_of!(LmuTelemetryData, player_has_vehicle), 2);
        assert_eq!(offset_of!(LmuTelemetryData, telem_info), 4);
    }

    #[test]
    fn partial_copy_offsets_stay_within_mapping() {
        let total = size_of::<LmuObjectOut>();
        assert_eq!(OFF_SCORING_INFO, 1_632);
        assert_eq!(OFF_VEH_SCORING, 1_632 + 560);
        assert_eq!(OFF_ACTIVE_VEHICLES, 128_464);
        assert_eq!(OFF_PLAYER_IDX, 128_465);
        assert_eq!(OFF_PLAYER_HAS_VEHICLE, 128_466);
        assert_eq!(OFF_TELEM_INFO, 128_468);
        assert_eq!(
            OFF_TELEM_INFO + size_of::<LmuVehicleTelemetry>() * MAX_MAPPED_VEHICLES,
            total
        );
    }

    #[test]
    fn cstr_helper_stops_at_nul_and_trims() {
        let mut buf = [0u8; 16];
        buf[..12].copy_from_slice(b"  Le Mans \0X");
        assert_eq!(cstr_to_string(&buf), "Le Mans");
        assert_eq!(cstr_to_string(&[0u8; 4]), "");
    }
}
