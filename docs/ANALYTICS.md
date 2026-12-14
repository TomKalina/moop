# How the numbers are computed

Everything is computed on the device from what the band stores. The code is `src/data/scores.ts`, with tests.

| Number | Where it comes from |
|---|---|
| Steps, energy, distance | counted by the band (day totals, per half-hour) |
| Heart rate | the band's stored value every 5 minutes |
| Resting heart rate | the band's own value when it gives one; otherwise the average of the six lowest readings of the night (labelled as an estimate) |
| HRV, blood oxygen, skin temperature, stress, body energy | the band's stored values |
| Sleep stages, naps, chronotype | the band's own algorithm |
| **Sleep score** | MOOP's own, 0–100: length against your sleep goal, 50 points (a nap counts at half its length); efficiency from 70 % to 90 %, 20 points; share of deep and REM sleep from 15 % to 40 %, 15 points; minutes awake during the night from 60 down to 10, 15 points. 85+ excellent, 70+ good, 55+ average. The band's own score is shown beside it. |
| **Sleep efficiency** | asleep / (asleep + awake) |
| **Recovery** 1–99 % | `66 + 120 × (HRV / usual HRV − 1) − 4 × (resting HR − usual) + 0.2 × (sleep % of 8 h − 85)`. "Usual" is the average of up to 7 earlier days; shown from 3 days of data. 67+ good, 34–66 middle, below low. An estimate in the spirit of WHOOP's recovery, not its algorithm. |
| **Heart rate zones** | share of `220 − age`: 50–60, 60–70, 70–80, 80–90, 90+ %. One 5-minute reading counts as 5 minutes. |
| **Skin temperature deviation** | the day's average minus the average of up to 30 earlier days; shown from 3 days of data |
| Stress levels | up to 30 relaxed, up to 60 normal, up to 80 raised, above high |
| **Was it a workout?** | at least 20 minutes of the band's 5-minute heart rate at 60 % of `220 − age` or more (one missing reading allowed), not covered by a workout or sleep, ended at least 15 minutes ago, in the last 7 days. The suggested sport is the one of your own workouts within 90 minutes of that time of day, up to 8 weeks before or after (not the same evening), the same weekday counting three times. Named, it becomes a workout with those readings; "not a workout" is remembered for a month. |

None of this is validated against medical equipment.
