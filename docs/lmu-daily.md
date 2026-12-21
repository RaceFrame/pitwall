# Updating the LMU Daily Races calendar

The Race Center uses the public file `apps/landing/public/lmu-daily.json`. Desktop builds include an offline copy. The update button requests the same file from pitwalloverlay.com without credentials. A landing release can refresh existing clients. Publish the landing before distributing a desktop build. No background fetch or login is involved.

Check the schedule in RaceControl before each rotation. Compare the times with [LMU Tools](https://www.lmu.tools/schedule/) and [LMU Schedule](https://www.lmuschedule.com/). The first snapshot covers 21 December 2026 UTC. It uses publicly listed times and inferred repetition intervals. Do not copy a previous rotation forward without checking it.

- Set `from` to the first UTC day and `until` to the first excluded UTC day, using YYYY-MM-DD. Limit a snapshot to eight days of identical daily rotations.
- Each series has a display name, track, layout, eligible classes, race length in minutes, first session offset in minutes from UTC midnight, and interval in minutes. Session start precedes qualifying and the race. Include only schedules that repeat at a regular interval until midnight.
- Validate a change by building landing and desktop and running desktop tests. Check the first and last starts in UTC and the local timezone. The planner matches track names only. Check car and layout manually.
- After publishing, check that the JSON URL returns the file and allows cross-origin reads. When the snapshot expires, local entries remain available through Add a race from RaceControl.
