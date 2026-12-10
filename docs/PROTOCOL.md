# MoYoung "CRP ring" Bluetooth protocol (WOWME Vital and sister bands)

Written for interoperability: so that the owner of a band can read their own data with software of their choice. It describes
what goes over Bluetooth, observed on a WOWME Vital (firmware MOY-I7W3-1.3.1) and derived from how the vendor's Android app talks
to the band.

Marks: **[I]** inferred, not confirmed. **[?]** unresolved, see section 6. Everything else follows the vendor's app.

---

## 1. GATT and transport

### 1.1 Services and characteristics

Matching is done by substring of the lower-case UUID string, so the 16-bit ids below are in the Bluetooth base UUID (`0000xxxx-0000-1000-8000-00805f9b34fb`) [I].

| Service | Characteristic | Use | Direction |
|---|---|---|---|
| `fdda` | `fdd1` | live steps | read + notify |
| `fdda` | `fdd2` | command channel | write |
| `fdda` | `fdd3` | reply channel | notify |
| `fdda` | `fdd6` | bulk data from band (recording files, flash log); also a write target for queue type 2 "watch face", which nothing in this app uses | notify (+ write, unused) |
| `180f` | `2a19` | battery level | read + notify |
| `180d` | `2a37` | realtime heart rate | notify |
| `180a` | `2a28` | software revision (read, value ignored) | read |
| `180a` | `2a29` | manufacturer name (read, value passed to an empty handler) | read |
| — | descriptor `2902` | CCCD, written with `01 00` | — |

Device mode:
- **NORMAL**: `fdd1`, `fdd2`, `fdd3` exist and at least one of the services `180f`, `180d`, `fee7` exists.
- Otherwise the vendor's app disconnects.

Advertising: service data (AD type 0x16).
- UUID `FDDA` (bytes `DA FD`), ≥ 8 bytes: `[2..4]` firmware type (3 ASCII chars), `[5]` MCU platform, `[6]` chip id, `[7..8]` function bitmask u16 LE (1 touch, 2 display, 4 motor, 8 LED, 16 tappy, 32 record, 64 wifi, 128 storage).
- UUID `FDD0` (bytes `D0 FD`), ≥ 6 bytes: `[2]` color, `[3]` size, `[4]` type, `[5]` visible (>0).

### 1.2 Connection sequence

1. `connectGatt(autoConnect=false, TRANSPORT_LE)`.
2. On connected: queue cleared, then **500 ms** delay, then `discoverServices()`.
3. On services discovered: mode detection (above).
4. `requestMtu(512)`. If the call is refused, or no MTU answer within **3 s**, continue with MTU 23.
5. Enable notifications one after another (CCCD `01 00`, wait for each descriptor write to complete). Order in normal mode: `fdd3`, `2a19`, `fdd1`, `2a37`, `fdd6`. Characteristics without the NOTIFY property are skipped. Any failure → disconnect.
6. State CONNECTED (2) is reported to the app.
7. The only thing the **SDK itself** sends: in normal mode `FD DA 10 06 0A 0B` (10/11, "recording storage exists?"). No reply is required; after 3 s the SDK carries on. If the reply says "no storage", it sends 10/0 (recording state).
8. Everything else (time, user info, auth, queries) is sent by the app.

Bonding/pairing: the vendor's app does none on connect. Application-level auth is command 1/41 (section 2.2).

### 1.3 Frame format

```
[0] FD   [1] DA   [2] type   [3] len   [4] group   [5] cmd   [6..] payload
```
- Length = total frame length including the 6 header bytes.
- **Phone → band**: `[2]` is always `0x10` and `[3] = (byte)len`. The builder never sets length bit 8, so a sent frame is at most 255 bytes (payload ≤ 249).
- **Band → phone**: `[2] & 0xFE` must be `0x10` or `0x20`; `len = (([2] & 1) << 8) | [3]`, valid range 6..511.
- Some handlers act only when `[2] == 0x10` exactly (7/18 menstrual, 9/2 find device). The meaning of `0x20` is not shown anywhere [?].
- All multi-byte integers are **little-endian** unless a row says BE.

### 1.4 Write path

