# Health Connect (Android)

MOOP can write the band's data to Health Connect, the store for health data on the phone. It is off until the owner turns it
on in *Me → Health Connect*; Android then asks for each data type. MOOP only writes: it asks for no read permission.

| Band data | Health Connect record | Permission |
|---|---|---|
| steps per half-hour | `Steps` | `WRITE_STEPS` |
| distance of the day | `Distance` | `WRITE_DISTANCE` |
| energy per half-hour | `ActiveCaloriesBurned` | `WRITE_ACTIVE_CALORIES_BURNED` |
| heart rate every 5 minutes | `HeartRate` (one record a day) | `WRITE_HEART_RATE` |
| HRV | not written: Health Connect's HRV record is RMSSD, and the band does not say which measure its value is | – |
| blood oxygen | `OxygenSaturation` | `WRITE_OXYGEN_SATURATION` |
| night skin temperature | `SkinTemperature`: changes against the average of up to 7 earlier days (needs 3) | `WRITE_SKIN_TEMPERATURE` |
| sleep with stages | `SleepSession` | `WRITE_SLEEP` |
| workouts, also detected ones | `ExerciseSession` | `WRITE_EXERCISE` |

After every read of the band (not in the demo) MOOP sends the last 7 days. Each record carries a fixed `clientRecordId`
(`moop-hr-2026-12-10`, `moop-sleep-<start>` …) and the send time as `clientRecordVersion`, so a day sent again replaces the earlier
record instead of adding a second one. The code is `src/health/records.ts` (pure, with tests) and `src/health/connect.native.ts`.

## Google Play: the Health Connect declaration

Play Console → App content → Health apps / Health Connect asks why each permission is needed. The answer for every one:

> MOOP is a companion app for the owner's own screenless fitness band. It reads <data> from the band over Bluetooth and, only
> if the user turns on "Send to Health Connect", writes it to Health Connect so the user can see it in other health and fitness
> apps of their choice. MOOP does not read from Health Connect, has no server and sends nothing to the internet.

Data safety: MOOP sends nothing off the phone, so "no data collected" should stay true; Health Connect is a store on the device.
Check the form's current help text when filling it, because Google's rules for Health Connect apps change.
