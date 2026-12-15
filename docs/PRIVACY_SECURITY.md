# Privacy and security

## What MOOP does with your data

- **Stays on the device.** Days, sleep, workouts, measurements, profile and goals are kept in the app's local storage
  (AsyncStorage: app-private storage on the phone, the browser's storage for the page on the web).
- **Notifications to the band (Android, off by default).** When you switch it on and allow notification access in Android's
  settings, MOOP sees each new notification's app (package name), whether it is ongoing or a group summary, and its category.
  It never reads the title or text. For a call, SMS or message from an app you enabled it sends the band one number, the kind
  of message, so the band buzzes in that pattern. Nothing leaves the phone except that byte to your band over Bluetooth. While
  it is on, a foreground service with a quiet notification keeps MOOP and the Bluetooth connection alive in the background.
- **Shake control (Android, off by default).** The band's own shake gesture, counted (one, two or three shakes), can play or pause
  music, skip a track, ring the phone, or call a web address you enter (for example a Home Assistant webhook). Only that last
  action uses the network: an empty POST with the number of shakes, to your address only.
- **No network, unless you add an AI key.** MOOP has no server, no account, no telemetry and no update check. The one exception
  is the optional *AI assistant* (Me → AI assistant): only after you enter your own key for an AI provider (OpenRouter by default,
  any OpenAI-style API), and only when you tap a button, it sends a text summary, by default of your last 14 days (profile without name,
  daily sleep, resting heart rate, HRV, steps, skin temperature, workouts; no band name or address) to that provider. *What is
  sent* shows the exact text first. *AI settings → What the assistant gets* picks the parts: the profile, goals, estimates,
  workouts, 14 to all days of the daily overview, and none to all days of the band's 5-minute readings (*Send everything*). The key stays in the phone's keystore. Remove the key and nothing is sent again.
  Follow-up questions send the last 10 messages of the conversation with them; the conversation itself is kept only on this
  device (AI settings → Delete the conversation). What you write under *About me* (goal, health and limits, routine) is also
  kept only on the device and is sent with every question, as *What is sent* shows; Delete removes it.
  The assistant can propose changes (add a workout, change a workout's sport, delete one, set the daily goals). Each shows as a
  card under the answer and nothing changes until you tap *Do it*. What you tell it about yourself it keeps at once as a short
  note (*Forget* under the answer takes it back); the notes are listed under *What the assistant remembers*, kept on the device,
  sent with every question, and deleted with ×.
- **Leaves only when you say so.** *Me → Export all data* hands a JSON text to the system share sheet (phone) or the clipboard
  (browser). *Survey of functions* and *Communication log* can be shared the same way; they contain what your band answered,
  not your identity. The shared survey cuts the band's Bluetooth address to its maker's part and leaves out the band's system
  id and serial number, so it can go into a public issue; the screen still shows them in full. On the web the survey usually
  cannot see the address at all (the browser hides it).
- **Health Connect (Android, off by default).** With *Me → Health Connect* on, MOOP writes the last 7 days (steps, distance,
  energy, heart rate, HRV, blood oxygen, skin temperature, sleep, workouts) to Health Connect after each read of the band.
  Health Connect is a store on the phone, not a network service; you choose there which other apps may read the data. MOOP only
  writes, it asks for no read permission. Every record has a fixed id, so sending the same day again replaces it.
- **Background reading (Android, on by default).** Every few hours Android lets MOOP connect to your band and read it while the
  app is closed. It talks only to the band over Bluetooth; nothing goes to the internet. *Band → Read in the background* turns it
  off.
- **Notifications and widget.** The morning summary and the bedtime reminder are local notifications made on the phone; the
  widget draws numbers saved on the phone. The notification library (expo-notifications) ships the Firebase Cloud Messaging
  SDK for push messages; MOOP has no Firebase configuration and never asks for a push token, so it stays inactive and sends
  nothing.
- **Backup.** *Me → Save a backup* writes a JSON file and hands it to the share sheet; *Restore from a backup* reads such a file
  and adds what the phone lacks. The file is yours to keep; MOOP sends it nowhere by itself.
  Android's automatic app backup to the Google account is turned off for MOOP (from 0.5.16), so the data does not go to the
  cloud that way either.
- **Delete.** *Me → Delete the data on this device* removes everything MOOP stored. What was sent to Health Connect stays there
  until you delete it in Health Connect.

- **Firmware.** MOOP never updates the band's firmware and asks no server about it. Each release of the app carries the newest
  firmware known for each model; when your band has an older one, Today says so and points to the band's official app.

## What MOOP writes to the band

A sync sets the band's clock (once a day) and, in the morning, may close a sleep session the band still holds open, as the
vendor's app does. Your profile and goals are written only after you save them in MOOP. Everything else is written only when
you change a setting, start a measurement or a workout, or press a button.

## What you should know about the band itself

These are properties of the hardware and its firmware, not of MOOP:

- **No pairing, no PIN.** Any app on any device within Bluetooth range can connect to the band and read or change it, as MOOP
  does. While the band is connected to your phone it accepts no second connection.
- **A fixed Bluetooth address.** The band can be recognised by it.
- The band has no Wi-Fi or mobile radio: by itself it sends nothing anywhere.

## What the vendor's app does

Observed in Da Halo 2.0.2 for Android: it sends a summary of several days of sleep, steps, HRV and heart rate together with age,
sex, height and weight to an AI service of the vendor, the band's Bluetooth address to the vendor's update and warranty servers,
and a phone identifier to its support server. It asks for access to SMS, contacts, call log, background location and all
notifications. MOOP needs none of that: on Android only "Nearby devices".
