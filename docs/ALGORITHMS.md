# How MOOP computes its numbers

Every number MOOP shows comes from one of two places:

- **The band's own values.** Steps, distance, the day's energy, heart rate every 5 minutes, HRV every 30 minutes, SpO2,
  stress 1–99, "body energy", the night's temperature and the sleep stages are computed inside the band (sleep stages by a
  licensed GoMore algorithm). MOOP stores and shows them as they arrive.
- **MOOP's own estimates.** Everything below is computed on the phone from the band's values. All of it lives in `src/data/`
  as pure functions with tests next to them (`*.test.mjs`), so the formulas can be read and checked without a band.

None of this is a medical device or a diagnosis. Each section says where the code is, which screens use it, why it is built
this way, and what the medical and sports-science literature says about it (checked in December 2026). Several constants have
no study behind the exact number; those are marked **heuristic**.

A caveat for all of it: no peer-reviewed study has validated a MoYoung/CRP band (the WOWME Vital and its sister models) for
heart rate, HRV, sleep, SpO2 or temperature. The good results of Oura or WHOOP do not carry over, and in every comparison the
cheaper wrist devices err more ([Dial 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12367097/),
[Schyvens 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12038347/)). One owner's data suggest that the band's HRV is bounded
to 25–60 ms and its "skin temperature" (about 36.2 °C) is closer to body temperature than to wrist skin (about 31–35 °C,
[Smarr 2020](https://doi.org/10.1038/s41598-020-78355-6)); both may be model outputs rather than raw measurements. This is why
MOOP compares a person mainly with their own earlier values.

## Recovery

- **Code:** `src/data/scores.ts` → `recoveryOf`, `recoveryMissing`; tone and advice in `src/data/day.ts` → `recoveryTone`,
  `dayAdvice`.
- **Used on:** Today (the outer ring, its centre and the advice line), Day in detail (`app/day.tsx`), the week strip
  (`src/ui/dayCards.tsx` → `WeekStrip`), the morning notification (`src/data/digest.ts`), the widget, the question of the day,
  the habit journal, migraine links and the AI summary.
- **What it does:**
  - The night's HRV is the mean of the band's HRV readings that fall inside the night's sleep, from at least 4 readings
    (`MIN_HRV`). Without a night it falls back to the day's readings.
  - The resting heart rate comes from [Resting heart rate](#resting-heart-rate).
  - The baseline is the **median** of up to 7 earlier days that have both values, searching up to 21 days back. At least 3
    such days are needed, otherwise there is no recovery.
  - `recovery = 66 + hrv + resting + sleep`, each part capped at ±30 points (`PART_CAP`):
    - `hrv = (today / baseline − 1) × 120`;
    - `resting = −(today − baseline) × 4` per bpm;
    - `sleep = (sleep % − 85) × 0.2`, where sleep % = minutes asleep / 480 × 100, at most 100.
  - The result is clamped to 1–99. 67 and more is good, 34–66 medium, 33 and less low.
- **Why this way:** HRV above one's own usual and a resting heart rate below it are the two signals the HRV-guided training
  literature relies on ([Plews 2014](https://doi.org/10.1123/ijspp.2013-0455),
  [Buchheit 2014](https://www.frontiersin.org/articles/10.3389/fphys.2014.00073/full)). Night readings are used because the
  band files a day's HRV only once the day is over, and because whole-night averages are where wrist devices come closest to
  ECG ([Dial 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12367097/)). The median keeps one bad night (an illness, a party)
  from moving what "usual" is. The caps stop any single input from deciding the day. 66 as a usual day follows WHOOP's
  convention that a usual day sits in the middle band.
- **What the evidence says:**
  - The weights (×120, ×4, ×0.2), the caps and the base of 66 are **heuristic**. No manufacturer's recovery or readiness
    score has a published, independent validation ([Doherty 2025](https://doi.org/10.1515/teb-2025-0001)).
  - With normal day-to-day HRV noise of 10–20 %, the ×120 gain lets noise alone move the score by 12–24 points; the HRV part
    reaches its cap at ±25 %.
  - The literature works with ln(RMSSD), a baseline of about 4 weeks and a normal range of ±0.5 SD of one's own values
    ([Plews 2014](https://doi.org/10.1123/ijspp.2013-0455), [Vesterinen 2016](https://pubmed.ncbi.nlm.nih.gov/26909534/)).
  - Pulse-derived HRV differs systematically from ECG HRV ([Kantrowitz 2025](https://doi.org/10.3389/fphys.2025.1630032)).
- **Planned changes:** ln HRV and personal z-scores from 14–28 nights with a ±0.5 SD dead band; night data only in the
  baseline; at least 6 readings and half of the night covered; the sleep part against the age goal instead of a fixed 480
  minutes.

## Resting heart rate

- **Code:** `src/data/scores.ts` → `summarize` (with `lowestSix`, `sleepReadings`); a second variant in
  `src/data/efforts.ts` → `restingOf`.
- **Used on:** the heart rate tile and page, recovery, the effort limit, Trends and the AI summary.
- **What it does:** the band's own value when it sends one; otherwise the mean of the six lowest readings (30 bpm or more)
  during the night's sleep; otherwise the six lowest of the first 7 hours of the day. `restingOf` (for effort detection) takes
  the six lowest of the whole day and falls back to 60.
- **Why this way:** six readings, not one, so a single dip or artefact cannot set the value. Sleep, because that is where
  heart rate is lowest and wrist sensors are most accurate (resting heart rate errs only 1–1.8 bpm on tested devices,
  [Dial 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12367097/)).
- **What the evidence says:** the method is sound, but MOOP has two definitions, and mixing the band's value with its own
  inside one baseline can look like a 2–5 bpm change. A person's resting heart rate is normally stable
  ([Quer 2020](https://doi.org/10.1371/journal.pone.0227709)).
- **Planned change:** one definition everywhere: the lowest contiguous 30 minutes during sleep.

## Strain

- **Code:** `src/data/strain.ts` → `strainOf`, `strainLevel`; the heart rate zones on the heart rate page in
  `src/data/scores.ts` → `hrZones`.
- **Used on:** Today (the inner ring and the "Strain and sleep" card), Day in detail, the share card, the widget and the AI
  summary.
- **What it does:**
  - Maximum heart rate = 220 − age.
  - Zones by % of the maximum: below 50 % not counted, then 50–60, 60–70, 70–80, 80–90 and 90 % and more, weighted 1 to 5.
  - Load = minutes in each zone × its weight + 4 per 1000 steps. A workout's own heart rate counts for its time; elsewhere
    each 5-minute reading counts as 5 minutes.
  - `strain = 100 × (1 − e^(−load / 220))`, so every extra hour counts less. Below 30 light, below 60 moderate, below 80
    high, otherwise very high.
- **Why this way:** the zones and weights are Edwards' training load (TRIMP), which agrees with session effort ratings about
  as well as Banister's (r ≈ 0.8, [Shaw 2020](https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2020.00480/full))
  and needs nothing but heart rate and age. The saturating curve gives a 0–100 scale where an ordinary day of walking is about
  15 and an hour in zone 4 about 70. Steps add a little so that a day of walking without much heart rate change still counts.
- **What the evidence says:**
  - Every age-only maximum (220 − age, [Tanaka 2001](https://pubmed.ncbi.nlm.nih.gov/11153730/),
    [Gellish 2007](https://pubmed.ncbi.nlm.nih.gov/17468581/), [Nes 2013](https://pubmed.ncbi.nlm.nih.gov/22376273/)) misses
    a given person by about ±10 bpm; Tanaka beats 220 − age by only about 1 bpm
    ([Martin 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12574831/)).
  - Guidelines anchor intensity on heart-rate reserve, not % of maximum
    ([INTERLIVE](https://pmc.ncbi.nlm.nih.gov/articles/PMC11946962/),
    [Swain 1997](https://pubmed.ncbi.nlm.nih.gov/9139182/)). With a low resting heart rate, MOOP's zone 1 is mostly "very
    light".
  - The wrist reads about 7 bpm low in strength training ([Zhang 2020](https://pubmed.ncbi.nlm.nih.gov/32552580/)), so
    CrossFit and boxing come out too low.
  - `SCALE = 220`, the step weight and the 0–100 curve are **heuristic**. Ratios of acute to chronic load are not supported
    ([Impellizzeri 2020](https://pubmed.ncbi.nlm.nih.gov/32502973/)).
- **Planned changes:** maximum = the higher of Tanaka and one's own observed peak, or an entered value; zones by heart-rate
  reserve (30/40/60/75/90 %) with the night's resting heart rate; walking load from cadence (100+ steps a minute,
  [Tudor-Locke 2019](https://pubmed.ncbi.nlm.nih.gov/30654810/)) only where no heart rate covers the time; `SCALE`
  recalibrated afterwards.

## Strain target, ring centre and advice

- **Code:** `src/data/day.ts` → `strainTarget`, `centreFor`, `dayAdvice`.
- **Used on:** Today (the inner ring is strain against the target; the centre and the advice line), Day in detail and the
  morning notification.
- **What it does:** target = 30 + 0.55 × recovery, clamped to 30–85. The ring centre shows recovery in the morning, strain
  after 11:00 and tonight's sleep need after 20:00. The advice says "train hard", "normal training" or "rest" by the recovery
  band, and "now rest" once strain reaches the target; with "feeling ill" ticked in the journal it says to rest.
- **Why this way:** in the spirit of WHOOP's strain target: a well-recovered day allows more.
- **What the evidence says:** every HRV-guided training trial used **two or three bands** (hard when HRV is in the normal
  range, easy when below), not a continuous line, and the benefits are modest
  ([Düking 2021](https://pubmed.ncbi.nlm.nih.gov/34489178/)). The formula is **heuristic**.
- **Planned change:** three bands relative to one's own usual strain over 28 days, shown as a suggestion.

## Sleep score

- **Code:** `src/data/scores.ts` → `sleepScore`, `scoreOfDay`, `usualSleepStart`, `eveningMinutes`.
- **Used on:** Today (the middle ring and the sleep card), the Sleep page, Trends, the share card, the morning notification,
  CSV, the habit journal, migraine links and the AI summary.
- **What it does:** 0–100 from five parts:
  - length 40 points: asleep (naps at half) against the age goal;
  - efficiency 15: full at 95 %, none at 80 %;
  - deep + REM 15: full at 55 % of the time asleep, none at 30 %;
  - continuity 10: full at 5 minutes awake inside the night, none at 45;
  - regularity 20: full when falling asleep within 30 minutes of the median of up to 7 earlier nights, none at 2 hours
    off. Without 3 earlier nights the first four parts are scaled to 100.
  - 85 and more excellent, 70 good, 55 average, below poor. The band's own score is shown separately.
- **Why this way:** the parts are the ones sleep medicine and the vendors use (length, efficiency, stages, awakenings,
  regularity). Regularity has 20 points because in about 61,000 UK Biobank participants it predicted mortality better than
  sleep length ([Windred 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC10782501/)). Thresholds were set stricter after the
  earlier version gave 86–100 on almost every night.
- **What the evidence says:**
  - The thresholds are stricter than any norm: a night that meets the National Sleep Foundation's norms (7 h, 85 %
    efficiency, 20 minutes awake) scores about 72 ([Ohayon 2017](https://escholarship.org/content/qt9xc5x5h2/qt9xc5x5h2.pdf),
    [Watson 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4434546/)).
  - Wrist devices get deep sleep right only 47–70 % of the time and REM 33–69 %
    ([Schyvens 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12038347/),
    [Chinoy 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8120339/)); normal deep + REM is about 37–50 %, so full points at
    55 % reward an abnormal night ([Ohayon 2004](https://pubmed.ncbi.nlm.nih.gov/15586779/)).
  - Wrist devices recognise wakefulness poorly (18–54 %, [Chinoy 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8120339/)),
    so efficiency and continuity are usually overstated.
  - Regularity is best measured from both falling asleep and waking up over 7 nights
    ([Fischer 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8503839)).
  - The weights are **heuristic**: no vendor publishes or validates them.
- **Planned changes:** full length points from 7 h; efficiency from 75 % (none) to 90 % (full); awakenings longer than 5
  minutes instead of awake minutes; stages at most 5 points with a 35–50 % plateau over at least 5 nights; regularity from
  falling asleep and waking up.

## Sleep goal and sleep need

- **Code:** `src/data/scores.ts` → `sleepGoalHours`; `src/data/strain.ts` → `sleepNeed`.
- **Used on:** the sleep score, the Sleep page, the ring centre in the evening, the "Strain and sleep" card, Day in detail,
  the widget and the AI summary.
- **What it does:**
  - Goal by age: up to 2 years 12 h, 5 years 11 h, 13 years 10 h, 17 years 9 h, 64 years 8 h, older 7 h.
  - Need tonight = goal + (strain − 40) × 0.6 minutes when strain is above 40 (at most 36) + a third of what the last three
    nights fell short of the goal (at most 60) + 15 minutes after a recovery below 34 %.
- **Why this way:** the goals sit inside the recommended ranges for each age
  ([Hirshkowitz 2015](https://doi.org/10.1016/j.sleh.2014.12.010),
  [Paruthi 2016](https://pubmed.ncbi.nlm.nih.gov/27250809/)). Sleep debt is not repaid hour for hour
  ([Banks 2010](https://pubmed.ncbi.nlm.nih.gov/20815182/)), hence a third, capped. The structure follows WHOOP's sleep need.
- **What the evidence says:** the adult goal (8 h) is the middle of the 7–9 h range; the guideline is "7 h or more"
  ([Watson 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4434546/)). Exercise improves the next night's sleep only slightly
  ([Stutz 2019](https://pubmed.ncbi.nlm.nih.gov/30374942/)), and no study gives extra minutes per unit of load or after a
  low recovery: those constants are **heuristic**.
- **Planned changes:** 7.5 h from 65 years; naps counted against the debt; the strain extra capped at 30 minutes and shown as
  a suggestion.

## "Was it a workout?" (effort detection)

- **Code:** `src/data/efforts.ts` → `effortLimit`, `findEfforts`, `restingOf`, `guessSport`; settings in `app/sports.tsx`.
- **Used on:** the "Was it a workout?" card on Today (`src/ui/dayCards.tsx` → `EffortCard`).
- **What it does:** effort limit = resting heart rate + 40 % × (maximum − resting), the Karvonen heart-rate reserve.
  Half-hour windows (six readings) outside workouts and sleep whose mean is at the limit or above, with at least half the
  readings there, are joined; 30 minutes or longer counts. A walk the band recognised itself is asked about when its average
  heart rate is 15 bpm or more above the limit. The percentage and the minutes can be changed under Me → Sports.
- **Why this way:** 40 % of heart-rate reserve is exactly where the ACSM's "moderate intensity" begins
  ([Swain 1997](https://pubmed.ncbi.nlm.nih.gov/9139182/)). Half-hour windows let a training of work and rest count. MOOP asks
  instead of guessing, because a raised heart rate can also be stress, heat or coffee.
- **What the evidence says:** the threshold is sound. Acute stress, food, nicotine and illness also raise heart rate, and no
  study gives false alarm rates for everyday wrist data. `restingOf` uses a different resting heart rate than recovery.
- **Planned changes:** the night's resting heart rate as the anchor; a window with almost no steps shown as "raised heart
  rate, maybe not exercise".

## Energy of a workout from heart rate

- **Code:** `src/data/efforts.ts` → `heartRateKcal`, `slotWorkout`, `refreshEnergy`.
- **Used on:** workouts the band gave 0 kcal (added by hand, named from a raised heart rate, CrossFit and other own sports).
  The day's energy always comes from the band.
- **What it does:** Keytel's equation without VO2max: kJ per minute from the average heart rate, weight, age and sex
  ([Keytel 2005](https://doi.org/10.1080/02640410470001730089)), times the minutes.
- **Why this way:** it needs only what MOOP has (heart rate and the profile) and is the most widely used published equation.
- **What the evidence says:** it was derived from 115 people aged 18–45 in steady running or cycling at 57–90 % of maximum
  heart rate. Below that it overestimates (about 2.9 kcal/min at 70 bpm, twice the resting burn), and for strength training
  wrist energy estimates barely agree with calorimetry ([Yun 2026](https://doi.org/10.3390/bioengineering13101099)). No wrist
  device estimates energy accurately ([Germini 2022](https://doi.org/10.2196/30791),
  [Fuller 2020](https://doi.org/10.2196/18694)).
- **Planned changes:** use it only above about 55 % of maximum heart rate; label strength workouts as a rough estimate;
  consider [Hiilloskorpi 2003](https://doi.org/10.1055/s-2003-40701), which uses heart rate above rest.

## Skin temperature against the usual

- **Code:** `src/data/scores.ts` → `tempDeviation`; also in `src/data/trends.ts` → `insights`.
- **Used on:** the skin temperature tile and page, Trends and the illness question.
- **What it does:** the mean of the night's readings minus the mean of up to 30 earlier days; needs 3 earlier days.
- **Why this way:** people's usual night temperatures differ by several degrees, so only the change against one's own
  value says something ([Smarr 2020](https://doi.org/10.1038/s41598-020-78355-6)).
- **What the evidence says:** the personal baseline is right; 3 days are far too few. The menstrual cycle alone moves night
  temperature by about 0.3 °C ([Shilaih 2018](https://doi.org/10.1042/BSR20171279)).
- **Planned changes:** at least 14 nights, the last 2 days left out of the baseline, the night's median, and a threshold
  from one's own spread (2 SD).

## The illness question

- **Code:** `src/data/questions.ts` → `questionsFor` (kind `sick`), `questionOfDay`; the card in `src/ui/dayCards.tsx` →
  `QuestionCard`; the rest advice in `app/(tabs)/index.tsx`.
- **What it does:** asks "are you feeling ill?" when skin temperature is 0.5 °C or more above usual on two days running and
  the resting heart rate is 3 bpm or more above its 7-day median. A yes ticks "feeling ill" in the journal, and Today then
  advises rest.
- **Why this way:** two signals together give fewer false alarms than one, and a question instead of an alert, because even
  the best published system raised about one non-COVID alert per person
  ([Alavi 2022](https://doi.org/10.1038/s41591-021-01593-2)).
- **What the evidence says:** asking is right. Infection raises resting heart rate by about 7 bpm
  ([Mishra 2020](https://doi.org/10.1038/s41551-020-00640-6),
  [Quer 2021](https://doi.org/10.1038/s41591-020-1123-x)); +3 bpm is within normal variation, alcohol and the cycle
  ([Shilaih 2017](https://doi.org/10.1038/s41598-017-01433-9)). With the band's temperature varying only about 0.1 °C, +0.5 °C
  is about 5 SD.
- **Planned changes:** resting heart rate +5 bpm or 2 SD against a 28-day median without the last 2 days; temperature by
  one's own spread.

## The question of the day and its pace

- **Code:** `src/data/questions.ts` → `questionsFor`, `questionOfDay`, `settle`, `shown`, `answered`, `later`.
- **Used on:** the Question of the day card on Today.
- **What it does:** at most one question a day. After a morning with HRV 25 % or more below the usual or resting heart rate
  5 bpm or more above, it asks which habits were there the day before (into the journal). Every answer halves the wait to the
  next question, down to a day; an unanswered one doubles it, up to a week.
- **Why this way:** the owner's wish: ask as often as the questions get answered. The thresholds aimed at "clearly off, not
  the everyday ups and downs".
- **What the evidence says:** the thresholds are **heuristic**. +5 bpm is about 3–4 drinks above one's usual
  ([Grosicki 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC12970902/)), so ordinary evenings with one or two drinks are
  missed.
- **Planned change:** personal z-scores (±1.5 SD), taking yesterday's strain into account.

## Stress and the calm-down reminder

- **Code:** `src/data/scores.ts` → `stressLevel`, `stressShares`; `src/data/digest.ts` → `stressReminderDue`.
- **Used on:** the stress tile and page, and the calm-down notification.
- **What it does:** the band's 1–99 is shown in the vendor app's bands (up to 30 relaxed, 60 normal, 80 raised, above
  high). The reminder fires at the chosen level or above, between 8:00 and 21:00, at most every 3 hours.
- **Why this way:** the band computes the number and documents nothing; the vendor's bands keep MOOP consistent with what
  owners know from the vendor app.
- **What the evidence says:** the bands have no validation (Garmin uses 25/50/75), and the most studied wrist stress score
  follows heart rate more than HRV and predicts felt stress only weakly
  ([Chen 2026](https://doi.org/10.3389/fpsyg.2026.1953323),
  [Rosenbach 2025](https://doi.org/10.1002/smi.70125)). Walking raises it more than mental stress does.
- **Planned changes:** show it as the band's index against one's own usual values; no reminder while moving.

## SpO2

- **Code:** `src/data/scores.ts` → `stats` (the night's lowest), `src/data/csv.ts` (`spo2_min`).
- **Used on:** the blood oxygen tile and page, CSV.
- **What it does:** the band's spot values as they arrive, with the day's average and lowest.
- **What the evidence says:** consumer wrist devices err by 2–6 % on average and fail on many readings, more so on darker
  skin ([Jiang 2023](https://doi.org/10.1371/journal.pdig.0000296),
  [Sjoding 2020](https://doi.org/10.1056/NEJMc2029240)). The lowest reading of a night is most likely an artefact.
- **Planned change:** the night's median and number of readings instead of the minimum, marked as orientation only.

## Habit journal: what goes with your sleep

- **Code:** `src/data/habits.ts` → `habitEffects`.
- **Used on:** Trends ("What goes with your sleep") and the AI summary.
- **What it does:** over the last 60 logged days, for each habit with at least 3 days with it and 3 without: the difference
  of the next night's sleep score and the next morning's recovery, largest first. Shown as "a pattern, not proof of a cause".
- **Why this way:** a simple before/after a person can follow, with days never logged left out, because an empty day says
  nothing about a habit.
- **What the evidence says:** alcohol has the strongest evidence (resting heart rate up, HRV down, dose-dependent,
  [Pietilä 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC5878366)); caffeine needs about 9 hours before bed
  ([Gardiner 2023](https://www.pubmed.gov/36870101/)); evening exercise matters only when hard and close to sleep
  ([Leota 2025](https://ideas.repec.org/a/nat/natcom/v16y2025i1d10.1038_s41467-025-58271-x.html)); screens, late meals and naps
  have weak or mixed evidence. With 3 days on a side, the largest of ten differences is usually noise; the 10-day minimum
  below comes from a simulation, not a published rule.
- **Planned changes:** nothing shown before 10 days on each side; a range, not one number; weekends and ill days handled
  apart.

## Migraine links

- **Code:** `src/data/migraine.ts` → `setMigraineLevel`, `migraineLinks`; the row in the journal card
  (`src/ui/dayCards.tsx` → `JournalCard`).
- **Used on:** Trends (the Migraine card), the AI summary, CSV.
- **What it does:** migraine level per day (1 mild, 2 moderate, 3 severe), kept apart from the habits. Over 90 days: the
  number of migraine days and their average level; from 3 migraine days the sleep score and recovery before them against
  other days, and habits ticked the day before at least twice and 20 percentage points more often.
- **Why this way:** the sleep and the evening before are the most commonly suspected triggers, and the diary stays one tap a
  day.
- **What the evidence says:** most self-reported triggers fail when tested
  ([Hougaard 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3857910)), every person's are different
  ([Peris 2017](https://pubmed.ncbi.nlm.nih.gov/27179352/)), early warning signs of an attack are often mistaken for
  triggers ([Schulte 2015](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4385011/)), and some effects show two days later
  ([Bertisch](https://pubmed.ncbi.nlm.nih.gov/31843807/)). The 20-point rule flags a chance link in most 90-day windows.
- **Planned changes:** count attack starts instead of days, look 0–2 days back, require 8–12 attacks, and record medication
  days and menstruation ([Verhagen 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9535967)).

## Trends remarks

- **Code:** `src/data/trends.ts` → `insights`, `compare`, `series`.
- **Used on:** the Trends card on Today, the Trends page and the AI summary.
- **What it does:** fixed-size remarks:
  - HRV over the last 3 days against the mean of the 25 days before (at least 7): 15 % or more below, or 10 % or more above;
  - resting heart rate the same way: 4 bpm or more above, or 3 bpm or more below;
  - last night's temperature 0.5 °C or more above the usual;
  - sleep this week against the week before: 30 minutes a night more or less;
  - steps this week against the week before: 20 % more or less.
- **What the evidence says:** the same as for recovery: a change means more against one's own spread than against a fixed
  size, and the HRV and resting heart rate sizes are **heuristic**.

## Reading the band in full or lightly

- **Code:** `src/data/model.ts` → `readMode`; `src/crp/sync.ts` → `syncBand`.
- **What it does:** a full read of the last 7 days when the last full read is older than 4 hours or yesterday is incomplete,
  otherwise only today. Not a health algorithm, but it decides which days the numbers above can use.
