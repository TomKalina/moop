# How the numbers are computed

Everything is computed on the device from what the band stores. The code is `src/data/scores.ts`, with tests.
Each of MOOP's own numbers in detail, with the code that computes it, why it is built that way and what the studies say:
[ALGORITHMS.md](ALGORITHMS.md).

| Number | Where it comes from |
|---|---|
| Steps, energy, distance | counted by the band (day totals, per half-hour) |
| Heart rate | the band's stored value every 5 minutes |
| Resting heart rate | the band's own value when it gives one; otherwise the average of the six lowest readings of the night (labelled as an estimate) |
| HRV, blood oxygen, the band's temperature, stress, body energy | the band's stored values; HRV below 30 ms counts as none (the band fills gaps with 25–29). HRV and temperature are shown with a warning and used for nothing else ([ALGORITHMS.md](ALGORITHMS.md#the-bands-hrv)) |
| Sleep stages, naps, chronotype | the band's own algorithm |
| **Sleep score** | MOOP's own, 0–100: the night's sleep against your sleep goal, 40 points (naps are not part of it); regularity, 20 points: falling asleep within 30 minutes of your usual time (the median of up to 7 earlier nights) gives all, 2 hours off nothing; efficiency from 80 % to 95 %, 15 points; share of deep and REM sleep from 30 % to 55 %, 15 points; minutes awake during the night from 45 down to 5, 10 points. Without 3 earlier nights the other four count for the whole. 85+ excellent, 70+ good, 55+ average. The band's own score is shown beside it. |
| **Sleep efficiency** | asleep / (asleep + awake) |
| **Recovery** 1–99 % | Resting heart rate is the mean of the six lowest readings during the night that ends on the day (before 7:00 without a night). "Usual" is the median of up to 7 earlier days, so one bad night does not move it; each input moves the score by at most 30 points. `66 − 4 × (resting HR − usual) + 0.2 × (sleep % of 8 h − 85)`; shown from 3 earlier days with a resting heart rate. 67+ good, 34–66 middle, below low. The band's HRV is not part of it ([ALGORITHMS.md](ALGORITHMS.md#recovery)). An estimate in the spirit of WHOOP's recovery, not its algorithm. |
| **Heart rate zones** | share of `220 − age`: 50–60, 60–70, 70–80, 80–90, 90+ %. One 5-minute reading counts as 5 minutes. |
| Stress levels | up to 30 relaxed, up to 60 normal, up to 80 raised, above high |
| **Was it a workout?** | every half hour (six of the band's 5-minute readings) whose mean is at the effort limit or above, with at least half of its readings there, not covered by a workout or sleep; overlapping half hours joined, the ends trimmed to a reading at the limit, at least 30 minutes, ended at least 15 minutes ago, in the last 7 days. The effort limit is resting heart rate + 40 % of the reserve (`220 − age` minus resting), e.g. 100 bpm for resting 42 at 34 years. The suggested sport is the one of your own workouts within 90 minutes of that time of day, up to 8 weeks before or after (not the same evening), the same weekday counting three times. A walk or run the band recognised itself is asked about too when its average heart rate is 15 or more above that limit ("filed as walking, but…"); naming it renames that record. With MOOP firmware, 30 minutes to 4 hours by day in which the band was off the wrist and not charging are asked about as well ("What did you do?"); such a workout has no heart rate and no energy. Named, a stretch becomes a workout with those readings; "not a workout" is remembered for a month. |
| **Energy of a workout you add or name** | the band's energy per half-hour where it gives one; the WOWME Vital gives none, so it is worked out from the heart rate during the workout, your weight, age and sex (Keytel et al. 2005): men `(−55.0969 + 0.6309 × HR + 0.1988 × kg + 0.2017 × age) / 4.184` kcal a minute, women `(−20.4022 + 0.4472 × HR − 0.1263 × kg + 0.074 × age) / 4.184`. |
| **Recommended strain** | `30 + 0.55 × recovery`, between 30 and 85: a recovery of 90 % allows about 80, 66 % about 66, 20 % about 41. The strain ring fills towards it; in the spirit of WHOOP's strain target, not its algorithm. |
| **The rings on Today** | recovery (green 67 and more, yellow 34–66, red 33 and less), sleep score, and the day's strain against the recommended strain. The middle shows the recovery in the morning, the strain from 11:00, tonight's sleep need from 20:00. |

None of this is validated against medical equipment.
