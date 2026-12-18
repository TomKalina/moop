# How MOOP computes its numbers

Every number MOOP shows comes from one of two places:

- **The band's own values.** Steps, distance, the day's energy, heart rate every 5 minutes, HRV every 30 minutes, SpO2,
  stress 1–99, "body energy", the night's temperature and the sleep stages are computed inside the band (sleep stages by a
  licensed GoMore algorithm). MOOP stores and shows them as they arrive.
- **MOOP's own estimates.** Everything below is computed on the phone from the band's values. All of it lives in `src/data/`
  as pure functions with tests next to them (`*.test.mjs`), so the formulas can be read and checked without a band.

Two rules hold for all of them. Readings are filed by wall clock in 5-minute (heart rate, HRV) or 30-minute (steps) slots, and
read back the same way (`src/data/model.ts` → `slotAt`, `slotOfTime`, `dayEnd`), so the two days a year the clocks change (23
or 25 hours) shift nothing. And the band's HRV is not sent to Health Connect: its only HRV record is RMSSD, and the band does
not say which measure its value is (`src/health/records.ts`).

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
- **Used on:** Today (the day summary, `src/ui/daySummary.tsx`), Day in detail (`app/day.tsx`), the week strip
  (`src/ui/dayCards.tsx` → `WeekStrip`), the morning notification (`src/data/digest.ts`), the breathing pace on Calm down
  (`src/data/breath.ts` → `pacedRhythm`), the AI assistant's suggested questions (`src/ai/chat.ts`), the question of the day,
  the habit journal and migraine links. The AI summary does not send the daily recovery itself.
