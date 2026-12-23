//! LMU's local WebUI supplies circuit geometry before the first lap.
//! Only used by the overlay's one-shot command, never the telemetry poller.
use serde::{de::DeserializeOwned, Deserialize};
use std::{
    fs,
    io::{Read, Write},
    net::{Ipv4Addr, SocketAddr, TcpStream},
    time::{Duration, Instant},
};

fn webui() -> Option<SocketAddr> {
    let path = crate::setups::root().ok()?.parent()?.join("Settings.JSON");
    let settings: serde_json::Value = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    let config = &settings["Miscellaneous"];
    match config["WebUI bind"].as_str()? {
        "localhost" | "127.0.0.1" | "0.0.0.0" => {}
        _ => return None,
    }
    let port = u16::try_from(config["WebUI port"].as_u64()?).ok()?;
    (port != 0).then(|| (Ipv4Addr::LOCALHOST, port).into())
}

// LMU 1.5000 sends uncompressed JSON with a Content-Length, even though its
// MIME type is text/plain. No redirects, proxies or non-loopback connections.
fn get<T: DeserializeOwned>(addr: SocketAddr, route: &'static str) -> Option<T> {
    const LIMIT: usize = 1024 * 1024;
    let timeout = Duration::from_millis(450);
    let deadline = Instant::now() + timeout;
    let mut socket = TcpStream::connect_timeout(&addr, timeout).ok()?;
    socket.set_write_timeout(Some(timeout)).ok()?;
    write!(
        socket,
        "GET /rest/watch/{route} HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n"
    )
    .ok()?;
    let mut bytes = Vec::new();
    let mut body = None;
    let mut buf = [0; 8192];
    loop {
        socket
            .set_read_timeout(Some(deadline.checked_duration_since(Instant::now())?))
            .ok()?;
        let n = socket.read(&mut buf).ok()?;
        if n == 0 {
            return None;
        }
        bytes.extend_from_slice(&buf[..n]);
        if body.is_none() {
            if let Some(i) = bytes.windows(4).position(|w| w == b"\r\n\r\n") {
                let header = std::str::from_utf8(&bytes[..i]).ok()?;
                if header.lines().next()?.split_whitespace().nth(1)? != "200" {
                    return None;
                }
                let size = header.lines().find_map(|line| {
                    let (key, value) = line.split_once(':')?;
                    if !key.eq_ignore_ascii_case("Content-Length") {
                        return None;
                    }
                    value.trim().parse::<usize>().ok()
                })?;
                if size == 0 || size > LIMIT {
                    return None;
                }
                body = Some((i + 4, size));
            } else if bytes.len() > 8192 {
                return None;
            }
        }
        if let Some((start, len)) = body {
            if let Some(json) = bytes.get(start..start + len) {
                return serde_json::from_slice(json).ok();
            }
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionInfo {
    track_name: String,
    lap_distance: f64,
}

#[derive(Deserialize)]
struct MapPoint {
    r#type: i32,
    x: f32,
    z: f32,
}

fn main_loop(map: Vec<MapPoint>, distance: f64) -> Option<Vec<[f32; 2]>> {
    // Type 0 is the main course. The remaining lines include pit lanes and stalls.
    let points: Vec<_> = map
        .into_iter()
        .filter(|p| p.r#type == 0)
        .map(|p| [p.x, p.z])
        .collect();
    if !(60..=10_000).contains(&points.len()) || !(500.0..=50_000.0).contains(&distance) {
        return None;
    }
    let mut previous = *points.last()?;
    let mut length = 0.0;
    for &p in &points {
        let step = (p[0] - previous[0]).hypot(p[1] - previous[1]);
        if !step.is_finite() || step > 120.0 {
            return None;
        }
        length += f64::from(step);
        previous = p;
    }
    ((length / distance - 1.0).abs() < 0.05).then_some(points)
}

pub(crate) fn load(track: &str) -> Option<Vec<[f32; 2]>> {
    let addr = webui()?;
    let before: SessionInfo = get(addr, "sessionInfo")?;
    if before.track_name != track {
        return None;
    }
    let points = main_loop(get(addr, "trackmap")?, before.lap_distance)?;
    let after: SessionInfo = get(addr, "sessionInfo")?;
    (after.track_name == track && before.lap_distance == after.lap_distance).then_some(points)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_continuous_main_circuit_of_the_expected_length_is_accepted() {
        let ring = || {
            (0..200)
                .map(|i| {
                    let a = std::f32::consts::TAU * i as f32 / 200.;
                    MapPoint {
                        r#type: 0,
                        x: 200. * a.cos(),
                        z: 200. * a.sin(),
                    }
                })
                .collect::<Vec<_>>()
        };
        let mut map = ring();
        map.push(MapPoint {
            r#type: 1,
            x: 999.,
            z: 999.,
        });
        assert_eq!(main_loop(map, 1257.).unwrap().len(), 200);
        assert!(main_loop(ring(), 6000.).is_none());
        assert!(main_loop(ring().into_iter().take(170).collect(), 1070.).is_none());
        assert!(main_loop(vec![], 1257.).is_none());
    }

    #[test]
    #[ignore = "requires LMU with a loaded track and local WebUI"]
    fn live_lmu_outline() {
        let addr = webui().expect("local WebUI settings");
        let session: SessionInfo = get(addr, "sessionInfo").expect("active session");
        let points = load(&session.track_name).expect("current circuit");
        println!(
            "{}: {} main course points, {:.0} m",
            session.track_name,
            points.len(),
            session.lap_distance
        );
        assert!(load("wrong layout").is_none());
    }
}