- Target characteristic: `fdd2` for every command frame.
- Chunk size: 20 by default; after an MTU change `(mtu − 3)` rounded down to a multiple of 4 (MTU 247 → 244, MTU 512 → 508).
- A frame longer than the chunk size is simply cut into consecutive chunks; no per-chunk header. Each chunk waits for its write to complete before the next one.
- Per-chunk timeout **5 s** → write failed → queue aborted → disconnect. A non-zero GATT status fails the frame but keeps the connection.
- Write type: the SDK leaves the characteristic's default. It never forces "no response". So on Android: with response if the characteristic has the WRITE property [I]. The real property of `fdd2` is not known [?].
- After a frame is fully written: **60 ms** pause, then the next queued message.

### 1.5 Reply reassembly

- A notification on `fdd3` that starts with `FD DA` and has a valid header starts a new frame (discarding an unfinished one). Other notifications are appended.
- Frame complete when the collected length equals `len`. A continuation longer than the remaining space, or a continuation with no open frame, is dropped.
- Hazard: a continuation chunk that happens to begin with `FD DA 1x/2x` and a plausible length is taken as a new frame.
- No checksum, no sequence number.

### 1.6 Message queue

- One operation at a time, FIFO, with a second "high priority" list served first.
- The queue advances when the **write** completes, not when the reply arrives. Replies are matched only by group/cmd. Several commands can be outstanding.
- No retries anywhere.
- Queue item types: 0 command, 8 "notification" command, 9 shutter command (all three are written the same way); 3 GATT read (byte 16 → `fdd1`, 17 → `2a28`, 18 → `2a19`, 20 → `2a29`); 4 enable notify (32 → `2a19`); 5 request MTU (payload u16 LE); 6 time sync (frame built at send time).
- Types 3, 4, 5 have a 5 s watchdog → queue aborted and disconnect.
- Business reply timeout: only for queries the SDK names (history queries etc.). Default **5 s** (settable, minimum 1 s), started when the write completes, cancelled when the matching reply is parsed. On expiry the app is only told of the timeout.
- While a recording file download owns the link, only whitelisted items are sent.

### 1.7 Time base

The band has no time zone. Device time = local wall clock read as if it were GMT+8:

```
t_dev = unix_utc_seconds + local_utc_offset_seconds(incl. DST) − 8*3600
unix  = t_dev − (local_raw_offset − 8*3600) − (DST savings if that instant is in DST)
```
Every `u32 time` in the tables is `t_dev`.

### 1.8 History day index

`day` = 0 today, 1 yesterday, … 14.

---

## 2. Commands

Columns: command name → `group/cmd` and payload → reply `group/cmd` and payload. "—" = the vendor's app reads no reply (the band may still send one [?]).

### 2.1 Time, user, goals

| Command | TX | RX |
|---|---|---|
| `syncTime` | 1/1: `time u32`, `08` (zone constant) | — |
| `sendUserInfo` | 1/0: `height u8` (cm [I]), `weight u8` (kg [I]), `age u8`, `gender u8` (0 male, 1 female), `stepLength u8` (cm [I]) | — |
| `sendDailyGoals` | 1/2: `steps u32`, `calories u16`, `trainingTime u16`, `distance u32` | — |
| `queryDailyGoals` | 2/2 | 2/2: same 12 bytes |
| `sendTrainingDayGoals` | 1/3: `enable u8`, `trainingDays u8`, `steps u32`, `calories u16`, `trainingTime u16`, `distance u32` | — |
| `queryTrainingDayGoals` | 2/3 | 2/3: same 14 bytes |
| `sendGoalsComplete(type)` | 3/9: `type`, `01` | — |
| `sendTrainingGoalsComplete(type)` | 3/12: `type`, `01` | — |
| `sendActivityReminder` | 1/4: `enable`, `startHour`, `endHour`, `period`, `steps` | — |
| `queryActivityReminder` | 2/4 | 2/4: same 5 bytes |

Goal type byte: 0 pace (training) / steps (daily), 1 calories, 2 time, 3 distance, 0xFE steps, 0xFF none.

### 2.2 Auth, binding, device identity

1/41 "phone UUID / PIN":

| Command | TX payload (1/41) | RX payload (1/41) |
|---|---|---|
| `queryPhoneUUIDState`, `queryPINCode` | `00` | `00`, `state` (>0 = a UUID is stored) |
| `verifyPhoneUUID(str)`, `sendPINCode(str)` | `01`, `len u8`, UTF-8 (1..247 bytes) | `01`, `result` (0 = accepted) |

The vendor's app, after connect, sends `00`, then `01` with the decimal string of a random number it stored when it was first bound. On first binding it clears the band's data, waits 5 s, then sends that number.

1/40 "user id":