- **What it does:**
  - The night's HRV is the mean of the band's HRV readings that fall inside the night's sleep, from at least 4 readings
    (`MIN_HRV`). Only a day without any night falls back to the day's readings; a night with fewer than 4 readings gives no
    recovery.
  - The resting heart rate comes from [Resting heart rate](#resting-heart-rate).
  - The baseline is the **median** of up to 7 earlier days that have both values, searching up to 21 days back. At least 3
    such days are needed, otherwise there is no recovery.
  - `recovery = 66 + hrv + resting + sleep`, each part capped at ±30 points (`PART_CAP`):
    - `hrv = (today / baseline − 1) × 120`;
    - `resting = −(today − baseline) × 4` per bpm;
    - `sleep = (sleep % − 85) × 0.2`, where sleep % = minutes asleep / 480 × 100, at most 100; 85 (no points) without a
      night.
  - The sum is rounded and clamped to 1–99. The bands come from `recoveryBand`: 67 and more good, 34–66 medium, 33 and less
    low.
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
  - The HRV part reaches its cap at ±25 %. Night-to-night HRV moves by 10–20 % even in training studies, where part of that
    is the body's real response ([Buchheit 2014](https://www.frontiersin.org/articles/10.3389/fphys.2014.00073/full)), so a
    single night can move the score a lot.
  - The literature works with ln(RMSSD), a baseline of about 4 weeks and a normal range of ±0.5 SD applied to the
    **7-day rolling mean**, not to a single night ([Plews 2014](https://doi.org/10.1123/ijspp.2013-0455),
    [Javaloyes 2019](https://doi.org/10.1123/ijspp.2018-0122), [Vesterinen 2016](https://pubmed.ncbi.nlm.nih.gov/26909534/)).
  - Pulse-derived HRV differed systematically from ECG HRV in patients with chronic illness
    ([Kantrowitz 2025](https://doi.org/10.3389/fphys.2025.1630032)); for 13 healthy adults over many nights the better rings
    and bands came within 6–8 % ([Dial 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12367097/)).
  - HRV that the band files only after the day ends can leave a late sleeper's morning with only the evening's readings.
- **Planned changes:** ln HRV against one's own 7-day mean and spread from 14–28 nights, with a floor on the spread so a
  nearly constant value cannot divide by almost zero; night data only in the baseline; a check that the readings cover the
  whole night; the sleep part against the age goal instead of a fixed 480 minutes.

## Resting heart rate

- **Code:** `src/data/scores.ts` → `summarize` (with `lowestSix`, `sleepReadings`); a second variant in
  `src/data/efforts.ts` → `restingOf`.
- **Used on:** the heart rate tile and page, recovery, the effort limit, Trends and the AI summary.
- **What it does:** the band's own value when it sends one; otherwise the rounded mean of the six lowest readings (30 bpm or
  more) during the night's sleep; otherwise the six lowest of the first 7 hours of the day; otherwise none. `restingOf` (for
  effort detection) also starts from the band's value, then takes the six lowest of the whole day and falls back to 60.
- **Why this way:** six readings, not one, so a single dip or artefact cannot set the value. Sleep, because that is where
  heart rate is lowest and wrist sensors are most accurate (resting heart rate errs only 1–1.8 bpm on tested devices,
  [Dial 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12367097/)).
- **What the evidence says:** the method is sound, but MOOP has two definitions, and mixing the band's value with its own
  inside one baseline can look like a 2–5 bpm change. A person's resting heart rate is normally stable
  ([Quer 2020](https://doi.org/10.1371/journal.pone.0227709)).
- **Planned change:** one definition everywhere, from the night only; a lowest contiguous window during sleep (30 minutes,
  or the 2 hours [INTERLIVE](https://pmc.ncbi.nlm.nih.gov/articles/PMC11946962/) uses, which depends less on night length).

## Strain

- **Code:** `src/data/strain.ts` → `strainOf`, `strainLevel`; the heart rate zones on the heart rate page in
  `src/data/scores.ts` → `hrZones`.
- **Used on:** Today (the inner ring and the "Strain and sleep" card), Day in detail, the share card, the widget and the AI
  summary.
- **What it does:**
  - Maximum heart rate = 220 − age.
  - Zones by % of the maximum: below 50 % not counted, then 50–60, 60–70, 70–80, 80–90 and 90 % and more, weighted 1 to 5.
  - Load = minutes in each zone × its weight + 4 per 1000 steps (the larger of the day's total and the sum of its
    half-hours). A workout's heart rate readings share the workout's length equally; elsewhere each 5-minute reading counts as
    5 minutes.
  - `strain = 100 × (1 − e^(−load / 220))`, so every extra hour counts less. Below 30 light, below 60 moderate, below 80
    high, otherwise very high.
- **Why this way:** the zones and weights are Edwards' training load (TRIMP), which agrees with session effort ratings about
  as well as Banister's (r ≈ 0.8, [Shaw 2020](https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2020.00480/full))
  and needs nothing but heart rate and age. The saturating curve gives a 0–100 scale where an ordinary day of walking is about
  15 and an hour in zone 4 about 66. Steps add a little so that a day of walking without much heart rate change still counts.
- **What the evidence says:**
  - Every age-only maximum (220 − age, [Tanaka 2001](https://pubmed.ncbi.nlm.nih.gov/11153730/),
    [Gellish 2007](https://pubmed.ncbi.nlm.nih.gov/17468581/), [Nes 2013](https://pubmed.ncbi.nlm.nih.gov/22376273/)) has
    individual limits of agreement of roughly ±18–24 bpm; Tanaka beats 220 − age by only about 1 bpm on average
    ([Martin 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12574831/)).
  - Guidelines anchor intensity on heart-rate reserve, not % of maximum
    ([ACSM, Garber 2011](https://doi.org/10.1249/MSS.0b013e318213fefb),
    [Swain 1997](https://pubmed.ncbi.nlm.nih.gov/9139182/)). The two disagree most at the ends: with a high resting heart rate
    MOOP's zone 1 is mostly "very light"; with a low one (41 of 186 bpm) the same zone is already 36–49 % of the reserve.
  - The wrist reads about 7 bpm low in strength training ([Zhang 2020](https://pubmed.ncbi.nlm.nih.gov/32552580/)), so
    CrossFit and boxing come out too low.
  - Fixed in December 2026: a workout over midnight counted its whole length on both days, overlapping workouts added up, a
    workout without readings hid the day's own readings, and with a sparser heart rate setting each reading still counted as 5
    minutes. Now each workout counts only inside the day, overlaps once, only workouts with readings stand in for the day, and
    a day reading counts for the band's interval (`readingMinutes`), never past the next reading.
  - `SCALE = 220`, the step weight and the 0–100 curve are **heuristic**. Ratios of acute to chronic load are not supported
    ([Impellizzeri 2020](https://pubmed.ncbi.nlm.nih.gov/32502973/)).
- **Planned changes:** the maximum from an entered value or repeatedly confirmed peaks; zones by heart-rate reserve with the
  night's resting heart rate; steps only as a rough extra where heart rate is missing (MOOP keeps steps per half-hour, too
  coarse for cadence); `SCALE` recalibrated afterwards.

## Strain target, ring centre and advice

- **Code:** `src/data/day.ts` → `strainTarget`, `centreFor`, `dayAdvice`.
- **Used on:** Today (strain against the target; the advice line in the day summary), Day in detail and the morning
  notification data (`src/data/digest.ts`).
- **What it does:** target = 30 + 0.55 × recovery, rounded and clamped to 30–85. The advice says "train hard", "normal
  training" or "rest" by the recovery band, and "now rest" once strain reaches the target; with "feeling ill" ticked in the
  journal it says to rest. With a recovery, Today shows the day summary (`src/ui/daySummary.tsx`), whose style decides what is
  in the middle; `centreFor` only picks the centre of the rings on a day without recovery (strain after 11:00, tonight's sleep
  need after 20:00).
- **Why this way:** in the spirit of WHOOP's strain target: a well-recovered day allows more.
- **What the evidence says:** every HRV-guided training trial used **two or three bands** (hard when HRV is in the normal
  range, easy when below), not a continuous line, and the benefits are modest
  ([Düking 2021](https://pubmed.ncbi.nlm.nih.gov/34489178/)). A high HRV can also come with overreaching
  ([Le Meur 2013](https://pubmed.ncbi.nlm.nih.gov/24136138/)). The formula is **heuristic**.
- **Planned change:** show the usual range of one's own strain and how one feels instead of a target, and no automatic
  "train hard".

## Sleep score

- **Code:** `src/data/scores.ts` → `sleepScore`, `scoreOfDay`, `usualSleepStart`, `eveningMinutes`.
- **Used on:** Today (the middle ring and the sleep card), the Sleep page, Trends, the share card, the morning notification,
  CSV, the habit journal, migraine links and the AI summary.
- **What it does:** 0–100 from five parts:
  - length 40 points: the night's sleep against the age goal (naps are not part of the night's score; they count in the
    sleep debt);
  - efficiency 15: full at 95 %, none at 80 %;
  - deep + REM 15: full at 55 % of the time asleep, none at 30 %;
  - continuity 10: full at 5 minutes awake inside the night, none at 45;
  - regularity 20: full when falling asleep (start plus the awake minutes before the first sleep, `fellAsleep`) is within 30
    minutes of the median of up to 7 earlier nights measured the same way (searched over 14 days), none at 2 hours off.
    Without 3 earlier nights the first four parts are scaled to 100.
  - The night (`sleepOf`): sessions that begin between 18:00 and 10:00, or are 3 hours or longer, joined across wakes under 3
    hours (the band starts a new session after an hour awake; the wake stays as awake minutes); the group with the most sleep
    is the night, the rest are naps. A session ending at 20:00 or later belongs to the next day. So a short late night is
    still a night.
  - 85 and more excellent, 70 good, 55 average, below poor. The band's own score is shown separately.
- **Why this way:** the parts are the ones sleep medicine and the vendors use (length, efficiency, stages, awakenings,
  regularity). Regularity has 20 points because in about 61,000 UK Biobank participants it predicted mortality better than
  sleep length ([Windred 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC10782501/)). Thresholds were set stricter after the
  earlier version gave 86–100 on almost every night.
- **What the evidence says:**
  - The thresholds are stricter than the norms: a 7-hour night with 20 minutes awake inside it, 40 % deep + REM and a usual
    bedtime scores about 82; the National Sleep Foundation counts 85 % efficiency as good, MOOP gives full points only at 95 %
    ([Ohayon 2017](https://escholarship.org/content/qt9xc5x5h2/qt9xc5x5h2.pdf),
    [Watson 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4434546/)).
  - Wrist devices recognise only 47–70 % of the deep-sleep minutes and 33–69 % of the REM minutes found in a sleep lab
    ([Schyvens 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12038347/),
    [Chinoy 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8120339/)). Typical deep + REM is about 37–50 % of the night
    ([Ohayon 2004](https://pubmed.ncbi.nlm.nih.gov/15586779/)), so full points only at 55 % favour unusual nights.
  - Wrist devices recognise wakefulness poorly (18–54 %, [Chinoy 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8120339/)),
    so efficiency and continuity are usually overstated.
  - Regularity is best measured from both falling asleep and waking up over 7 nights
    ([Fischer 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8503839)).
  - The weights are **heuristic**: no vendor publishes or validates them.
- **Planned changes (all heuristic, the norms give indicators, not points):** full length points from 7 h for adults;
  efficiency points reaching full at about 85–90 %; awakenings longer than 5 minutes instead of awake minutes; stages at most 5
  points; regularity from falling asleep and waking up; parts of one night kept together; one start time (with latency) for
  today and the history.

## Sleep goal and sleep need

- **Code:** `src/data/scores.ts` → `sleepGoalHours`; `src/data/strain.ts` → `sleepNeed`.
- **Used on:** the sleep score, the Sleep page, the ring centre in the evening, the "Strain and sleep" card, Day in detail,
  the widget and the AI summary.
- **What it does:**
  - Goal by age: up to 2 years 12 h, 5 years 11 h, 13 years 10 h, 17 years 9 h, 64 years 8 h, older 7 h.
  - Need tonight = goal + (strain − 40) × 0.6 minutes when strain is above 40 (at most 36) + a third of what the nights of
    this day and the two before fell short of the goal (a missing night counts as no shortfall; at most 60) + 15 minutes after
    a recovery below 34 %.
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
- **What it does:** effort limit = resting heart rate + 40 % × (maximum − resting), rounded: the Karvonen heart-rate
  reserve. Half-hour windows (six slots, at least four with a reading) outside workouts and sleep whose mean is at the limit
  or above, with at least half of their readings there, are joined and trimmed to a reading at the limit; 30 minutes or longer
  counts, once it ended at least 15 minutes ago. A walk or run the band recognised itself is asked about when its average heart
  rate is 15 bpm or more above the limit. The percentage and the minutes can be changed under Me → Sports. The sport is
  guessed from one's workouts within 8 weeks at a similar time of day (`guessSport`).
- **Why this way:** 40 % of heart-rate reserve is exactly where the ACSM's "moderate intensity" begins
  ([Garber 2011](https://doi.org/10.1249/MSS.0b013e318213fefb)). Half-hour windows let a training of work and rest count. MOOP asks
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
  ([Keytel 2005](https://doi.org/10.1080/02640410470001730089)), ÷ 4.184 to kcal, never below 0, times the minutes. The
  band's own half-hour energy comes first where it has some; only workouts added by hand or named from heart rate with 0 kcal
  are worked out again (`refreshEnergy`).
- **Why this way:** it needs only what MOOP has (heart rate and the profile) and is the most widely used published equation.
- **What the evidence says:** it was derived from 115 people (of 127) aged 19–45 in steady running or cycling at 57, 77 and
  90 % of maximum heart rate, and checked in 17 others (r = 0.77 without VO2max). Those were the test levels, not proven limits;
  at a low heart rate it gives implausible values (about 2.9 kcal/min at 70 bpm, twice the resting burn), and for strength
  training
  wrist energy estimates barely agree with calorimetry ([Yun 2026](https://doi.org/10.3390/bioengineering13101099)). No wrist
  device estimates energy accurately ([Germini 2022](https://doi.org/10.2196/30791),
  [Fuller 2020](https://doi.org/10.2196/18694)).
- **Planned changes:** show an uncertain estimate rather than a number at low heart rates or in strength workouts, without
  a hard jump at one threshold; keep total and active energy apart; consider
  [Hiilloskorpi 2003](https://doi.org/10.1055/s-2003-40701), which uses heart rate above rest.

## Skin temperature against the usual

- **Code:** `src/data/scores.ts` → `tempDeviation`; also in `src/data/trends.ts` → `insights`.
- **Used on:** the skin temperature tile and page, Trends and the illness question.
- **What it does:** the mean of the day's temperature readings (the band measures mostly at night) minus the mean of the
  daily means of the 30 calendar days before; needs 3 of them; rounded to 0.1 °C. Trends use a separate baseline (days −27 to
  −3, at least 7).
- **Why this way:** people's usual night temperatures differ by several degrees, so only the change against one's own
  value says something ([Smarr 2020](https://doi.org/10.1038/s41598-020-78355-6), measured at the finger).
- **What the evidence says:** the personal baseline is right; 3 days are far too few. The menstrual cycle alone moves night
  temperature by about 0.3 °C ([Shilaih 2018](https://doi.org/10.1042/BSR20171279)).
- **Planned changes:** at least 14 nights, the last 2 days left out of the baseline, the night's median, and a threshold
  from one's own spread with a minimum, so a nearly constant value does not turn tiny changes into alarms; thresholds compared
  before rounding.

## The illness question

- **Code:** `src/data/questions.ts` → `questionsFor` (kind `sick`), `questionOfDay`; the card in `src/ui/dayCards.tsx` →
  `QuestionCard`; the rest advice in `app/(tabs)/index.tsx`.
- **What it does:** asks "are you feeling ill?" when skin temperature is 0.5 °C or more above usual on two days running and
  the resting heart rate is 3 bpm or more above its own baseline (`restingBaseline`: the median of days 3 to 30 before, at
  least 7, the last two left out so a coming illness does not lift it). It does not need HRV, and it compares unrounded values.
  A yes ticks "feeling ill" in the journal, and Today then advises rest.
- **Why this way:** two signals together give fewer false alarms than one, and a question instead of an alert, because even
  the best published system raised about one non-COVID alert per person
  ([Alavi 2022](https://doi.org/10.1038/s41591-021-01593-2)).
- **What the evidence says:** asking is right. In people whose infection showed in their data, resting heart rate rose by a
  median of 7 bpm ([Mishra 2020](https://doi.org/10.1038/s41551-020-00640-6)); resting heart rate change alone separated
  COVID poorly (AUC 0.52) without symptoms ([Quer 2021](https://doi.org/10.1038/s41591-020-1123-x)). +3 bpm is within the
  changes that alcohol and the menstrual cycle cause ([Shilaih 2017](https://doi.org/10.1038/s41598-017-01433-9)). No study
  gives a threshold for this combination: every number here is **heuristic**. One owner's band temperature varied only about
  0.1 °C, so +0.5 °C would be several of his SDs.
- **Planned change (experimental):** temperature by one's own spread instead of a fixed +0.5 °C.

## The question of the day and its pace

- **Code:** `src/data/questions.ts` → `questionsFor`, `questionOfDay`, `settle`, `shown`, `answered`, `later`.
- **Used on:** the Question of the day card on Today.
- **What it does:** at most one question a day. After a morning with HRV 25 % or more below the usual or resting heart rate
  5 bpm or more above, it asks which habits were there the day before (into the journal). Every answer halves the wait to the
  next question, down to a day; an unanswered one doubles it, up to a week.
- **Why this way:** the owner's wish: ask as often as the questions get answered. The thresholds aimed at "clearly off, not
  the everyday ups and downs".
- **What the evidence says:** the thresholds are **heuristic** (compared unrounded since December 2026: −24.6 % is not "a
  quarter below"). A drink raises the night's resting heart rate by roughly 1–1.5 bpm in population data
  ([Grosicki 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC12970902/)), so ordinary evenings are rarely caught. Asking only
  after bad mornings would bias the journal, so days filled in from this question are marked (`asked`) and left out of the
  habit analysis and the migraine links.
- **Planned changes:** thresholds from one's own spread, and yesterday's strain taken into account.

## Stress and the calm-down reminder

- **Code:** `src/data/scores.ts` → `stressLevel`, `stressShares`; `src/data/digest.ts` → `stressReminderDue`.
- **Used on:** the stress tile and page, and the calm-down notification.
- **What it does:** the band's 1–99 is shown in the vendor app's bands (up to 30 relaxed, 60 normal, 80 raised, above
  high). The reminder uses the newest value of the last 2 hours (spot measurements included) and fires at the chosen level or
  above, from 8:00 to before 21:00, at most every 3 hours.
- **Why this way:** the band computes the number and documents nothing; the vendor's bands keep MOOP consistent with what
  owners know from the vendor app.
- **What the evidence says:** the bands have no validation (Garmin uses 25/50/75), and the most studied wrist stress score
  follows heart rate more than HRV and predicts felt stress only weakly
  ([Chen 2026](https://doi.org/10.3389/fpsyg.2026.1953323),
  [Rosenbach 2025](https://doi.org/10.1002/smi.70125)); physical activity raises the underlying heart rate far more than mental
  stress does.
- **Planned changes:** show it as the band's index against one's own usual values; no reminder while moving.

## SpO2

- **Code:** `src/data/scores.ts` → `stats` (the day's lowest), `src/data/csv.ts` (`spo2_min`).
- **Used on:** the blood oxygen tile and page, CSV.
- **What it does:** the band's stored readings with the day's average and lowest (`spo2_min` in CSV is the lowest of the
  whole day). Spot measurements are kept apart (`data.spots`).
- **What the evidence says:** consumer wrist devices err by 2–6 % on average and miss many readings
  ([Jiang 2023](https://doi.org/10.1371/journal.pdig.0000296), which found no significant difference by skin tone); clinical
  fingertip oximeters miss low oxygen more often on darker skin ([Sjoding 2020](https://doi.org/10.1056/NEJMc2029240)). The
  lowest reading of a day is the one most prone to artefacts.
- **Planned change:** the night's median and number of readings instead of the minimum, marked as orientation only.

## Habit journal: what goes with your sleep

- **Code:** `src/data/habits.ts` → `habitEffects`.
- **Used on:** Trends ("What goes with your sleep") and the AI summary.
- **What it does:** over the logged days of the last 60 calendar days, for each habit: the difference of the next night's
  sleep score and of the next morning's recovery, each shown only with at least 3 results on each side; sorted by the larger
  of the two. Shown as "a pattern, not proof of a cause".
- **Why this way:** a simple before/after a person can follow, with days never logged left out, because an empty day says
  nothing about a habit.
- **What the evidence says:** alcohol has the strongest evidence (resting heart rate up, HRV down, dose-dependent,
  [Pietilä 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC5878366)); caffeine needs about 9 hours before bed
  ([Gardiner 2023](https://www.pubmed.gov/36870101/)); evening exercise matters only when hard and close to sleep
  ([Leota 2025](https://ideas.repec.org/a/nat/natcom/v16y2025i1d10.1038_s41467-025-58271-x.html)); screens, late meals and naps
  have weak or mixed evidence. With 3 days on a side and ten habits compared at once, the largest difference is usually noise
  (with ten null comparisons and 80 % intervals, at least one false "finding" appears 89 % of the time). Days filled in from
  the question of the day are left out (`asked`), because they were asked only after bad mornings.
- **Planned changes:** a few chosen habits instead of ten at once, intervals that allow for runs of similar days, a minimum
  that depends on the real number of usable days, weekends and ill days handled apart, and "yes / no / not recorded" per
  habit.

## Migraine links

- **Code:** `src/data/migraine.ts` → `setMigraineLevel`, `migraineLinks`; the row in the journal card
  (`src/ui/dayCards.tsx` → `JournalCard`).
- **Used on:** Trends (the Migraine card), the AI summary, CSV.
- **What it does:** migraine level per day (0 no migraine, 1 mild, 2 moderate, 3 severe), kept apart from the habits; "No"
  is kept as an explicit answer, tapping the chosen level again clears the day. Over 90 days including today: the number of
  migraine days and their average level; with at least 3 on each side the sleep score and recovery before them against other
  observed days (marked "No" or with the journal filled in, and with band data), and habits ticked the day before at least twice and 20 percentage points more often (rounded).
- **Why this way:** the sleep and the evening before are the most commonly suspected triggers, and the diary stays one tap a
  day.
- **What the evidence says:** self-reported triggers often fail when tested: light and exercise brought on an attack in only
  6 of 27 patients ([Hougaard 2013](https://pubmed.ncbi.nlm.nih.gov/23345632/)); among people with an identified trigger, 85 %
  had a unique profile ([Peris 2017](https://pubmed.ncbi.nlm.nih.gov/27179352/)); early warning signs of an attack are often
  mistaken for triggers ([Schulte 2015](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4385011/)); poor self-reported sleep
  efficiency went with a migraine the day after next, while actigraphy results were mixed
  ([Bertisch](https://pubmed.ncbi.nlm.nih.gov/31843807/)). With ten habits and few attacks, the 20-point rule often flags a
  chance link.
- **Planned changes:** count attack starts instead of days, chosen questions instead of all habits, correction for many comparisons; record medication days (medication-overuse headache needs ≥10–15 days a month for
  more than three months, [ICHD-3](https://ichd-3.org/8-headache-attributed-to-a-substance-or-its-withdrawal/8-2-medication-overuse-headache-moh/))
  and menstruation ([Verhagen 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9535967)).

## Trends remarks

- **Code:** `src/data/trends.ts` → `insights`, `compare`, `series`.
- **Used on:** the Trends card on Today and the AI summary (at most four remarks).
- **What it does:** fixed-size remarks:
  - HRV (the day's mean) over the last 3 days (one day with a value is enough) against the mean of the 25 days before (at
    least 7): 15 % or more below, or 10 % or more above;
  - resting heart rate the same way: 4 bpm or more above, or 3 bpm or more below;
  - last night's temperature 0.5 °C or more above the usual;
  - sleep this week against the week before: 30 minutes a night more or less;
  - steps this week against the week before: 20 % more or less (today, still incomplete, counts in; a day of 0 steps counts
    as missing).
- **What the evidence says:** the same as for recovery: a change means more against one's own spread than against a fixed
  size, and the HRV and resting heart rate sizes are **heuristic**.

## Reading the band in full or lightly

- **Code:** `src/data/model.ts` → `readMode`; `src/crp/sync.ts` → `syncBand`.
- **What it does:** a full read when the last one is older than 4 hours or yesterday is incomplete (read less than 25 hours
  after its midnight); a full read skips past days already complete unless their HRV is missing. Otherwise only today. Not a
  health algorithm, but it decides which days the numbers above can use.
- A full read in the morning (5–12 h) closes a sleep session the band still holds open, as the vendor's app does, but only
  with the app in front (`endSleep`); a background read never does.
