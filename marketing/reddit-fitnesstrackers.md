# r/fitnesstrackers

Image: marketing/reddit-collage.png (also https://moop.kaln.cz/promo/moop-collage.png)

## Title

I made a free, offline app for the cheap screenless "WHOOP-style" bands (WOWME Vital, Zeb-Fit, URBAN ARC, Pebble Qore…) – no account, no cloud

## Body

I bought a WOWME Vital, a screenless band sold by Alza (a Czech shop) for about €35–47. It turned out to be a MoYoung band: the same hardware is sold under 100+ names, including Zebronics Zeb-Fit S3/S4, URBAN ARC, Pebble Qore and the Ice-Watch ICE smart band.

The vendor app (Da Halo) works, but I didn't like that it sends summaries of my sleep, heart rate and HRV together with my age, height and weight to the vendor's AI service, and that it asks for SMS, contacts and call-log permissions.

So I wrote MOOP. It talks to the band directly over Bluetooth and keeps everything on your phone. It makes no network request at all.

What it shows:

- recovery / sleep / activity rings (simple, documented estimates, not WHOOP's algorithm)
- sleep stages, score and naps
- heart rate, HRV and SpO2 with daily charts
- skin temperature every night: the Vital measures it, but the vendor app hides it
- workouts with heart rate zones, alarms, find the band
- a "survey of functions" that asks your band what its firmware actually supports

It runs in Chrome or Edge (Web Bluetooth) and as an Android app. English, Czech and Hindi. MIT licensed.

Honest status: so far it's tested only with the WOWME Vital. The sister bands use the same protocol, so they *should* work, but I need people to try. If you own one, the survey screen tells you (and me) what yours can do.

- Web app (Chrome on Android or desktop): https://app-moop.kaln.cz
- Demo without a band: https://app-moop.kaln.cz/?demo
- Supported bands: https://moop.kaln.cz/devices/
- Code: https://github.com/TomKalina/moop

I'm the developer. Not a medical device, and not affiliated with MoYoung or any seller. Happy to answer questions.