| Command | TX (1/40) | RX (1/40) |
|---|---|---|
| `queryUserIdBound` | `00` | `00`, `bound` (>0) |
| `checkUserId(str)` | `01`, `len`, UTF-8 (≤ 32 bytes) | `01`, `r` (0 = ok) |
| `deleteUserId(str)` | `FF`, `len`, UTF-8 | `FF`, `r` (0 = ok) |

Other identity commands:

| Command | TX | RX |
|---|---|---|
| `queryFirmwareVersion` | 3/3 | 3/3: UTF-8 string |
| `queryFirmwareHash` | 3/4 | 3/4: UTF-8 string |
| `queryDeviceSN` | 5/13 | 5/13: UTF-8 string |
| `queryDeviceInfo` | 5/2 | 5/2: `len1`, name, `len2`, version (UTF-8) |
| `queryProductType` | 5/17 | 5/17: `type` (0 ring, 1 screenless band) |
| `querySettingInfo` | 5/0 | 5/0: `color`, `size`, `type` |
| `queryActivationState` | 5/7 | 5/7: `state` (0 not, 1 activating, 2 activated), `time u32` |
| `queryRestartCount` | 3/13 | 3/13: `count u16` |
| `querySendCmdCount` | 3/27 | 3/27: `x u8`, `a u32`, `b u32` |
| `queryRFPower` | 2/39 | 2/39: `power` (0 low, 4 high) |
| `sendRFPower` | 1/34: `power` | — |

### 2.3 Power and device control

| Command | TX | RX |
|---|---|---|
| `reset` | 3/0 | — |
| `shutDown` | 3/1 | — (callback fires when the write completes) |
| `restart` | 3/14 | — |
| `startFindDevice` / `stopFindDevice` | 9/2: `01` / `00` | 9/2: `00` with type `0x10` = stopped on the band |
| `queryVibrationLevel` | 9/0: `01` | 9/0: `x`, `level` (0 off, 1 weak, 2 medium, 3 strong) |
| `sendVibrationLevel` | 9/0: `00`, `level` | — |
| `queryBattery` | GATT read `2a19` | value `[0]` = percent |
| `queryRealTimeBattery` | 3/6 | 3/6: `percent u8`, `millivolts u16` |
| `queryHistoryVoltage(day)` | 2/27: `day`, `page` (starts 0) | 2/27: `day`, `page`, 36 × (`charging u16`, `voltage u16`); pages 0..7, SDK requests the next page itself |
| `queryTestWearState` | 3/7 | 3/7: `b` (>0 = worn) |
| `queryMeasureState` | 2/24 | 2/24: `b` |
| `readDeviceRssi` | `readRemoteRssi()` | — |

### 2.4 Alarms (9/1)

| Command | TX payload |
|---|---|
| `sendAlarm` | `00`, record (8 bytes) |
| `deleteAlarm(id)` | `01`, `id` |
| `deleteAllAlarm` | `02` |
| `queryAllAlarm` | `03` |

Record: `id`, `enable` (0/1), `mode`, `hour`, `minute`, `date u16 BE`, `repeat`.
- `mode` 0 = single: `date = ((year − 2015) << 12) | (month << 8) | day`, `repeat = 0x80`.
- `mode` 1 = every day: `date = 0`, `repeat = 0x80 + 0x7F`.
- `mode` 2 = weekdays: `date = 0`, `repeat = 0x80 + mask` (Sun 1, Mon 2, Tue 4, Wed 8, Thu 16, Fri 32, Sat 64).

Reply 9/1 to the query: 2 leading bytes, then 8-byte records with the same layout (`repeat`: if > 128 subtract 128).

### 2.5 Timing (automatic) measurement settings

| Command | TX | RX |
|---|---|---|
| `enableTimingHeartRate(n)` / `disable…` | 1/6: `n` (0 = off) | — |
| `queryTimingHeartRateState` | 2/6 | 2/6: `n` |
| `enableTimingHrv(n)` / `disable…` | 1/7: `n` | — |
| `queryTimingHrvState` | 2/7 | 2/7: `n` |
| `enableTimingBloodOxygen(n)` / `disable…` | 1/8: `n` | — |
| `queryTimingBloodOxygenState` | 2/8 | 2/8: `n` |
| `enableTimingStress(n)` / `disable…` | 1/39: `n` | — |
| `queryTimingStressState` | 2/45 | 2/45: `n` |
| `enableTimingTemp` / `disable…` | 1/13: `01` / `00` | — |
| `queryTimingTempState` | 2/21 | 2/21: `state`, optional `type` (0 none, 1 sleep temp, 2 timing temp; default 1) |
| `querySupportBloodOxygenType` | 2/37 | 2/37: `type` (0 none, 1 sleep, 2 timing) |
| `sendHeartRateAlert(on, hr)` | 1/5: `on`, `hr u8` | — |
| `queryHeartRateAlert` | 2/5 | 2/5: `on`, `hr u8` |
| `queryRealTimeHeartRateState` | 1/42: `00` | 1/42: `00`, `on` |
| `setRealTimeHeartRateState` | 1/42: `01` (no value byte) | 1/42: `01`, `on` |

