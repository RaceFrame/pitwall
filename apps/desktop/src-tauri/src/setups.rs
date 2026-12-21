//! LMU saved setups only. No shell, arbitrary paths or in-place writes.
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
};

type Result<T> = std::result::Result<T, String>;
const SETTINGS: &str = "UserData/player/Settings";
const LIMIT: u64 = 512 * 1024;

pub(crate) fn root() -> Result<PathBuf> {
    if let Some(dir) = std::env::var_os("PITWALL_LMU_ROOT") {
        let path = PathBuf::from(dir).join(SETTINGS);
        if path.is_absolute() && path.is_dir() {
            return Ok(path);
        }
        return Err(
            "Invalid PITWALL_LMU_ROOT. Select the Le Mans Ultimate installation folder.".into(),
        );
    }
    let mut libraries = Vec::new();
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        if let Ok(key) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
            if let Ok(dir) = key.get_value::<String, _>("SteamPath") {
                libraries.push(PathBuf::from(dir))
            }
        }
    }
    if let Some(base) = std::env::var_os("ProgramFiles(x86)") {
        libraries.push(PathBuf::from(base).join("Steam"))
    }
    libraries.push(PathBuf::from("C:/Program Files (x86)/Steam"));
    for steam in libraries.clone() {
        if let Ok(vdf) = fs::read_to_string(steam.join("steamapps/libraryfolders.vdf")) {
            for line in vdf.lines() {
                let parts: Vec<_> = line.split('"').collect();
                if parts.get(1) == Some(&"path") && parts.len() > 3 {
                    let lib = PathBuf::from(parts[3].replace("\\\\", "\\"));
                    if lib.is_absolute() {
                        libraries.push(lib)
                    }
                }
            }
        }
    }
    libraries
        .into_iter()
        .map(|p| p.join("steamapps/common/Le Mans Ultimate").join(SETTINGS))
        .find(|p| p.is_dir())
        .ok_or_else(|| {
            "LMU settings not found. Save a setup in LMU or set PITWALL_LMU_ROOT.".into()
        })
}

