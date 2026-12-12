# Privacy and security

## What MOOP does with your data

- **Stays on the device.** Days, sleep, workouts, measurements, profile and goals are kept in the app's local storage
  (AsyncStorage: app-private storage on the phone, the browser's storage for the page on the web).
- **No network.** MOOP has no server, no account, no telemetry and no update check. It makes no network request at all.
- **Leaves only when you say so.** *Me → Export all data* hands a JSON text to the system share sheet (phone) or the clipboard
  (browser). *Survey of functions* and *Communication log* can be shared the same way; they contain what your band answered,
  not your identity. On the web the survey does not show the band's Bluetooth address (the browser hides it).
- **Health Connect (Android, off by default).** With *Me → Health Connect* on, MOOP writes the last 7 days (steps, distance,
  energy, heart rate, HRV, blood oxygen, skin temperature, sleep, workouts) to Health Connect after each read of the band.
  Health Connect is a store on the phone, not a network service; you choose there which other apps may read the data. MOOP only
  writes, it asks for no read permission. Every record has a fixed id, so sending the same day again replaces it.
- **Delete.** *Me → Delete the data on this device* removes everything MOOP stored. What was sent to Health Connect stays there
  until you delete it in Health Connect.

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