`n` is one byte; the unit (minutes [I]) is not stated in the SDK.

### 2.6 Manual measurements

Start = payload `01`, stop = payload `00`. Results come as frames with the same group/cmd.

| Command pair | TX | Result frame |
|---|---|---|
| `start/stopMeasureHeartRate` | 1/9 | 1/9: `bpm u8` |
| `start/stopMeasureHrv` | 1/10 | 1/10: `hrv u8` |
| `start/stopMeasureBloodOxygen` | 1/11 | 1/11: `spo2 u8` |
| `start/stopMeasureStress` | 1/14 | 1/14: `stress u8` |
| `start/stopMeasureBloodPressure` | 1/25 | 1/25: `a u8`, `b u8` (systolic, diastolic [I]) |
| `start/stopMeasureTemp` | 1/32 | 1/32: `temp u16` in 0.1 °C; outside 28.0–50.0 → 0 |

### 2.7 History queries

Paged queries: the app sends page 0; on each reply the SDK itself sends the same command with `page + 1` until the last page, then delivers one merged list. Pages must arrive in order; duplicates and late pages are ignored.
For "today", slots after the current time of day are blanked by the SDK.

| Command | TX | RX |
|---|---|---|
| `queryHistoryHeartRate` (spot results) | 2/9 | 2/9: `x`, n × (`bpm u8`, `time u32`) |
| `queryHistoryHrv` | 2/10 | 2/10: `x`, n × (`hrv u16`, `time u32`) |
| `queryHistoryBloodOxygen` | 2/11 | 2/11: `x`, n × (`spo2 u8`, `time u32`) |
| `queryHistoryStress` | 2/25 | 2/25: `x`, n × (`stress u8`, `time u32`) |
| `queryHistoryTimingHeartRate(day)` | 2/15: `day`, `page` | 2/15: `day`, `page`, `bpm u8` × n. Pages 0..1. Values outside 40–200 → 0. 5-minute slots |
| `queryHistoryTimingHrv(day)` | 2/16: `day`, `page` | 2/16: `day`, `page`, `hrv u16` × n. Pages 0..3. 5-minute slots |
| `queryHistoryTimingBloodOxygen(day)` | 2/17: `day`, `page` | 2/17: `day`, `page`, `spo2 u8` × n. Pages 0..1. > 100 → 0. 5-minute slots |
| `queryHistoryTimingStress(day)` | 2/47: `day`, `page` | 2/47: `day`, `page`, `stress u8` × n. Pages 0..1. 5-minute slots |
| `queryHistoryTemp(day)` | 2/22: `day`, `page` | 2/22: `day`, `page`, `temp u16` × n (0.1 °C, 28–50 valid). Pages 0..3. 5-minute slots |
| `queryHistorySteps(day)` | 2/13: `day` | 2/13: `day`, `steps`, `calories`, `time`, `distance` — four 4-byte LE fields at offsets 1, 5, 9, 13; only the low 24 bits are used; `FF FF FF FF` → 0 |
| `queryHistoryStepsDetails(day)` | 2/18: `day` | 2/18: `day`, `steps u16` × n (30-minute slots, 48 expected) |
| `queryHistoryCalorie(day)` | 2/55: `day` | 2/55: `day`, 48 × `u32` (value / 10000 = kcal float). Exactly 193 bytes |
| `queryHistoryActivityDuration(day)` | 2/56: `day` | 2/56: `day`, 48 × `u8`. Exactly 49 bytes |
| `queryActionDetails(day)` | 2/19: `day`, `page` | 2/19: `day`, `page`, `u8` × n. Pages 0..7. One value per minute [I] |
| `queryHistorySleep(day)` | 2/14: `day` | 2/14: `day`, n × (`state`, `hour`, `minute`) |
| `querySupportRestingHeartRate` | 2/51 | 2/51: `b` (≠0 = supported) |
| `queryRestingHeartRate(day)` | 2/52: `day` | 2/52: `day`, `bpm u8`, `source` (0 night, 1 day, 0xFF unknown) |
| `queryCurrentSteps` | GATT read `fdd1` | see 3.1 |

