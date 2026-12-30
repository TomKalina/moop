// Builds the landing page (moop.kaln.cz) from one template and two sets of texts: dist/index.html (English) and dist/cs/index.html.
// Run: node landing/build.mjs
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as HI from './hi.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const APP = 'https://app-moop.kaln.cz';
const REPO = 'https://github.com/TomKalina/moop';
const PLAY = 'https://play.google.com/store/apps/details?id=cz.kaln.moop';
const SPONSOR = 'https://github.com/sponsors/TomKalina';

const T = {
  en: {
    lang: 'en', other: ['Česky', '/cs/'], title: 'MOOP · your band, your data, your device',
    desc: 'An offline, open-source alternative to the Da Halo app for screenless MoYoung fitness bands: WOWME Vital, Zebronics Zeb-Fit, URBAN ARC, Pebble Qore and more. No account, no cloud, no subscription.',
    kicker: 'Open source · offline · free', h1: 'Your band. Your data. Your device.',
    lead: 'MOOP is a companion app for screenless MoYoung fitness bands: the WOWME Vital and its sister models sold under a hundred other names. It talks to the band over Bluetooth and keeps everything on your own device.',
    open: 'Open the app', play: 'Get it on Google Play', demo: 'Try the demo', source: 'Source code',
    shots: ['Today: recovery, sleep and activity', 'Trends over 30 days', 'Sleep stages and score'],
    why: 'Why MOOP',
    whys: [
      ['No account, no cloud', 'Your heart rate, sleep and temperature stay on your phone or in your browser. They leave it only if you ask for it: to the optional AI assistant with your own key, or to a server of your own. Otherwise MOOP goes online only for the band\'s firmware.'],
      ['It shows what the vendor hides', 'The WOWME Vital measures skin temperature every night. The vendor\'s app does not show it. MOOP does, with the difference from your usual value.'],
      ['Math you can read', 'Recovery, sleep score and heart rate zones are computed on your device from documented formulas. Every number says where it comes from.'],
    ],
    feat: 'What you get',
    feats: [
      ['Today', 'Rings of recovery, sleep and activity, with cards for every value. Browse back day by day.'],
      ['Sleep', 'Stages, score, efficiency, naps, heart rate and HRV in sleep, chronotype.'],
      ['Heart rate, HRV, SpO2', 'The day\'s chart, a week, zones, and a measurement whenever you want one.'],
      ['Skin temperature', 'Every night, against your own baseline.'],
      ['Workouts', 'Start one on the band, follow it live, review heart rate and zones.'],
      ['Alarms and settings', 'Eight vibration alarms, heart rate alert, move reminder, find the band.'],
      ['Trends and remarks', 'Sleep, resting heart rate, HRV, steps and temperature over 7, 30 and 90 days, and a note when something moves away from your usual.'],
      ['Morning summary and widget', 'Recovery and sleep in a notification each morning, a bedtime reminder and a home screen widget, all made on the phone.'],
      ['Health Connect', 'Send steps, heart rate, HRV, blood oxygen, sleep and workouts to Health Connect on Android, and from there to the apps you choose.'],
      ['AI assistant, optional', 'With your own key (OpenRouter, free models included): a report of the day or the week, or a question about your data.'],
      ['Backup and export', 'A backup file to restore on a new phone, CSV for Excel, JSON. Delete everything with one tap.'],
      ['Four looks, six languages', 'Light, dark, Neon or as the phone is set; English, Czech, German, Polish, Spanish and Hindi.'],
    ],
    priv: 'MOOP and the vendor\'s app',
    privHead: ['', 'MOOP', 'Vendor\'s app'],
    privRows: [
      ['Account', 'none', 'optional, with cloud services'],
      ['Health data sent to a server', 'only if you turn it on: to your own AI provider when you tap, or to a server of your own', 'a summary of sleep, heart rate and HRV with age, sex, height and weight goes to an AI service'],
      ['Permissions on Android', 'nearby devices; optional: notifications, Health Connect (write only)', 'SMS, contacts, call log, background location, all notifications'],
      ['Skin temperature on the Vital', 'shown', 'hidden'],
      ['The day summed up', 'in your language, put together on the phone, without AI', 'by an AI service; buyers on Alza say it comes in Chinese or broken'],
      ['Source code', 'open (MIT)', 'closed'],
    ],
    privNote: 'Observed in Da Halo 2.0.2 for Android. Details are in the project\'s privacy notes.',
    faq: 'Questions people ask', faqs: [
      ['Da Halo or Da Fit?', 'The WOWME Vital belongs to Da Halo. Da Fit is a different app from the same maker. MOOP works instead of Da Halo: only one app can hold the band at a time, so force-stop the other one first.'],
      ['Heart rate stopped being measured. What now?', 'The band can lose its automatic measuring, for example after a firmware update. MOOP notices, tells you and turns it on again with one tap; an interval you chose in MOOP is set again by itself.'],
      ['Can I change how often it measures?', 'Yes: from every 5 minutes to every hour, or off, for each value your band lets an app set. A shorter interval drains the battery faster.'],
      ['Do I need AI for a summary?', 'No. A few sentences about your sleep, heart, strain and steps are put together on the phone. The AI assistant is an extra with your own key.'],
    ],
    faqNote: 'The summary in words and the heart rate notice are in the web app now; Google Play gets them with the next version.',
    bands: 'Which bands', bandsText: 'MOOP is developed and tested with the <b>WOWME Vital</b> sold by Alza. The same hardware is sold under more than a hundred names (Zebronics Zeb-Fit S3 and S4, URBAN ARC, Pebble Qore, Ice-Watch ICE smart band and others). They speak the same protocol, so MOOP should work with them, but none has been tested yet. If you own one, run the survey and tell us.',
    bandsLink: 'List of 143 devices',
    start: 'How to start', steps: [
      ['Stop the vendor\'s app', 'It holds the band, and nothing else can reach it. On Android: Settings → Apps → Da Halo → Force stop.'],
      ['Open MOOP in Chrome or Edge', 'On a computer, or on Android, where you can also install the app from Google Play. Safari and Firefox have no Web Bluetooth.'],
      ['Tap Connect', 'Pick your band. The first reading takes about a minute.'],
    ],
    support: 'Help MOOP come to iPhone', supportText: 'MOOP is free: no ads, no subscription, no account. The iPhone version is written, but publishing it costs 99 USD a year for Apple\'s developer program. If MOOP is useful to you, a small gift pays for it; anything beyond the goal pays the next year.', supportBtn: 'Support on GitHub Sponsors', sponsorNav: 'Support',
    status: 'Where MOOP stands', statusText: 'The Android app on Google Play and the web app work with a real WOWME Vital, read it in the background and pass the data on to Health Connect. The iOS app (with Apple Health) is written but not published yet. MOOP does not forward calls and messages to the band yet.',
    foot: 'MOOP is an independent, unofficial project. It is not affiliated with MoYoung, Alza or any seller of these bands. It is not a medical device: all values are approximate and are no medical advice.',
    footLinks: [['Privacy policy', '/privacy/'], ['GitHub', REPO], ['Protocol', `${REPO}/blob/main/docs/PROTOCOL.md`], ['Privacy notes', `${REPO}/blob/main/docs/PRIVACY_SECURITY.md`], ['Disclaimer', `${REPO}/blob/main/DISCLAIMER.md`]],
  },
  cs: {
    lang: 'cs', other: ['English', '/'], title: 'MOOP · váš náramek, vaše data, vaše zařízení',
    desc: 'Otevřená náhrada aplikace Da Halo bez cloudu pro náramky MoYoung bez displeje: WOWME Vital z Alzy, Zebronics Zeb-Fit, URBAN ARC, Pebble Qore a další. Bez účtu, bez cloudu, bez předplatného.',
    kicker: 'Otevřený kód · bez internetu · zdarma', h1: 'Váš náramek. Vaše data. Vaše zařízení.',
    lead: 'MOOP je aplikace pro náramky MoYoung bez displeje: WOWME Vital z Alzy a jeho sesterské modely prodávané pod stovkou dalších názvů. S náramkem mluví přes Bluetooth a všechno nechává ve vašem zařízení.',
    open: 'Otevřít aplikaci', play: 'Stáhnout z Google Play', demo: 'Zkusit ukázku', source: 'Zdrojový kód',
    shots: ['Dnes: zotavení, spánek a aktivita', 'Trendy za 30 dní', 'Fáze spánku a skóre'],
    why: 'Proč MOOP',
    whys: [
      ['Bez účtu, bez cloudu', 'Tep, spánek i teplota zůstávají ve vašem telefonu nebo prohlížeči. Ven jdou, jen když si o to řeknete: volitelnému AI asistentovi s vaším vlastním klíčem, nebo na váš vlastní server. Jinak MOOP chodí na internet jen kvůli firmwaru náramku.'],
      ['Ukáže, co výrobce skrývá', 'WOWME Vital měří každou noc teplotu kůže. Aplikace výrobce ji neukazuje. MOOP ano, i s odchylkou od vaší obvyklé hodnoty.'],
      ['Výpočty, které si můžete přečíst', 'Zotavení, skóre spánku a zóny tepu se počítají ve vašem zařízení podle popsaných vzorců. U každého čísla je uvedeno, odkud je.'],
    ],
    feat: 'Co dostanete',
    feats: [
      ['Dnes', 'Kruhy zotavení, spánku a aktivity a karta pro každou hodnotu. Zpět se dá jít den po dni.'],
      ['Spánek', 'Fáze, skóre, účinnost, zdřímnutí, tep a HRV ve spánku, chronotyp.'],
      ['Tep, HRV, SpO2', 'Graf dne, týden, zóny a měření, kdykoli ho chcete.'],
      ['Teplota kůže', 'Každou noc, proti vašemu vlastnímu průměru.'],
      ['Cvičení', 'Spusťte ho na náramku, sledujte živě a projděte si tep a zóny.'],
      ['Budíky a nastavení', 'Osm budíků vibrací, upozornění na tep, připomenutí pohybu, hledání náramku.'],
      ['Trendy a postřehy', 'Spánek, klidový tep, HRV, kroky a teplota za 7, 30 a 90 dní a upozornění, když se něco vzdálí od vašeho obvyklého.'],
      ['Ranní souhrn a widget', 'Každé ráno zotavení a spánek v oznámení, připomenutí večerky a widget na plochu, vše vzniká v telefonu.'],
      ['Health Connect', 'Kroky, tep, HRV, okysličení, spánek a cvičení do Health Connect na Androidu a odtud do aplikací, které vyberete.'],
      ['AI asistent, volitelný', 'S vlastním klíčem (OpenRouter, i bezplatné modely): zpráva za den nebo týden, nebo otázka k vašim datům.'],
      ['Záloha a export', 'Soubor zálohy pro obnovu v novém telefonu, CSV pro Excel, JSON. Smazání všeho jedním klepnutím.'],
      ['Čtyři vzhledy, šest jazyků', 'Světlý, tmavý, Neon nebo podle telefonu; čeština, angličtina, němčina, polština, španělština a hindština.'],
    ],
    priv: 'MOOP a aplikace výrobce',
    privHead: ['', 'MOOP', 'Aplikace výrobce'],
    privRows: [
      ['Účet', 'žádný', 'volitelný, s cloudovými službami'],
      ['Zdravotní data na server', 'jen když to zapnete: vašemu poskytovateli AI po klepnutí, nebo na váš vlastní server', 'souhrn spánku, tepu a HRV s věkem, pohlavím, výškou a hmotností jde do AI služby'],
      ['Oprávnění na Androidu', 'zařízení v okolí; volitelně oznámení a Health Connect (jen zápis)', 'SMS, kontakty, výpis hovorů, poloha na pozadí, všechna oznámení'],
      ['Teplota kůže u Vitalu', 'ukazuje', 'skrývá'],
      ['Shrnutí dne', 'česky, sestavené v telefonu, bez AI', 'přes službu AI; kupující na Alze píšou, že chodí čínsky nebo rozbité'],
      ['Zdrojový kód', 'otevřený (MIT)', 'uzavřený'],
    ],
    privNote: 'Zjištěno v aplikaci Da Halo 2.0.2 pro Android. Podrobnosti jsou v poznámkách projektu k soukromí.',
    faq: 'Na co se lidé ptají', faqs: [
      ['Da Halo, nebo Da Fit?', 'K WOWME Vital patří Da Halo. Da Fit je jiná aplikace stejného výrobce. MOOP funguje místo Da Halo: náramek může držet jen jedna aplikace, tu druhou proto nejdřív vynuceně ukončete.'],
      ['Přestal se měřit tep. Co s tím?', 'Náramek může o automatické měření přijít, třeba po aktualizaci firmwaru. MOOP si toho všimne, řekne vám to a jedním klepnutím měření zapne. Interval, který jste si v MOOP zvolili, nastaví znovu sám.'],
      ['Dá se změnit, jak často měří?', 'Ano: od 5 minut po hodinu, nebo vypnout, u každé hodnoty, kterou náramek dovolí nastavit. Kratší interval víc vybíjí baterii.'],
      ['Potřebuju na shrnutí dne AI?', 'Ne. Pár vět o spánku, tepu, zátěži a krocích se sestaví přímo v telefonu. AI asistent je navíc, s vaším vlastním klíčem.'],
    ],
    faqNote: 'Shrnutí slovy a upozornění na chybějící tep už umí webová aplikace, na Google Play přijdou s příští verzí.',
    bands: 'Pro které náramky', bandsText: 'MOOP vzniká a zkouší se s náramkem <b>WOWME Vital</b> z Alzy. Stejný hardware se prodává pod více než stovkou názvů (Zebronics Zeb-Fit S3 a S4, URBAN ARC, Pebble Qore, Ice-Watch ICE smart band a další). Mluví stejným protokolem, takže by s nimi MOOP měl fungovat, žádný z nich ale zatím nikdo nevyzkoušel. Máte-li takový, spusťte průzkum a dejte nám vědět.',
    bandsLink: 'Seznam 143 zařízení',
    start: 'Jak začít', steps: [
      ['Ukončete aplikaci výrobce', 'Drží náramek a nic jiného se k němu nedostane. Na Androidu: Nastavení → Aplikace → Da Halo → Vynutit ukončení.'],
      ['Otevřete MOOP v Chromu nebo Edgi', 'Na počítači, nebo na Androidu, kde si můžete nainstalovat i aplikaci z Google Play. Safari a Firefox Web Bluetooth neumějí.'],
      ['Klepněte na Připojit', 'Vyberte svůj náramek. První načtení trvá asi minutu.'],
    ],
    support: 'Pomozte MOOP na iPhone', supportText: 'MOOP je zdarma: bez reklam, bez předplatného, bez účtu. Verze pro iPhone je napsaná, ale její vydání stojí 99 USD ročně za vývojářský program Applu. Pokud vám MOOP pomáhá, malý dar to zaplatí; co bude nad cíl, pokryje další rok.', supportBtn: 'Podpořit na GitHub Sponsors', sponsorNav: 'Podpořit',
    status: 'Kde MOOP je', statusText: 'Aplikace pro Android na Google Play i webová aplikace fungují se skutečným náramkem WOWME Vital, načítají ho na pozadí a posílají data do Health Connect. Aplikace pro iOS (s Apple Zdraví) je napsaná, ale zatím nevyšla. MOOP zatím nepředává hovory a zprávy do náramku.',
    foot: 'MOOP je nezávislý, neoficiální projekt. Není spojený s firmou MoYoung, s Alzou ani s žádným prodejcem těchto náramků. Není to zdravotnický prostředek: všechny hodnoty jsou orientační a nejsou lékařskou radou.',
    footLinks: [['Zásady ochrany soukromí', '/cs/privacy/'], ['GitHub', REPO], ['Protokol', `${REPO}/blob/main/docs/PROTOCOL.md`], ['Poznámky k soukromí', `${REPO}/blob/main/docs/PRIVACY_SECURITY.md`], ['Upozornění', `${REPO}/blob/main/DISCLAIMER.md`]],
  },
};

