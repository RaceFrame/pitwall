# Privacy Policy — PITWALL

**Updated 2026-12-18**

PITWALL is a desktop telemetry overlay developed by RaceFrame for Le Mans Ultimate, iRacing and Assetto Corsa Competizione. You can use the overlay and review laps without an account.

## On your PC

PITWALL reads your simulator's shared memory. When recording is enabled, completed laps and driving samples are saved to local session files. Delete recordings from Analysis. Preferences, layouts and profiles are stored locally. Turning off automatic contribution does not disable local recording.

## Optional sharing

Exporting JSON saves a local file. In builds with link sharing enabled, creating a link uploads the selected session to the configured sharing service. The recording includes session metadata, timing, driving inputs and vehicle telemetry. Anyone who obtains the link can view or copy the recording. Treat links as public. Deleting your local copy does not remove shared copies.

## Optional LMU community contributions

In supported desktop builds this setting starts off. Enable it in Settings to help develop pace benchmarks and driving analysis. This is separate from sharing a link. While off track the app checks laps started after you enabled contribution within the last seven days, including in the current session. Older recordings without lap timestamps only qualify if the session itself started after you enabled contribution and within the same seven days. The app sends the best qualifying valid lap per session to the PITWALL API for storage in Supabase. A faster lap can replace it. The seven days limit retries on your computer, not server storage.

The payload includes the simulator, circuit, vehicle, session type, temperatures, lap time, distance, elapsed time, speed, RPM, gear, steering, pedal inputs, fuel, tyre temperatures and available energy and position samples. It uses a random session key and a random installation credential. The server stores a hash of the credential. These records are pseudonymous. No public link is created. Network services receive connection metadata such as IP addresses.

Stop contributing in Settings to prevent future uploads. Use Delete contributions on the same installation to remove the contributed laps from the active database. The server retains a revoked credential hash to block delayed uploads. Keep the installation data until deletion succeeds. Resetting local storage loses the deletion credential. Removing contributions does not delete separately shared links.

## Other network requests

Signed builds may check GitHub Releases for updates and download a verified installer when requested. The interface may request Saira and JetBrains Mono from Google Fonts. These services receive normal network request metadata. Neither request includes lap recordings.

## Contact

For general questions use the [project issues page](https://github.com/RaceFrame/pitwall/issues). Never post credentials, session links or personal data in a public issue.