Sleep record format (2/14 and 7/6): each triple is "state begins at HH:MM"; a segment lasts until the next triple's time (wraps over midnight). States: 0 awake, 1 light, 2 deep, 3 REM. The last triple only ends the previous segment. Total = light + deep + REM minutes.

### 2.8 GoMore sleep sessions, naps, chronotype, energy (group 7)

| Command | TX | RX |
|---|---|---|
| `querySupportGomore` | 7/0 | 7/0: `supported`, optional `b1` |
| `querySavedGomoreKey` | 7/1 | 7/1: `b` (>0) |
| `queryGomoreEUID` | 7/2 | 7/2: raw bytes → lower-case hex string |
| `sendGomoreKey(str)` | 7/3: UTF-8 key | 7/3: `b` (>0 = ok) |
| `queryHistorySleepList` | 7/4 | 7/4: `time u32` × n |
| `querySleepDetails(id)` | 7/5: `id` | 7/5 (≥ 22 bytes): `id`, `type` (1 long sleep, 2 short nap), `start u32`, `end u32`, `sleepTime f32`, `efficiency f32`, `score f32` |
| `querySleepInfo(id)` | 7/6: `id` | 7/6: `id`, n × (`state`, `hour`, `minute`) |
| `querySleepChronotype` | 7/7 | 7/7: `dataState`, `chronotype` (1 owl, 2 hummingbird, 3 lark), `highConfidence`, `bedtime` |
| `querySleepState` | 2/48 **and** 7/10 | either: 1 byte (>0 → 1) or 2 bytes (`x`, `state`) |
| `sendSleepEnd` | 7/11 | 7/11: `b` (≠0) |
| `queryCurrentPhysicalStrength` | 7/12 | 7/12: `u16` / 10 |
| `queryFullDayPhysicalStrength(day)` | 7/14: `day`, `page` | 7/14: `day`, `page`, `u16` × n (/10). Pages 0..3. 5-minute slots |
| `queryGomoreVersion` | 7/13 | 7/13: not parsed (handler is empty) |
| `queryGomoreRealTimeEnergyConsumption` | 7/17: `00` | 7/17 (13 bytes): `00`, `energy f32`, `fat f32`, `carbohydrate f32` |
| `queryGomoreCurrentRestingRespiratoryRate` | 7/16: `00` | 7/16 (9 bytes): `00`, `rate f32`, `confidence f32` |
| `queryGomoreHistoryRestingRespiratoryRate(day)` | 7/16: `01`, `day` | 7/16 (10 bytes): `01`, `day`, `rate f32`, `confidence f32` |
| `queryGomoreLog`, `queryTestSleepData` | 7/255 | 7/255: raw chunk per frame; empty payload = end |

Chronotype `dataState`: 0 collecting, 1 collect long sleep, 2 collect day sleep, 3 high ≥ 4 days, 4 high ≤ 3 days, 5 low 7 days, 71 slept > 15 h, 72 no 7 days.

OSA (7/15):

| Command | TX payload | RX payload |
|---|---|---|
| `queryGomoreOsaState` | `00` | `00`, `state` — or `00`, `state`, `time u32` |
| `enableGomoreOsa(on)` | `01`, `on` | — |
| `queryGomoreOsaInput` | `02` | `02`, `spo2`, `sleepStage`, `sleepState` (4 bytes) |
| `queryGomoreOsaOutput` | `03` | `03`, `osa`, `signalQuality`, `outputState` (4 bytes) — or 14 bytes with `ahi f32`, `odi f32`, `desaturationCount u16` |

Menstrual cycle (7/18). One command at a time; the app must query support first. Times are `u32` device time.

| Command | TX payload | RX payload |
|---|---|---|
| `queryGomoreMenstrualSupport` | `00` | `00`, `0/1` |
| `enableGomoreMenstrualPrediction(on)` | `01`, `on` | `01`, `status`, `value` (status 0 → value 0/1; 1, 2, 3 = error codes, 3 = not supported) |
| `queryGomoreMenstrualPredictionState` | `02` | `02`, `status`, `value` |
| `startGomoreMenstrualMonitor(t)` | `03`, `t u32` | `03`, `r` (0 = ok) |
| `queryGomoreMenstrualRecords` | `04` | `04`, `flag`, `n` (≤ 10), n × (`start u32`, `end u32`) |
| `setGomoreMenstrualRecords(list)` | `05`, `n`, n × (`start u32`, `end u32`; end 0 = open) | `05`, `r` (0 = ok) |
| `analyzeGomoreMenstrual(days)` | `06`, `days` (13..60 or 128) | `06`, `01`, `failureCode` — or `06`, `00`, prediction (45 bytes) |
| `resetGomoreMenstrual` | `07` | `07`, `r` (0 = ok) |
| `queryGomoreMenstrualPredictionSwitch` | nothing sent (legacy, returns an error) | — |