fn safe(s: &str) -> bool {
    let stem = s
        .split('.')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase();
    !stem.is_empty()
        && !s.ends_with(['.', ' '])
        && !s
            .chars()
            .any(|c| c.is_control() || "<>:\"/\\|?*".contains(c))
        && !matches!(
            stem.as_str(),
            "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
        )
        && !(stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit())
}
fn check(path: &Path, dir: bool) -> Result<()> {
    let meta = fs::symlink_metadata(path).map_err(|_| "Setup or circuit not found.")?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return Err("Linked setup path refused.".into());
        }
    }
    if meta.is_symlink() || (dir && !meta.is_dir()) || (!dir && !meta.is_file()) {
        return Err("Invalid setup path.".into());
    }
    Ok(())
}
fn folder(root: &Path, track: &str) -> Result<PathBuf> {
    if !safe(track) {
        return Err("Invalid circuit folder.".into());
    }
    check(root, true)?;
    let path = root.join(track);
    check(&path, true)?;
    Ok(path)
}
fn load(root: &Path, track: &str, file: &str) -> Result<String> {
    if !safe(file) || !file.to_ascii_lowercase().ends_with(".svm") {
        return Err("Expected one .svm filename.".into());
    }
    let path = folder(root, track)?.join(file);
    check(&path, false)?;
    let mut s = String::new();
    fs::File::open(path)
        .map_err(|_| "Could not open setup.")?
        .take(LIMIT + 1)
        .read_to_string(&mut s)
        .map_err(|_| "Expected an LMU text setup (UTF-8).")?;
    if s.len() as u64 > LIMIT || s.contains('\0') {
        return Err("Unsupported setup data.".into());
    }
    Ok(s)
}
fn vehicle(s: &str) -> Option<&str> {
    s.trim_start_matches('\u{feff}')
        .lines()
        .find_map(|l| {
            l.trim()
                .strip_prefix("VehicleClassSetting=\"")?
                .strip_suffix('"')
        })
        .filter(|v| !v.is_empty() && v.len() < 180)
}
#[derive(Serialize)]
pub struct Item {
    track: String,
    file: String,
    vehicle: Option<String>,
}
#[derive(Serialize)]
pub struct Library {
    tracks: Vec<String>,
    items: Vec<Item>,
}
pub(crate) fn list(root: &Path) -> Result<Library> {
    check(root, true)?;
    let mut tracks = Vec::new();
    let mut items = Vec::new();
    for dir in fs::read_dir(root)
        .map_err(|_| "Cannot read LMU Settings.")?
        .flatten()
    {
        let track = dir.file_name().to_string_lossy().to_string();
        if track.eq_ignore_ascii_case("showroom") {
            continue;
        }
        let Ok(path) = folder(root, &track) else {
            continue;
        };
        let Ok(files) = fs::read_dir(path) else {
            continue;
        };
        tracks.push(track.clone());
        for entry in files.flatten() {
            let file = entry.file_name().to_string_lossy().to_string();
            if !file.to_ascii_lowercase().ends_with(".svm")
                || !safe(&file)
                || check(&entry.path(), false).is_err()
            {
                continue;
            }
            let car = load(root, &track, &file)
                .ok()
                .and_then(|s| vehicle(&s).map(str::to_owned));
            items.push(Item {
                track: track.clone(),
                file,
                vehicle: car,
            });
        }
    }
    tracks.sort();
    items.sort_by(|a, b| (&a.track, &a.file).cmp(&(&b.track, &b.file)));
    Ok(Library { tracks, items })
}
#[derive(Serialize, Debug)]
pub struct Setting {
    pub index: u16,
    label: String,
    editable: bool,
}
#[derive(Serialize)]
pub struct Setup {
    revision: String,
    vehicle: String,
    symmetric: bool,
    settings: BTreeMap<String, Setting>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Draft {
    pub revision: Option<String>,
    pub track: String,
    pub file: String,
    pub name: String,
    #[serde(default)]
    pub destination: Option<String>,
    pub changes: BTreeMap<String, u16>,
}

fn parse(s: &str) -> Result<(Setup, BTreeMap<usize, String>)> {
    let car = vehicle(s).ok_or("Missing LMU vehicle class.")?.to_owned();
    let mut settings = BTreeMap::new();
    let mut lines = BTreeMap::new();
    let mut section = "";
    let mut symmetric = false;
    for (i, line) in s.lines().enumerate() {
        let line = line.trim();
        if let Some(group) = line.strip_prefix('[').and_then(|v| v.strip_suffix(']')) {
            section = group;
            continue;
        }
        if section.is_empty() || line.starts_with("//") {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim();
        let (raw, label) = value.split_once("//").unwrap_or((value, ""));
        if section == "GENERAL" && key == "Symmetric" {
            symmetric = raw.trim() == "1"
        }
        if !key.ends_with("Setting") || !key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            continue;
        }
        let Ok(index) = raw.trim().parse::<u16>() else {
            continue;
        };
        let label = label.trim().to_owned();
        let editable = !matches!(
            label.to_ascii_lowercase().as_str(),
            "non-adjustable" | "n/a" | "fixed" | "non réglable" | "disponible" | "available"
        ) && !matches!(key, "FuelCapacitySetting" | "NumPitstopsSetting")
            && !key.starts_with("Pitstop");
        let id = format!("{section}.{key}");
        if settings
            .insert(
                id.clone(),
                Setting {
                    index,
                    label,
                    editable,
                },
            )
            .is_some()
        {
            return Err(format!("Duplicate field {id}"));
        }
        lines.insert(i, id);
    }
    if settings.is_empty() {
        return Err("No numeric LMU settings.".into());
    }
    Ok((
        Setup {
            revision: {
                use std::hash::{DefaultHasher, Hash, Hasher};
                let mut hasher = DefaultHasher::new();
                s.hash(&mut hasher);
                format!("{:016x}", hasher.finish())
            },
            vehicle: car,
            symmetric,
            settings,
        },
        lines,
    ))
}
pub(crate) fn read(root: &Path, track: &str, file: &str) -> Result<Setup> {
    Ok(parse(&load(root, track, file)?)?.0)
}

#[derive(Serialize)]
pub struct Preview {
    track: String,
    file: String,
    vehicle: String,
    changes: BTreeMap<String, [u16; 2]>,
}

pub(crate) fn variant(root: &Path, draft: Draft, write: bool) -> Result<Preview> {
    let track = draft.destination.unwrap_or_else(|| draft.track.clone());
    let dir = folder(root, &track)?;
    let name = draft.name.trim();
    if !safe(name) || name.len() > 100 || name.to_ascii_lowercase().ends_with(".svm") {
        return Err("Choose a short filename without .svm or path characters.".into());
    }
    let file = format!("{name}.svm");
    let path = dir.join(&file);
    if path.try_exists().map_err(|_| "Cannot check destination.")? {
        return Err("This name already exists. Choose a new name.".into());
    }
    let source = load(root, &draft.track, &draft.file)?;
    let (setup, lines) = parse(&source)?;
    if draft
        .revision
        .as_ref()
        .is_some_and(|rev| rev != &setup.revision)
    {
        return Err("Base setup changed. Refresh and review the new values.".into());
    }
    let mut edits = draft.changes.clone();
    if setup.symmetric {
        for (id, value) in &draft.changes {
            let Some((side, key)) = id.split_once('.') else {
                continue;
            };
            let other = match side {
                "FRONTLEFT" => "FRONTRIGHT",
                "FRONTRIGHT" => "FRONTLEFT",
                "REARLEFT" => "REARRIGHT",
                "REARRIGHT" => "REARLEFT",
                _ => continue,
            };
            let twin = format!("{other}.{key}");
            if edits.insert(twin, *value).is_some_and(|n| n != *value) {
                return Err("Conflicting left/right edits on a symmetric setup.".into());
            }
        }
    }
    let mut changes = BTreeMap::new();
    for (key, value) in edits {
        let old = setup
            .settings
            .get(&key)
            .ok_or_else(|| format!("Unknown field {key}"))?;
        if !old.editable {
            return Err(format!("Locked field {key}"));
        }
        if key == "GENERAL.VirtualEnergySetting" && value > 100 {
            return Err("Virtual Energy must be 0–100.".into());
        }
        if old.index != value {
            changes.insert(key, [old.index, value]);
        }
    }
    let mut out = String::with_capacity(source.len());
    for (i, line) in source.split_inclusive('\n').enumerate() {
        if let Some(pair) = lines.get(&i).and_then(|id| changes.get(id)) {
            let (prefix, _) = line.split_once('=').ok_or("Malformed field.")?;
            out.push_str(&format!("{prefix}={}", pair[1]));
            out.push_str(&line[line.trim_end_matches(['\r', '\n']).len()..]);
        } else {
            out.push_str(line)
        }
    }
    if write {
        let mut tmp = tempfile::Builder::new()
            .prefix(".pitwall-")
            .tempfile_in(&dir)
            .map_err(|_| "LMU folder is not writable.")?;
        tmp.write_all(out.as_bytes())
            .and_then(|_| tmp.as_file().sync_all())
            .map_err(|_| "Could not save variant.")?;
        tmp.persist_noclobber(path)
            .map_err(|_| "Cannot create variant. Check name and permissions.")?;
    }
    Ok(Preview {
        track,
        file,
        vehicle: setup.vehicle,
        changes,
    })
}

#[tauri::command]
pub fn setup_list() -> Result<Library> {
    list(&root()?)
}
#[tauri::command]
pub fn setup_read(track: String, file: String) -> Result<Setup> {
    read(&root()?, &track, &file)
}
#[tauri::command]
pub fn setup_preview(draft: Draft) -> Result<Preview> {
    variant(&root()?, draft, false)
}
#[tauri::command]
pub fn setup_create(draft: Draft) -> Result<Preview> {
    variant(&root()?, draft, true)
}

#[cfg(test)]
mod tests {
    use super::*;
    const TEXT:&str="VehicleClassSetting=\"Test HYP\"\r\n[GENERAL]\r\nSymmetric=1\r\nNotes=\"café\"\r\n[FRONTLEFT]\r\nSpringSetting=2//3\r\n[FRONTRIGHT]\r\nSpringSetting=2//3\r\n[ENGINE]\r\nBoostSetting=0//Fixed\r\n";
    fn fixture() -> (tempfile::TempDir, Draft) {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join("Monza");
        fs::create_dir(&dir).unwrap();
        fs::write(dir.join("base.svm"), TEXT).unwrap();
        let draft = Draft {
            track: "Monza".into(),
            file: "base.svm".into(),
            name: "copy".into(),
            destination: None,
            revision: None,
            changes: BTreeMap::new(),
        };
        (root, draft)
    }
    #[test]
    fn previews_mirrored_changes_and_preserves_original() {
        let (root, mut draft) = fixture();
        draft.changes.insert("FRONTLEFT.SpringSetting".into(), 3);
        let result = variant(root.path(), draft, false).unwrap();
        assert_eq!(result.changes.len(), 2);
        assert!(!root.path().join("Monza/copy.svm").exists());
        let (root, mut draft) = fixture();
        draft.changes.insert("FRONTLEFT.SpringSetting".into(), 3);
        variant(root.path(), draft, true).unwrap();
        assert_eq!(
            load(root.path(), "Monza", "copy.svm").unwrap(),
            TEXT.replace("SpringSetting=2//3", "SpringSetting=3")
        );
        assert_eq!(load(root.path(), "Monza", "base.svm").unwrap(), TEXT);
    }
    #[test]
    fn rejects_invalid_destinations_and_stale_edits() {
        let (root, mut draft) = fixture();
        draft.revision = Some("old".into());
        assert!(variant(root.path(), draft, true).is_err());
        for name in ["..", "con", "foo/bar", "x\\y", "a:b", "base", "copy.svm"] {
            let (root, mut draft) = fixture();
            draft.name = name.into();
            assert!(variant(root.path(), draft, true).is_err());
        }
        assert!(read(root.path(), "..", "base.svm").is_err());
    }
    #[test]
    fn rejects_unknown_locked_and_conflicting_fields() {
        for key in [
            "WINGS.TypoSetting",
            "ENGINE.BoostSetting",
            "FRONTRIGHT.SpringSetting",
        ] {
            let (root, mut draft) = fixture();
            draft.changes.insert("FRONTLEFT.SpringSetting".into(), 3);
            draft.changes.insert(key.into(), 4);
            assert!(variant(root.path(), draft, true).is_err());
        }
    }
}