// Every page exists in each language under its prefix: '' (English), 'cs/', 'hi/'.
const LANGS = [['en', '', 'English'], ['cs', 'cs/', 'Česky'], ['hi', 'hi/', 'हिन्दी']];
const prefix = (lang) => LANGS.find((l) => l[0] === lang)[1];
const langNav = (lang, page) => LANGS.filter((l) => l[0] !== lang).map(([code, pre, name]) => `<a href="/${pre}${page}" hreflang="${code}" lang="${code}">${name}</a>`).join('');
const alternates = (page) => LANGS.map(([code, pre]) => `<link rel="alternate" hreflang="${code}" href="https://moop.kaln.cz/${pre}${page}">`).join('') + `<link rel="alternate" hreflang="x-default" href="https://moop.kaln.cz/${page}">`;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const landingPage = (t) => `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.title)}</title>
<meta name="description" content="${esc(t.desc)}">
<meta property="og:title" content="${esc(t.title)}"><meta property="og:description" content="${esc(t.desc)}"><meta property="og:image" content="https://moop.kaln.cz/today.png"><meta property="og:type" content="website">
<meta name="theme-color" content="#05070D">
<link rel="icon" href="/logo.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon-512.png">
${alternates('')}
<link rel="stylesheet" href="/style.css">
</head>
<body>
<div class="aurora" aria-hidden="true"></div>
<header class="wrap top">
  <a class="brand" href="/${prefix(t.lang)}"><img src="/logo.svg" alt="" width="34" height="34">MOOP</a>
  <nav>${langNav(t.lang, '')}<a href="#support">${esc(t.sponsorNav)}</a><a href="${REPO}">GitHub</a></nav>
</header>
<main>
<section class="wrap hero">
  <div>
    <p class="kicker">${esc(t.kicker)}</p>
    <h1>${esc(t.h1)}</h1>
    <p class="lead">${esc(t.lead)}</p>
    <p class="cta"><a class="btn primary" href="${APP}">${esc(t.open)}</a><a class="btn" href="${PLAY}">${esc(t.play)}</a><a class="btn" href="${APP}/?demo">${esc(t.demo)}</a><a class="btn ghost" href="${REPO}">${esc(t.source)}</a></p>
  </div>
  <div class="phones">
    ${['today', 'trends', 'sleep'].map((n, i) => `<figure class="phone p${i}"><img src="/${n}.png" alt="${esc(t.shots[i])}" width="300" height="600" ${i ? 'loading="lazy"' : ''}><figcaption>${esc(t.shots[i])}</figcaption></figure>`).join('\n    ')}
  </div>
</section>
<section class="wrap"><h2>${esc(t.why)}</h2><div class="grid3">${t.whys.map(([a, b]) => `<article class="card"><h3>${esc(a)}</h3><p>${esc(b)}</p></article>`).join('')}</div></section>
<section class="wrap"><h2>${esc(t.feat)}</h2><div class="grid4">${t.feats.map(([a, b]) => `<article class="card small"><h3>${esc(a)}</h3><p>${esc(b)}</p></article>`).join('')}</div></section>
<section class="wrap"><h2>${esc(t.priv)}</h2>
  <div class="card table"><table><thead><tr>${t.privHead.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
  <tbody>${t.privRows.map(([a, b, c]) => `<tr><th scope="row">${esc(a)}</th><td class="good">${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">${esc(t.privNote)}</p>
</section>
<section class="wrap" id="faq"><h2>${esc(t.faq)}</h2><div class="two">${t.faqs.map(([a, b]) => `<article class="card"><h3>${esc(a)}</h3><p>${esc(b)}</p></article>`).join('')}</div>
  <p class="note">${esc(t.faqNote)}</p>
</section>
<section class="wrap two">
  <article class="card"><h2>${esc(t.bands)}</h2><p>${t.bandsText}</p><p><a href="/${prefix(t.lang)}devices/">${esc(t.bandsLink)} →</a></p></article>
  <article class="card"><h2>${esc(t.start)}</h2><ol>${t.steps.map(([a, b]) => `<li><b>${esc(a)}.</b> ${esc(b)}</li>`).join('')}</ol><p class="cta"><a class="btn primary" href="${APP}">${esc(t.open)}</a></p></article>
</section>
<section class="wrap"><article class="card"><h2>${esc(t.status)}</h2><p>${esc(t.statusText)}</p></article></section>
<section class="wrap" id="support"><article class="card"><h2>${esc(t.support)}</h2><p>${esc(t.supportText)}</p><p class="cta"><a class="btn primary" href="${SPONSOR}">${esc(t.supportBtn)}</a></p></article></section>
</main>
<footer class="wrap"><p>${esc(t.foot)}</p><p>${t.footLinks.map(([a, b]) => `<a href="${b}">${esc(a)}</a>`).join(' · ')}</p></footer>
</body>
</html>
`;


const P = {
  en: {
    lang: 'en', home: '/', other: ['Česky', '/cs/privacy/'], title: 'Privacy policy · MOOP', updated: 'Last updated: 26 December 2026 (band firmware, sending to your own server)',
    h1: 'Privacy policy',
    intro: 'MOOP is an app for reading your own fitness band. This policy covers the MOOP app for Android and iOS, the web app at app-moop.kaln.cz and this website.',
    sections: [
      ['The short version', ['The author of MOOP collects none of your data. There is no account, no analytics and no advertising. Everything the app reads from your band stays on your device unless you send it somewhere yourself.']],
      ['What the app handles', [
        'From your band, over Bluetooth: steps, energy, distance, heart rate, heart rate variability, blood oxygen, skin temperature, stress, sleep stages, workouts, alarms, battery level, firmware version and the band\'s settings.',
        'From you: sex, year of birth, height, weight, stride length and daily goals, if you enter them. The band uses them to count distance and energy.',
        'All of it is health-related personal data. It is stored only in the app\'s private storage on your phone, or in your browser\'s storage for the web app.',
      ]],
      ['What leaves your device', [
        'None of your data, unless you turn it on or send it yourself. The app goes online only for these:',
        'Band firmware: when you tap Look for an update, the app asks the band maker\'s server (api.moyoung.com) with the band\'s model and firmware version and no address of the band. When you tap Look for MOOP firmware, it downloads the list of MOOP firmware from moop-fw.kaln.cz, served by Cloudflare, without anything about you or the band. With Update by itself on (off until you turn it on, only for a band with MOOP firmware) the app asks that server every few hours. As with any web request, the server sees your IP address.',
        'Send by itself (Android, off until you paste the address of a server with its key, offered only for a band with MOOP firmware): after a read of the band, at most every three hours, the app sends the last 7 days (heart rate and the band\'s other readings, steps, sleep, workouts, battery), your age and the communication log with the band to that server. No name and no band address. Whoever runs that server handles the data; Stop sending ends it and forgets the address.',
        'AI assistant (optional, off until you enter your own key): when you tap a report or ask a question, the app sends a text summary of your last 14 days (sex, age, height, weight, daily sleep, resting heart rate, HRV, steps, skin temperature, workouts; no name, no band address) to the AI provider whose key you entered (OpenRouter by default). That provider processes it under its own terms; MOOP has no access to it. The app shows the exact text before you send. Remove the key to stop.',
        'When you tap Export, Share or Copy, the app hands a text (your data, a survey of your band\'s functions, or a communication log) to the app or person you choose.',
        'Your profile and goals are written to your own band when you save them.',
        'Health Connect (Android, off until you turn it on in Me): after each read of the band the app writes steps, distance, energy, heart rate, heart rate variability, blood oxygen, skin temperature, sleep and workouts of the last 7 days to Health Connect, a store on your phone. Nothing goes to the internet; you choose in Health Connect which other apps may read the data. Turning it off stops sending; what was sent stays in Health Connect until you delete it there.',
      ]],
      ['Permissions', [
        'Android: "Nearby devices" (Bluetooth scan and connect), used only to find and talk to your band. On Android 11 and older the system ties Bluetooth scanning to the location permission; MOOP does not read your location.',
        'Android, only if you turn Health Connect on: permission to write the data types listed above to Health Connect. MOOP asks for no permission to read from Health Connect.',
        'iOS: Bluetooth, for the same purpose.',
        'The web app asks the browser for one Bluetooth device, which you pick yourself.',
      ]],
      ['Keeping and deleting', [
        'Data stays until you delete it. Me → Delete the data on this device removes everything the app stored; uninstalling the app or clearing the site\'s data in the browser does the same.',
        'Because the author collects nothing, there is nothing to give you, correct or delete on request. For data you sent to an AI provider or a server you chose, ask whoever runs it.',
      ]],
      ['This website', ['moop.kaln.cz and app-moop.kaln.cz are static files served by Cloudflare. They set no cookies and use no analytics. Cloudflare, as the host, processes your IP address and request to deliver the pages and to protect the service.']],
      ['Children', ['MOOP is not aimed at children under 13.']],
      ['Not a medical device', ['MOOP is not a medical device. Its values are approximate and are no medical advice.']],
      ['Who is behind MOOP and how to reach us', ['MOOP is an open-source project by Tomáš Kalina (Czech Republic). Questions and requests: open an issue at github.com/TomKalina/moop.']],
      ['Changes', ['If this policy changes, the new text and its date appear on this page and in the project\'s repository.']],
    ],
  },
  cs: {
    lang: 'cs', home: '/cs/', other: ['English', '/privacy/'], title: 'Zásady ochrany soukromí · MOOP', updated: 'Poslední změna: 26. prosince 2026 (firmware náramku, posílání na vlastní server)',
    h1: 'Zásady ochrany soukromí',
    intro: 'MOOP je aplikace, kterou čtete svůj vlastní fitness náramek. Tyto zásady platí pro aplikaci MOOP pro Android a iOS, pro webovou aplikaci na app-moop.kaln.cz a pro tento web.',
    sections: [
      ['Ve zkratce', ['Autor aplikace MOOP žádná vaše data nesbírá. Není tu účet, analytika ani reklama. Všechno, co aplikace z náramku přečte, zůstává ve vašem zařízení, pokud to sami někam nepošlete.']],
      ['S čím aplikace pracuje', [
        'Z náramku přes Bluetooth: kroky, energie, vzdálenost, tep, variabilita tepu, kyslík v krvi, teplota kůže, stres, fáze spánku, cvičení, budíky, stav baterie, verze firmwaru a nastavení náramku.',
        'Od vás: pohlaví, rok narození, výška, hmotnost, délka kroku a denní cíle, pokud je zadáte. Náramek z nich počítá vzdálenost a energii.',
        'Jsou to osobní údaje o zdraví. Ukládají se jen do soukromého úložiště aplikace v telefonu, u webové aplikace do úložiště prohlížeče.',
      ]],
      ['Co opouští vaše zařízení', [
        'Žádná vaše data, pokud to sami nezapnete nebo neodešlete. Na internet chodí aplikace jen v těchto případech:',
        'Firmware náramku: když klepnete na hledání aktualizace, aplikace se zeptá serveru výrobce náramku (api.moyoung.com) s modelem a verzí firmwaru, bez adresy náramku. Když klepnete na hledání firmwaru MOOP, stáhne si seznam firmwarů z moop-fw.kaln.cz, který poskytuje Cloudflare, a neposílá přitom nic o vás ani o náramku. Se zapnutou volbou Aktualizovat samo (vypnutá, dokud ji nezapnete, jen pro náramek s firmwarem MOOP) se toho serveru ptá každých pár hodin. Jako u každého webového dotazu server vidí vaši IP adresu.',
        'Posílat samo (Android, vypnuté, dokud nevložíte adresu serveru s klíčem, nabízí se jen pro náramek s firmwarem MOOP): po načtení náramku, nejvýš každé tři hodiny, aplikace na ten server pošle posledních 7 dní (tep a další měření náramku, kroky, spánek, cvičení, baterii), váš věk a záznam komunikace s náramkem. Žádné jméno ani adresa náramku. S daty dál nakládá ten, kdo server provozuje; volba Přestat posílat to ukončí a adresu zapomene.',
        'AI asistent (volitelný, vypnutý, dokud nezadáte vlastní klíč): když klepnete na zprávu nebo položíte otázku, aplikace pošle textové shrnutí vašich posledních 14 dní (pohlaví, věk, výška, hmotnost, denní spánek, klidový tep, HRV, kroky, teplota kůže, cvičení; žádné jméno ani adresa náramku) poskytovateli AI, jehož klíč jste zadali (výchozí je OpenRouter). Ten je zpracuje podle svých podmínek; MOOP k nim přístup nemá. Aplikace vám přesný text ukáže před odesláním. Odebráním klíče posílání skončí.',
        'Když klepnete na Export, Sdílet nebo Kopírovat, aplikace předá text (vaše data, průzkum funkcí náramku nebo záznam komunikace) aplikaci nebo člověku, kterého si vyberete.',
        'Profil a cíle se po uložení zapíšou do vašeho náramku.',
        'Health Connect (Android, vypnuté, dokud ho nezapnete v záložce Já): po každém načtení náramku aplikace zapíše kroky, vzdálenost, energii, tep, variabilitu tepu, kyslík v krvi, teplotu kůže, spánek a cvičení za posledních 7 dní do Health Connect, úložiště ve vašem telefonu. Nic nejde na internet; v Health Connect si vyberete, které další aplikace smějí data číst. Vypnutím se posílání zastaví; co už bylo odesláno, zůstane v Health Connect, dokud to tam nesmažete.',
      ]],
      ['Oprávnění', [
        'Android: „Zařízení v okolí“ (hledání a připojení přes Bluetooth), jen k nalezení náramku a komunikaci s ním. Na Androidu 11 a starším systém váže hledání přes Bluetooth na oprávnění k poloze; MOOP polohu nečte.',
        'Android, jen pokud zapnete Health Connect: oprávnění zapisovat výše uvedené druhy dat do Health Connect. Ke čtení z Health Connect si MOOP o oprávnění neříká.',
        'iOS: Bluetooth, ke stejnému účelu.',
        'Webová aplikace žádá prohlížeč o jedno zařízení Bluetooth, které si sami vyberete.',
      ]],
      ['Uchování a mazání', [
        'Data zůstávají, dokud je nesmažete. Já → Smazat data v tomto zařízení odstraní vše, co aplikace uložila; totéž udělá odinstalování aplikace nebo vymazání dat webu v prohlížeči.',
        'Protože autor nic nesbírá, nemá vám na žádost co vydat, opravit ani smazat. U dat, která jste poslali poskytovateli AI nebo na zvolený server, se obraťte na jejich provozovatele.',
      ]],
      ['Tento web', ['moop.kaln.cz a app-moop.kaln.cz jsou statické soubory, které poskytuje Cloudflare. Neukládají cookies a nepoužívají analytiku. Cloudflare jako poskytovatel zpracovává vaši IP adresu a požadavek, aby stránky doručil a službu chránil.']],
      ['Děti', ['MOOP není určený dětem do 13 let.']],
      ['Není to zdravotnický prostředek', ['MOOP není zdravotnický prostředek. Jeho hodnoty jsou orientační a nejsou lékařskou radou.']],
      ['Kdo za aplikací stojí a jak nás kontaktovat', ['MOOP je projekt s otevřeným kódem, autor Tomáš Kalina (Česká republika). Dotazy a žádosti: založte hlášení na github.com/TomKalina/moop.']],
      ['Změny', ['Když se zásady změní, nový text s datem bude na této stránce a v repozitáři projektu.']],
    ],
  },
};

const privacyPage = (t) => `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.title)}</title>
<meta name="theme-color" content="#05070D">
<link rel="icon" href="/logo.svg" type="image/svg+xml">
${alternates('privacy/')}
<link rel="stylesheet" href="/style.css">
</head>
<body>
<div class="aurora" aria-hidden="true"></div>
<header class="wrap top">
  <a class="brand" href="/${prefix(t.lang)}"><img src="/logo.svg" alt="" width="34" height="34">MOOP</a>
  <nav>${langNav(t.lang, 'privacy/')}<a href="${REPO}">GitHub</a></nav>