Prediction: `ovulationIntervalDays u8`, `menstrualCycleDays u8`, 5 × `ovulationDate u32`, 5 × `menstrualStartDate u32`, `predictedMenstrualDays u8`, `fertileDaysBefore u8`, `fertileDaysAfter u8`.

### 2.9 Training / workouts

Manual workout records (2/20):

| Step | TX (2/20) | RX (2/20) |
|---|---|---|
| `queryHistoryTraining` | `00` | `01`, n × (`start u32`, `type u8`) |
| `queryTraining(id)` | `02`, `id` | `03`, `id`, `start u32` @2, `end u32` @6, `validTime u16` @10, `?` @12, `type u8` @13, `steps u32` @14, `distance u32` @18, `calories u16` @22, `goalType u16` @24, `goalValue u32` @26 (≥ 30 bytes) |
| (SDK, automatic) | `04`, `id`, `offset u16 BE` (starts 0) | `05`, `id`, `nextOffset u16 BE`, `bpm u8` × n. `nextOffset = FFFF` = finished |

| Command | TX | RX |
|---|---|---|
| `querySupportTraining` | 2/12 | 2/12: `x`, `type u8` × n |
| `startTraining(type, goals)` | 1/12: `type`, `goalType`, `goal u32` (no goal: `goalType = FF`, rest 0) | 1/12: `state` |
| `sendTrainingState(state, goals)` | 1/12: `state`, `goalType`, `goal u32` | same |
| `queryTrainingState` | 2/23 | 2/23: `type`, `state` |

Training state byte: 0 idle, 1 training, 2 or 0xFE pause, 0xFD resume, 0xFF end.

Automatically detected activities ("daily training", group 7):

| Step | TX | RX |
|---|---|---|
| `queryHistoryDailyTraining` | 7/8 | 7/8: `start u32` × n (0 = empty slot) |
| `queryDailyTraining(id)` | 7/9: `id` | 7/9 (≥ 21 bytes): `id`, `type u32`, `start u32`, `end u32`, `steps u32`, `calories u32`, optional `heartRate u32` |
| (SDK, automatic) | 7/21: `id` | 7/21 (≥ 11 bytes): `id`, `warmUp u16`, `fatBurning u16`, `cardio u16`, `endurance u16`, `anaerobic u16` |
| (SDK, automatic, loop) | 7/20: `id`, `offset u8` | 7/20: `id`, `offset`, `count`, `bpm u8` × count. Next offset = offset + count; stops at count 0, at offset > 255, or when the sum of the five zone values is reached |

### 2.10 Display, remote control, camera, light, messages, SOS

| Command | TX | RX |
|---|---|---|
| `sendAutoLock(b)` | 1/36: `b` | — |
| `queryAutoLock` | 2/41 | 2/41: `b` |
| `sendBrightness(b)` | 1/37: `b` | — |
| `queryBrightness` | 2/42 | 2/42: `b` |
| `sendDisplayFeature(list)` | 1/38: `n`, `feature` × n (0 time, 1 HR, 2 steps, 3 calories) | — |
| `queryDisplayFeature` | 2/44 | 2/44: `x`, `feature` × n |
| `querySupportDisplayFeature` | 2/43 | 2/43: `x`, `feature` × n |
| `sendScreenResolution(w, h)` | 1/17: `00`, `w u16`, `h u16` | — |
| `sendRemoteControlState(on)` | 1/15: `on` **and** 1/35: `on` | — (callback on write of 1/35) |
| `sendRemoteControlType(t)` | 1/16: `t` (0 short video, 1 player, 2 camera, 3 reader, 4 PPT) | — |
| `queryRemoteControlDetails` | 2/26 **and** 2/40 | 2/26 or 2/40: `on` (== 1), `type` |
| `enabelShutter(on)` | 1/33: `on` | — |
| `queryShutterState` | 2/38 | 2/38: `b` (>0) |
| `sendReadBookMode(m)` | 1/23: `m` (0 page up/down, 1 other) | — |
| `queryReadBookMode` | 2/34 | 2/34: `m` |
| `enableSos(on)` | 1/22: `on` | — |
| `querySosState` | 2/32 | 2/32: `b` (== 1) |
| `sendMessage(type)` | 1/18: `type u8` (no text; ids: 0 phone, 1 SMS, 2 WeChat, 4 WhatsApp, 11 email, 14 Telegram, 128 other, 130 Facebook, 131 Twitter, …) | — |
| `querySupportMessageList` | 2/29 | 2/29: raw bytes |
| `setRingLightEffect(e)` | 3/31: `00`, `effect` (0 off, 1–5 AW21018 all/red/green/blue/breath, 6–10 AW21012, 11–15 AW21009) | — |
| `setRingLightSwitch(on)` | 3/31: `01`, `on` | — |
| `queryRingLightSwitch` | 3/31: `02` | 3/31: `02`, `on` |
| `setRingLightDisplay(info)` | 3/31: `03`, `flashCount`, `duration u16`, `brightness`, `ledSwitch` | — |

