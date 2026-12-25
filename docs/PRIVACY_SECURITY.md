# Privacy and security

## What MOOP does with your data

- **Stays on the device.** Days, sleep, workouts, measurements, profile and goals are kept in the app's local storage
  (AsyncStorage: app-private storage on the phone, the browser's storage for the page on the web).
- **No account, no telemetry; the network only for what you ask for.** That is the band's firmware, the AI assistant,
  Intervals.icu once you connect it (below) and, with MOOP firmware on the band, two switches that are off until you turn them
  on.
  *Band firmware* (Band → Firmware update): only when you tap *Look for an update*, MOOP asks the band maker's server
  (api.moyoung.com) whether a newer firmware exists, with the band's model and firmware version and a placeholder instead of
  the band's address; *Update* then downloads the file from the maker's own download server (*.moyoung.com), checks its MD5
  and sends it to the band over Bluetooth. Nothing else is sent. *Look for MOOP firmware* downloads the list of MOOP's own
  firmware, and then the file, from moop-fw.kaln.cz (static files at Cloudflare); the request says nothing about you or the
  band. *Update by itself* on the same page (off by default, only on MOOP firmware) lets MOOP ask that server every few hours
  after a read in the background, and install.
  *Send by itself* (Me → My data, Android, off by default, only on MOOP firmware): once you paste the address of a server with
  its key, MOOP sends there after a read, at most every three hours, the same text as *Share 7 days* (heart rate and the other
  readings, steps, sleep, workouts, battery, age) with the newest part of the communication log, without a name and without the
  band's address. The key stays in the phone's keystore. The server may answer with a message, which MOOP shows as plain text.
  *Stop sending* forgets the address, the key and the message.
  The optional *AI assistant* (Me → AI assistant): only after you enter your own key for an AI provider (OpenRouter by default,
  any OpenAI-style API), and only when you tap a button, it sends a text summary, by default of your last 14 days (profile without name,
  daily sleep, resting heart rate, steps, strain, workouts, the habit journal and, once you log one, migraine days and their level; no band name or address) to that provider. *What is
  sent* shows the exact text first. *AI settings → What the assistant gets* picks the parts: the profile, goals, estimates,
  workouts, 14 to all days of the daily overview, and none to all days of the band's 5-minute readings (*Send everything*). The key stays in the phone's keystore. Remove the key and nothing is sent again.
  Follow-up questions send the last 10 messages of the conversation with them; the conversation itself is kept only on this
  device (AI settings → Delete the conversation). What you write under *About me* (goal, health and limits, routine) is also
  kept only on the device and is sent with every question, as *What is sent* shows; Delete removes it.
  The assistant can propose changes (add a workout, change a workout's sport, delete one, set the daily goals). Each shows as a
  card under the answer and nothing changes until you tap *Do it*. What you tell it about yourself it keeps at once as a short
  note (*Forget* under the answer takes it back); the notes are listed under *What the assistant remembers*, kept on the device,
  sent with every question, and deleted with ×.
- **Leaves only when you say so.** *Me → My data* exports days for Excel, saves a backup file, or copies the
  heart rate of 7 days or all data as text to the clipboard. With MOOP firmware the 7 days also hold the band's
  battery and starts and a few recordings of its light and movement sensors. *Survey of functions* and *Communication log* can be shared too; they contain what your band answered,
  not your identity. The shared survey cuts the band's Bluetooth address to its maker's part and leaves out the band's system
  id and serial number, so it can go into a public issue; the screen still shows them in full. On the web the survey usually
  cannot see the address at all (the browser hides it).
- **Intervals.icu (phone, off by default).** With your own API key in *Me → Intervals.icu*, MOOP sends the last 7 days (sleep
  duration, sleep score, resting heart rate, heart rate and blood oxygen in sleep, steps) over HTTPS to your Intervals.icu account after each
  read of the band. The key stays in the phone's keystore. *Disconnect* forgets it; what was sent stays in your account.
- **Health Connect (Android, off by default).** With *Me → Health Connect* on, MOOP writes the last 7 days (steps, distance,
  energy, heart rate, blood oxygen, sleep, workouts) to Health Connect after each read of the band.
  Health Connect is a store on the phone, not a network service; you choose there which other apps may read the data. MOOP only
  writes, it asks for no read permission. Every record has a fixed id, so sending the same day again replaces it.
- **Background reading (Android, on by default).** Every few hours Android lets MOOP connect to your band and read it while the
  app is closed. It talks only to the band over Bluetooth; nothing goes to the internet unless you turned on *Send by itself* or
  *Update by itself*. *Band → Read in the background* turns it off.
- **Notifications and widget.** The morning summary and the bedtime reminder are local notifications made on the phone; the
  widget draws numbers saved on the phone. On Android they come from MOOP's own small module (`modules/moop-notify`), so the
  app contains no Firebase and no Google Play Services library at all; no push service, no push token.
- **Backup.** *Me → My data → Save a backup* writes a JSON file and hands it to the share sheet; *Restore from a backup* reads such a file
  and adds what the phone lacks. The file is yours to keep; MOOP sends it nowhere by itself.
  Android's automatic app backup to the Google account is turned off for MOOP (from 0.5.16), so the data does not go to the
  cloud that way either.
- **Delete.** *Me → My data → Delete the data on this device* removes everything MOOP stored. What was sent to Health Connect stays there
  until you delete it in Health Connect.

- **Firmware.** Each release of the app carries the newest official firmware known for each model; when your band has an older
  one, Today says so without asking any server. The official firmware is installed only when you tap. MOOP's own firmware too,
  unless you turn on *Update by itself*: then newer versions of it go in by day, with the band charged and no effort going on.
  An update goes to the bank the band does not run, by way of the official firmware, which stays on the band.

## What MOOP writes to the band

A sync sets the band's clock (once a day) and, in the morning with the app open, may close a sleep session the band still holds
open, as the vendor's app does; a background read never does. Your profile and goals are written only after you save them in MOOP. Everything else is written only when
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
