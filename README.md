# MOOP

**Your band. Your data. Your device.** An offline companion app for screenless MoYoung fitness bands: the WOWME Vital sold by
Alza and its sister models sold under a hundred other names. No account, no cloud, no subscription.

MOOP talks to the band directly over Bluetooth, keeps everything on your own device and computes recovery, sleep score and heart
rate zones locally. It replaces the vendor's app (Da Halo), which sends a summary of your sleep, heart rate and profile to the
vendor's servers.

One code base in **React Native + Expo**: Android, iOS and the web (Chrome and Edge, over Web Bluetooth).

**[moop.kaln.cz](https://moop.kaln.cz)** · **[Google Play](https://play.google.com/store/apps/details?id=cz.kaln.moop)** · **[open the web app](https://app-moop.kaln.cz)** · **[try the demo without a band](https://app-moop.kaln.cz/?demo)**

<p align="center">
  <img src="docs/assets/today.png" alt="Today: rings of recovery, sleep and activity (Dark)" width="230">
  &nbsp;
  <img src="docs/assets/sleep.png" alt="Sleep stages and score (Dark)" width="230">
  &nbsp;
  <img src="docs/assets/trends.png" alt="Trends over 7, 30 and 90 days (Light)" width="230">
</p>
<p align="center">
  <img src="docs/assets/heart-rate.png" alt="Heart rate through the day (Light)" width="230">
  &nbsp;
  <img src="docs/assets/ai.png" alt="Optional AI assistant with your own key (Neon)" width="230">
  &nbsp;
  <img src="docs/assets/me.png" alt="Colour schemes, backup and CSV export (Light)" width="230">
</p>
<p align="center"><sub>Screenshots of the demo mode with a simulated band, in the Dark, Light and Neon schemes.</sub></p>

> **Not affiliated with MoYoung, Alza or any seller of these bands.** MOOP is an independent, unofficial interoperability
> project. Brand names only identify the hardware it talks to. Use it with a band you own. **MOOP is not a medical device**:
> every number is an approximation, not clinical data. See [DISCLAIMER.md](DISCLAIMER.md).

The name is a nod to [NOOP](https://github.com/ryanbr/noop), which does the same for WHOOP straps and inspired the shape of this
project. No code is shared with it.

## Status

Early. The protocol and the app were developed against one **WOWME Vital** (firmware `MOY-I7W3-1.3.1`):

| Part | State |
|---|---|
| Protocol, sync, scores | 37 unit tests, including frames captured from a real Vital |
| Web (Chrome, Edge) | works with a real Vital |
| Android | on [Google Play](https://play.google.com/store/apps/details?id=cz.kaln.moop) |
| iOS | written, **not yet run on a device** |
| Other bands of the family | untested: see [docs/DEVICES.md](docs/DEVICES.md) |

## Why

- **Own your data.** Heart rate, HRV, blood oxygen, steps, sleep stages and workouts are read straight off the
  band and stored on your device. Nothing is uploaded anywhere.
- **Account-free.** MOOP needs no vendor account and talks to the vendor's server only when you look for a firmware update (model and version, nothing about you). It bypasses no login, paywall or DRM: the band asks for none.
- **Honest about the band.** MOOP says which of the band's numbers are not what their names promise: its HRV comes from a
  few heartbeats and its temperature is not skin temperature, so MOOP shows both with a warning and builds nothing on them. Its
  *Survey of functions* asks your band 84 read-only questions to find out what else it knows.
- **Transparent math.** The sleep score, recovery and heart rate zones are simple, documented
  estimates ([docs/ANALYTICS.md](docs/ANALYTICS.md)).

## Features

| Screen | What it does |
|---|---|
| **Today** | Rings of recovery, sleep and activity; below them the cards you keep, in your order (*Edit Today*): cards for steps, sleep, heart rate, HRV, blood oxygen, stress, body energy, the band's temperature and workouts. Browse back day by day. A first-run guide while no band is connected. |
| **Trends** | Sleep, sleep score, resting heart rate and steps over 7, 30 and 90 days against the period before, and short remarks on Today (resting heart rate off your usual, a shorter week of sleep). Computed on the device. |
| **A value in detail** | The day's chart, lowest/average/highest, a week, heart rate zones, a measurement on request, the all-day measuring interval. |
| **Sleep** | Hypnogram, stages, score, efficiency, naps, heart rate/HRV/SpO2 in sleep, chronotype, the band's own score. |
| **Activity** | Steps, energy, active minutes against your goals, per half-hour. |
| **Workouts** | Start, pause and end a workout on the band, follow it live; records with heart rate and zones; activities the band recognised by itself. A stretch of raised heart rate without a workout comes up on Today as a question ("Hockey?", from your own habits), so a match or a gym hour counts too; so does half an hour or more without the band ("What did you do?"), as at a pool. Your favourite sports (Me → Sports) are offered first wherever you pick one. |
| **Band** | Connect, battery, find the band, alarms (8), heart rate alert, move reminder, vibration, restart, power off, factory reset. On Android the band is also read in the background every few hours (on by default, can be turned off). |
| **Survey of functions** | 84 read-only questions that show what your band's firmware answers. The way to add support for a new model. |
| **Firmware update** | Band → Firmware update: looks for a newer official firmware on the band maker's server when you tap, and installs it over Bluetooth. The new image goes to the bank the band does not run and is confirmed only when the band's checksum matches, so a broken transfer leaves the band as it was. A band on MOOP's own firmware can take newer versions of it by itself, once you allow it. Android app only. |
| **Communication log** | Every command and reply, for debugging. |
| **Me** | Profile and goals (written to the band), colour scheme, Health Connect on Android (write only, off by default), Intervals.icu with your own API key (off by default), a backup file and restoring from it (merged with what the phone holds), CSV for Excel, morning summary and bedtime reminder notifications, a home screen widget (Android), delete everything. |

English, Czech and Hindi (machine translations, native review welcome). A demo mode with a simulated band needs no hardware.

## How your data flows

```
band ──Bluetooth──▶ src/ble (phone: react-native-ble-manager · browser: Web Bluetooth)
                        │
                        ▼
                 src/crp  (frames, commands, decoders, one-question-at-a-time queue, sync)
                        │
                        ▼
                 src/data (days, sleep, workouts; scores)  ──▶  AsyncStorage on this device
                        │
                        ▼
                 app/ + src/ui (Expo Router screens, react-native-svg charts)
```

Every arrow stays on your device. MOOP goes online only for the band's firmware (the band maker's server, with the band's model and version, or MOOP's own), for sending the last week to a server of your own, if you turn that on, for Intervals.icu, if you connect your own account, and for the optional AI assistant: with your own key (OpenRouter or any OpenAI-style API) it sends a summary of the last 14 days to that provider when you tap.

## Quickstart

```
pnpm install
pnpm test            # protocol, sync against the simulated band, scores
pnpm web             # http://localhost:8081  ·  add ?demo for the simulated band
pnpm android         # needs a development build (Bluetooth is a native module; Expo Go will not do)
```

Deploy (static files on Cloudflare Workers): `pnpm export:web && wrangler deploy` for the app (app-moop.kaln.cz),
`pnpm landing && cd landing && wrangler deploy` for the landing page (moop.kaln.cz). Android builds run on EAS
(`eas build -p android --profile preview`).

The Android build is kept small on purpose (`expo-build-properties` in `app.json`): 64-bit ARM only (every phone since about
2017), minified code, shrunk resources and compressed native libraries. A build for all four processor types is about 100 MB.

`MOOP_APP_ID=com.example.moop pnpm android` builds an app with its own id (and the name *MOOP dev*, or `MOOP_APP_NAME`), which
installs beside the one from Google Play instead of asking to remove it. The band talks to one app at a time.

Before connecting, **force-stop the vendor's app**: it holds the band and nothing else can reach it.
Web Bluetooth needs HTTPS (or localhost) and Chrome or Edge.

## Support MOOP

MOOP is free: no ads, no subscription, no account. The iPhone version is written, but publishing it costs
99 USD a year for Apple's developer program. If MOOP is useful to you, a small gift on
**[GitHub Sponsors](https://github.com/sponsors/TomKalina)** pays for it; anything beyond the goal pays the next year.

## Docs

- [docs/PROTOCOL.md](docs/PROTOCOL.md): the Bluetooth protocol
- [docs/DEVICES.md](docs/DEVICES.md): the 143 devices of the family and which are tested (also at [moop.kaln.cz/devices](https://moop.kaln.cz/devices/))
- [docs/ANALYTICS.md](docs/ANALYTICS.md): how each number is computed
- [docs/ALGORITHMS.md](docs/ALGORITHMS.md): each algorithm in detail: where it is in the code, why it is built this way, and the studies behind it
- [docs/PRIVACY_SECURITY.md](docs/PRIVACY_SECURITY.md): what stays where, and what you should know about the band
- [docs/ROADMAP.md](docs/ROADMAP.md): what is next
- [ATTRIBUTION.md](ATTRIBUTION.md), [DISCLAIMER.md](DISCLAIMER.md), [CONTRIBUTING.md](CONTRIBUTING.md)

## License

[MIT](LICENSE). Protocol facts (frame layouts, command numbers, byte offsets) are not copyrightable and are free to reuse.