Not used by the vendor's app for these bands: language, unit, 12/24 h format, do-not-disturb, pill reminder, non-GoMore physiological cycle, calendar events, watch faces, touch/gesture settings.

### 2.11 Hardware self-test (group 6)

| Command | TX | RX |
|---|---|---|
| `querySupportHardwareCheck` | 6/5 | 6/5: one byte per item (>0) |
| `queryHardwareCheckResult` | 6/6 | 6/6: one byte per item (>0) |

### 2.12 Flash log (group 12)

| Command | TX | RX |
|---|---|---|
| `queryFlashLogState` | 12/0 | 12/0: `busy` (0/1), `total u32`, `sent u32` |

### 2.13 Recording / voice memo (group 10)

File names are 15 bytes, UTF-8, zero padded ("name15").

| Command | TX | RX |
|---|---|---|
| `queryRecordingState` | 10/0 | 10/0: `state` (0 none, 1 recording, 2 paused), `duration u32`, `startTimestamp u32`, optional `contentStart u32` |
| `startRecording` / `pauseRecording` / `stopRecording` | 10/1: `01` / `02` / `00` | (10/1 replies are ignored) |
| `queryRecordingStorageInfo` | 10/2 | 10/2 (≥ 17 bytes): `sampleRate` (0 8k, 1 16k, 2 32k, 3 44k), `bitrate` (0 16k … 3 128k), `format` (0 Opus, 1 MP3, 2 WAV), `channels` (0 mono, 1 stereo), `fileCount u32`, `totalSpace u32`, `usedSpace u32`, `filenameLength u8` |
| `queryRecordingFileList` | 10/3 | 10/3: `count u16`, `remaining u16`, name15 × count (several frames until remaining = 0) |
| `deleteRecordingFile(name)` | 10/4: name15 | 10/4: `ok` (== 1), name15 |
| `deleteAllRecordingFiles` | 10/4: 15 × `FF` | 10/4: `ok`, 15 × `FF` |
| `queryRecordingTransState` | 10/5: `00` | 10/5: `00`, `transferring` (== 1), name15 |
| `queryRecordingStreamState` | 10/6 | 10/6: `on` |
| `enableRecordingStream(on)` | 10/7: `on` | 10/7: `on` |
| (stream data) | — | 10/8: audio chunk; in "stream only" mode `frameIndex u32` + data |
| `queryRecordingConfig` | 10/9 | 10/9: `enable`, `minutes u16` |
| `setRecordingConfig(on, minutes)` | 10/10: `on`, `minutes u16` | — |
| (SDK on connect) | 10/11 | 10/11: `0/1` (onboard storage exists) |
| `queryRecordingRealtimeTranslation` | 10/12: `00` | 10/12: `00`, `on` (== 1), `x u8` |
| `sendRecordingRealtimeTranslationState(on)` | 10/12: `01`, `on` | 10/12: `01`, `on`, `x` |
| `sendRecordingRealtimeTranslation(data)` | 10/12: `02`, data (≤ 248 bytes) | — |
| `querySupportRecordingRealtimeTranslation` | 10/13 | 10/13: `b` (== 1) |
| `queryRecordingMode` | 10/14: `00` | 10/14: `00`, `mode`, `n`, `mode` × n (0 meeting, 1 call, 2 general, 3 close range) |
| `setRecordingMode(m)` | 10/14: `01`, `m` | 10/14: `01`, `m` |

