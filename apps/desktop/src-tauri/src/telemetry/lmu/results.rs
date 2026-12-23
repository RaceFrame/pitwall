//! Read-only recovery for older multiplayer recordings. LMU writes the result
//! after leaving the server. Only use it to confirm times already in the JSON.
//! Never expose names, server metadata or files to the webview.
use crate::telemetry::{
    model::{SessionType, Source},
    recorder::{has_complete_trace, RecordedSession},
};
use std::{fs, path::PathBuf, time::UNIX_EPOCH};

#[derive(Default)]
pub(crate) struct Results {
    files: Option<Vec<(u64, PathBuf)>>,
}

fn candidates() -> Vec<(u64, PathBuf)> {
    let Ok(settings) = crate::setups::root() else {
        return vec![];
    };
    let Some(user_data) = settings.parent().and_then(|p| p.parent()) else {
        return vec![];
    };
    let Ok(entries) = fs::read_dir(user_data.join("Log/Results")) else {
        return vec![];
    };
    entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if path.extension()?.to_str()? != "xml" {
                return None;
            }
            let meta = entry.metadata().ok()?;
            if !meta.is_file() || meta.len() > 8 * 1024 * 1024 {
                return None;
            }
            let modified = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
            Some((modified.as_secs(), path))
        })
        .collect()
}

// Recognize only the literal, single-line fields emitted by LMU. Ignore
// unfamiliar formats, partial writes and placeholders such as --.----.
fn field<'a>(block: &'a str, tag: &str) -> Option<&'a str> {
    let (_, tail) = block.split_once(&format!("<{tag}>"))?;
    let value = tail.split_once(&format!("</{tag}>"))?.0;
    (!value.contains(['<', '\n', '\r'])).then_some(value)
}

fn matches(session: &RecordedSession, xml: &str) -> Option<Vec<usize>> {
    let (meta, data) = xml.split_once("<Stream>")?;
    let version = field(meta, "GameVersion")?.parse::<f64>().ok()?;
    let start = field(meta, "DateTime")?.parse::<u64>().ok()?;
    let phase = match session.session_type {
        SessionType::Practice => "<Practice",
        SessionType::Qualifying => "<Qualify",
        SessionType::Race => "<Race>",
        SessionType::Unknown => return None,
    };
    if field(meta, "Setting")? != "Multiplayer"
        || field(meta, "TrackCourse")? != session.track_name
        || !meta.lines().any(|line| line.starts_with(phase))
        || (version * 10000.).round() as i32 != session.game_version?
        || start.abs_diff(session.started_at_ms / 1000) > 120
        || !xml.trim_end().ends_with("</rFactorXML>")
    {
        return None;
    }
    let mut matched = None;
    for block in data.split("</Stream>").nth(1)?.split("<Driver>").skip(1) {
        let driver = block.split_once("</Driver>")?.0;
        if field(driver, "CarType") != Some(session.car_name.as_str())
            || field(driver, "isPlayer") != Some("1")
            || field(driver, "ServerScored") != Some("1")
        {
            continue;
        }
        // isPlayer can be true for *every* human online. Require a unique
        // fingerprint of lap numbers, measured times and peak speeds.
        let mut indices = vec![];
        for line in driver.lines().filter(|l| l.starts_with("<Lap num=\"")) {
            if line.contains(" pit=\"1\"") {
                continue;
            }
            let Some((attrs, time)) = line.strip_suffix("</Lap>").and_then(|s| s.split_once('>'))
            else {
                continue;
            };
            let Ok(seconds) = time.parse::<f64>() else {
                continue;
            };
            let attr = |name: &str| {
                attrs
                    .split_once(&format!(" {name}=\""))?
                    .1
                    .split_once('"')
                    .map(|x| x.0)
            };
            let number = attr("num")?.parse::<u32>().ok()?;
            let speed = attr("topspeed")?.parse::<f64>().ok()?;
            let mut rows = session.laps.iter().enumerate().filter(|(_, l)| {
                l.lap_number == number
                    && (l.lap_time_ms - seconds * 1000.).abs() <= 0.15
                    && (l.max_speed_kmh - speed).abs() <= 1.0
                    && has_complete_trace(l)
                    && l.samples.first().is_some_and(|p| p.d < 0.05 && p.t < 2.)
                    && l.samples
                        .last()
                        .is_some_and(|p| p.d > 0.95 && (p.t as f64 - seconds).abs() < 1.5)
            });
            if let Some((i, _)) = rows.next() {
                if rows.next().is_some() || indices.contains(&i) {
                    return None;
                }
                indices.push(i);
            }
        }
        if !indices.is_empty() && matched.replace(indices).is_some() {
            return None;
        }
    }
    matched.filter(|indices| indices.len() >= 2)
}

impl Results {
    pub(crate) fn confirm(&mut self, session: &mut RecordedSession) {
        if session.source != Source::Lmu
            || session.game_version.is_none()
            || !session.laps.iter().any(|lap| !lap.valid)
        {
            return;
        }
        let Some(last) = session.laps.last() else {
            return;
        };
        let Some(start) = last.started_at_ms else {
            return;
        };
        let end = start.saturating_add(last.lap_time_ms as u64) / 1000;
        let mut found = self
            .files
            .get_or_insert_with(candidates)
            .iter()
            .filter(|(at, _)| *at >= end.saturating_sub(10) && *at <= end + 3600)
            .filter_map(|(_, path)| matches(session, &fs::read_to_string(path).ok()?));
        let Some(indices) = found.next() else { return };
        if found.next().is_some() {
            return;
        }
        for i in indices {
            session.laps[i].valid = true;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "requires the local Spa recording and the matching LMU multiplayer log"]
    fn spa_multiplayer_results() {
        let path = PathBuf::from(std::env::var_os("PITWALL_SPA").unwrap());
        let raw = fs::read(&path).unwrap();
        let session: RecordedSession = serde_json::from_slice(&raw).unwrap();
        let dir = path.parent().unwrap();
        let outline = crate::telemetry::recorder::track_outline(
            dir,
            &session.track_name,
            session.game_version,
        )
        .unwrap();
        assert!(outline.len() > 450);
        assert!(
            crate::telemetry::recorder::track_outline(dir, &session.track_name, Some(1234))
                .is_none()
        );
        assert!(crate::telemetry::recorder::track_outline(
            dir,
            "Circuit de Spa-Francorchamps GP",
            session.game_version
        )
        .is_none());
        let loaded = crate::telemetry::recorder::load_session(dir, &session.id).unwrap();
        let valid: Vec<_> = loaded
            .laps
            .iter()
            .filter(|l| l.valid)
            .map(|l| l.lap_number)
            .collect();
        assert_eq!(valid, [5, 9, 10]);
        let row = crate::telemetry::recorder::list_sessions(dir)
            .unwrap()
            .into_iter()
            .find(|row| row.id == session.id)
            .unwrap();
        assert_eq!(row.best_lap_ms, Some(session.laps[6].lap_time_ms));
        assert_eq!(row.reference_lap_ms, row.best_lap_ms);
        assert_eq!(raw, fs::read(path).unwrap());
        let mut wrong = session.clone();
        wrong.car_name.push('X');
        Results::default().confirm(&mut wrong);
        assert!(wrong.laps.iter().all(|l| !l.valid));
        let mut wrong = session.clone();
        wrong.laps.iter_mut().for_each(|l| l.lap_time_ms += 1.);
        Results::default().confirm(&mut wrong);
        assert!(wrong.laps.iter().all(|l| !l.valid));
    }
}