</header>
<main class="wrap doc">
<h1>${esc(t.h1)}</h1>
<p class="note">${esc(t.updated)}</p>
<p class="lead">${esc(t.intro)}</p>
${t.sections.map(([h, ps]) => `<h2>${esc(h)}</h2>\n${ps.map((x) => `<p>${esc(x)}</p>`).join('\n')}`).join('\n')}
</main>
<footer class="wrap"><p><a href="/${prefix(t.lang)}">MOOP</a> · <a href="${REPO}">GitHub</a></p></footer>
</body>
</html>
`;


// The device list: the names the vendor's app knows (docs/DEVICES.md), with the retail name where it is known.
const DEVICES = JSON.parse(readFileSync(join(here, 'devices.json'), 'utf8'));
const SOLD_AS = {
  I7W: 'WOWME Vital (Alza)', I6S: 'Zebronics Zeb-Fit S4', I6T: 'Zebronics Zeb-Fit S3', I6E: 'URBAN ARC Pro', I6H: 'URBAN ARC Go', I7R: 'URBAN ARC Go 2',
  I64: 'Ice-Watch ICE smart band', I7Z: 'Pebble Qore', I76: 'Sekyo Flex', I6M: 'AILKIN Corvex', I7U: 'AILKIN Corvex', I1R: 'Acer FreeSense Ring',
};
const D = {
  en: {
    lang: 'en', home: '/', other: ['Česky', '/cs/devices/'], title: 'Supported bands · MOOP: WOWME Vital, Zebronics Zeb-Fit, URBAN ARC, Pebble Qore and more',
    desc: 'Which screenless fitness bands work with MOOP, the open-source alternative to the Da Halo app: WOWME Vital, Zebronics Zeb-Fit S3 and S4, URBAN ARC, Pebble Qore, Ice-Watch ICE smart band and over a hundred sister models.',
    h1: 'Which bands work with MOOP',
    intro: 'MOOP is an open-source alternative to the Da Halo app. It speaks the Bluetooth protocol of screenless fitness bands made by MoYoung, which are sold under more than a hundred names.',
    tested: 'Tested', testedText: 'WOWME Vital (Alza), firmware MOY-I7W3-1.3.1. This is the band MOOP is developed with.',
    should: 'Should work, not tested yet', shouldText: 'The bands below use the same hardware family and the same app (Da Halo), so they speak the same protocol. Nobody has tried them with MOOP yet. If you own one, connect it, run Band → Survey of functions and send us the result: it shows what your model can do.',
    known: 'Known in shops as', bands: 'Screenless bands', rings: 'Smart rings', ringsText: 'The rings of the same maker (app Da Rings) speak a related protocol on different hardware. MOOP does not support them yet.',
    cols: ['Name', 'Sold as', 'Code', 'Status'], yes: 'tested', no: 'not tested', open: 'Open the app', report: 'Report a band',
  },
  cs: {
    lang: 'cs', home: '/cs/', other: ['English', '/devices/'], title: 'Podporované náramky · MOOP: WOWME Vital, Zebronics Zeb-Fit, URBAN ARC, Pebble Qore a další',
    desc: 'Které fitness náramky bez displeje fungují s MOOP, otevřenou náhradou aplikace Da Halo: WOWME Vital z Alzy, Zebronics Zeb-Fit S3 a S4, URBAN ARC, Pebble Qore, Ice-Watch ICE smart band a přes sto sesterských modelů.',
    h1: 'Které náramky fungují s MOOP',
    intro: 'MOOP je otevřená náhrada aplikace Da Halo. Mluví protokolem Bluetooth náramků bez displeje od výrobce MoYoung, které se prodávají pod více než stovkou názvů.',
    tested: 'Vyzkoušeno', testedText: 'WOWME Vital (Alza), firmware MOY-I7W3-1.3.1. S tímto náramkem MOOP vzniká.',
    should: 'Mělo by fungovat, zatím nevyzkoušeno', shouldText: 'Náramky níže mají stejnou rodinu hardwaru a stejnou aplikaci (Da Halo), takže mluví stejným protokolem. S MOOP je ale ještě nikdo nezkusil. Máte-li takový, připojte ho, spusťte Náramek → Průzkum funkcí a pošlete nám výsledek: ukáže, co váš model umí.',
    known: 'V obchodech jako', bands: 'Náramky bez displeje', rings: 'Chytré prsteny', ringsText: 'Prsteny stejného výrobce (aplikace Da Rings) mluví příbuzným protokolem na jiném hardwaru. MOOP je zatím nepodporuje.',
    cols: ['Název', 'Prodává se jako', 'Kód', 'Stav'], yes: 'vyzkoušeno', no: 'nevyzkoušeno', open: 'Otevřít aplikaci', report: 'Nahlásit náramek',
  },
};
const devicesPage = (t) => {
  const row = (d) => `<tr><th scope="row">${esc(d.name)}</th><td>${esc(SOLD_AS[d.code] ?? '')}</td><td>${d.code}</td><td class="${d.code === 'I7W' ? 'good' : ''}">${d.code === 'I7W' ? t.yes : t.no}</td></tr>`;
  const table = (list) => `<div class="card table"><table><thead><tr>${t.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`;
  const bands = DEVICES.filter((d) => !d.ring).sort((a, b) => Number(b.code === 'I7W') - Number(a.code === 'I7W') || Number(!!SOLD_AS[b.code]) - Number(!!SOLD_AS[a.code]) || a.name.localeCompare(b.name));
  const rings = DEVICES.filter((d) => d.ring).sort((a, b) => a.name.localeCompare(b.name));
  return `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.title)}</title>