File download (`downloadRecordingFile`, all 10/5):
1. Size: TX `01`, name15 → RX `01`, `size u32`, name15 (`FFFFFFFF` = not found).
2. Optional mapping (stream-only mode): TX `05`, name15 → RX `05`, `count u16`, `remaining u16`, count × (`startFrame u32`, `endFrame u32`, name15); `05 FF FF FF FF` = not found.
3. Window: TX `02`, `offset u32`, `length u32` (≤ 4096), name15 → RX `02`, `u32`, name15. Then raw data arrives on **`fdd6`** (no framing). Repeat until offset = size.
4. CRC: TX `03`, `crc u16 BE`, name15 → RX `03`, `ok` (>0), name15.
CRC-16: init `0xFDDA`; per byte `c = ((c<<8 | c>>8) & 0xFFFF) ^ b; c ^= (c & 0xFF) >> 4; c ^= (c << 12) & 0xFFFF; c ^= ((c & 0xFF) << 5) & 0xFFFF` (CCITT-style, 16-bit).
Heartbeat in stream-only mode: band sends 9/3, phone answers `FD DA 10 07 09 03 01`.

---

## 3. Unsolicited notifications

### 3.1 Other characteristics

| Characteristic | Payload |
|---|---|
| `fdd1` | `steps u24`, `distance u24`, `calories u24`, optional `time u24` (length 9 or 12; all LE) |
| `2a19` | `[0]` = battery percent |
| `2a37` | `[1]` = bpm. Accepted when length < 4 or `u16 LE @2 == 1024` |
| `fdd6` | raw bytes, owner = active recording download or flash-log export; otherwise discarded |

### 3.2 On `fdd3`

| Frame | Payload | Meaning |
|---|---|---|
| 1/9, 1/10, 1/11, 1/14, 1/25, 1/32 | see 2.6 | measurement results (also when started on the band [I]) |
| 1/12 | `state` | training state changed |
| 3/6 | `percent`, `mV u16` | battery |
| 3/7 | `b` | wear state (>0 = worn) |
| 3/9 | `goalType` | daily goal achieved |
| 3/10 | none | activity (sedentary) reminder fired |
| 3/12 | `goalType` | training goal reached |
| 3/23 | none | camera shutter pressed |
| 2/48, 7/10 | 1 or 2 bytes | sleep state changed |
| 7/11 | `b` | sleep ended |
| 9/2 | `00` | find-device stopped on the band |
| 9/3 | — | recording heartbeat (answer required, see 2.13) |
| 10/0, 10/7, 10/8 | see 2.13 | recording state / stream |
| 2/23 | `type`, `state` | training state |

Not found: any "find phone" frame and any SOS-triggered frame. SOS has only the on/off setting (1/22, 2/32).

---

## 4. Firmware update

Not documented here on purpose. MOOP never updates firmware.

---

## 5. Notes for an implementer

- Minimal session: connect → subscribe `fdd3` (and `fdd1`, `2a19`, `2a37`) → 1/41 `00` → 1/41 `01 len pin` → 1/1 time → 1/0 user → queries.
- Send one frame, wait for the write to complete, wait ≥ 60 ms, send the next.
- For paged history send page 0 and then each next page yourself.
- Never send 3/0 (factory reset) unless intended. Groups 4, 5 and 6 hold service commands that are left out here; do not send frames you do not know.

---

## 6. Unresolved or uncertain

1. GATT property of `fdd2` (write with or without response).
2. Frame type `0x20` on received frames: accepted, meaning unknown.
3. Whether the band acknowledges plain setters (1/x).
4. Units: timing interval byte `n` (2.5), distance and calories in steps frames, HRV, `validTime`, 2/56 values, user info fields.
5. 2/20 list reply: the position of the type byte in each record.
6. 2/13: replies shorter than 17 bytes.
7. 1/42 `01`: "set" without a value byte; toggle or enable is unknown.
8. 7/13 GoMore version: the reply format. 7/0 second byte meaning unknown.
9. 5/3: which string is the name and which is the version.
10. 2/3 `trainingDays`, 2/21 `state`, 2/24 measuring value, 2/29 list content, 3/27 first byte, 7/15 state values: raw bytes, meaning unknown.
11. Timeouts and retry rules of the recording download.
12. DST: the conversion uses the phone's current zone rules; data recorded across a DST change may shift by one hour.
13. Which optional features the WOWME Vital firmware really answers (recording, display, light, BP, temperature) can only be found on the device.