<meta name="description" content="${esc(t.desc)}">
<meta name="theme-color" content="#05070D">
<link rel="icon" href="/logo.svg" type="image/svg+xml">
${alternates('devices/')}
<link rel="stylesheet" href="/style.css">
</head>
<body>
<div class="aurora" aria-hidden="true"></div>
<header class="wrap top">
  <a class="brand" href="/${prefix(t.lang)}"><img src="/logo.svg" alt="" width="34" height="34">MOOP</a>
  <nav>${langNav(t.lang, 'devices/')}<a href="${REPO}">GitHub</a></nav>
</header>
<main class="wrap doc wide">
<h1>${esc(t.h1)}</h1>
<p class="lead">${esc(t.intro)}</p>
<p class="cta"><a class="btn primary" href="${APP}">${esc(t.open)}</a><a class="btn" href="${REPO}/issues/new">${esc(t.report)}</a></p>
<h2>${esc(t.tested)}</h2><p>${esc(t.testedText)}</p>
<h2>${esc(t.should)}</h2><p>${esc(t.shouldText)}</p>
<h2>${esc(t.bands)} (${bands.length})</h2>
${table(bands)}
<h2>${esc(t.rings)} (${rings.length})</h2><p>${esc(t.ringsText)}</p>
${table(rings)}
</main>
<footer class="wrap"><p><a href="/${prefix(t.lang)}">MOOP</a> · <a href="${REPO}">GitHub</a></p></footer>
</body>
</html>
`;
};

const out = join(here, 'dist');
const sets = { en: [T.en, P.en, D.en], cs: [T.cs, P.cs, D.cs], hi: [HI.T, HI.P, HI.D] };
const pages = [];
for (const [code, pre] of LANGS) {
  const [landing, privacy, devices] = sets[code];
  for (const [page, html] of [['', landingPage(landing)], ['privacy/', privacyPage(privacy)], ['devices/', devicesPage(devices)]]) {
    mkdirSync(join(out, pre, page), { recursive: true });
    writeFileSync(join(out, pre, page, 'index.html'), html);
    pages.push(pre + page);
  }
}
writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>https://moop.kaln.cz/${p}</loc></url>`).join('\n')}\n</urlset>\n`);
writeFileSync(join(out, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: https://moop.kaln.cz/sitemap.xml\n');
for (const f of readdirSync(here)) if (/\.(png|svg|css)$/.test(f) || f === '_headers' || f === 'promo') cpSync(join(here, f), join(out, f), { recursive: true });
console.log('landing built:', readdirSync(out).join(' '));
