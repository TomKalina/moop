// Phone notifications to the band: which app's notification becomes which kind of message. The band has no screen; it only
// buzzes in the pattern of the kind (call, SMS, WhatsApp …). Nothing of the notification's text is read or sent: only the app's
// package name, the notification's flags and category. Pure, so the tests run it under node.

/** The band's message kinds (as the vendor's app numbers them). */
export const KIND = { call: 0, sms: 1, wechat: 2, qq: 3, whatsapp: 4, instagram: 6, skype: 7, kakao: 8, line: 9, email: 11, messenger: 12, telegram: 14, viber: 15, gmail: 17, outlook: 20, discord: 56, teams: 53, snapchat: 31, linkedin: 34, other: 128, facebook: 130, twitter: 131 } as const;

/** Apps by package name, as the vendor's app maps them, plus the usual dialers and SMS apps. */
export const PACKAGES: Record<string, number> = {
  'com.whatsapp': KIND.whatsapp, 'com.whatsapp.w4b': KIND.whatsapp,
  'org.telegram.messenger': KIND.telegram, 'org.telegram.messenger.web': KIND.telegram, 'org.thunderdog.challegram': KIND.telegram,
  'com.facebook.orca': KIND.messenger, 'com.facebook.mlite': KIND.messenger,
  'com.facebook.katana': KIND.facebook, 'com.facebook.lite': KIND.facebook,
  'com.instagram.android': KIND.instagram, 'com.twitter.android': KIND.twitter,
  'com.viber.voip': KIND.viber, 'jp.naver.line.android': KIND.line, 'com.kakao.talk': KIND.kakao,
  'com.tencent.mm': KIND.wechat, 'com.tencent.mobileqq': KIND.qq,
  'com.skype.raider': KIND.skype, 'com.skype.m2': KIND.skype,
  'com.discord': KIND.discord, 'com.microsoft.teams': KIND.teams, 'com.snapchat.android': KIND.snapchat, 'com.linkedin.android': KIND.linkedin,
  'com.google.android.gm': KIND.gmail, 'com.microsoft.office.outlook': KIND.outlook,
  'ch.protonmail.android': KIND.email, 'com.fsck.k9': KIND.email, 'net.thunderbird.android': KIND.email, 'com.samsung.android.email.provider': KIND.email,
  'com.google.android.apps.messaging': KIND.sms, 'com.samsung.android.messaging': KIND.sms, 'com.android.mms': KIND.sms, 'org.thoughtcrime.securesms': KIND.sms,
  'com.google.android.dialer': KIND.call, 'com.android.dialer': KIND.call, 'com.samsung.android.dialer': KIND.call, 'com.samsung.android.incallui': KIND.call, 'com.android.incallui': KIND.call,
};

/** The groups the owner switches on and off, each with the kinds it covers. */
export const GROUPS = [
  { id: 'calls', label: 'Calls', kinds: [KIND.call] },
  { id: 'sms', label: 'SMS', kinds: [KIND.sms] },
  { id: 'chat', label: 'Chat apps (WhatsApp, Telegram, Messenger …)', kinds: [KIND.whatsapp, KIND.telegram, KIND.messenger, KIND.viber, KIND.line, KIND.kakao, KIND.wechat, KIND.qq, KIND.skype, KIND.discord, KIND.teams, KIND.snapchat] },
  { id: 'email', label: 'E-mail', kinds: [KIND.email, KIND.gmail, KIND.outlook] },
  { id: 'social', label: 'Social networks', kinds: [KIND.facebook, KIND.instagram, KIND.twitter, KIND.linkedin] },
  { id: 'other', label: 'Other apps', kinds: [KIND.other] },
] as const;
export type GroupId = (typeof GROUPS)[number]['id'];

/** What the phone tells about one notification: the app, Android's flags and category. Never its text. */
export type Posted = { pkg: string; ongoing: boolean; groupSummary: boolean; category: string | null; at: number };

/** Categories that are no message to a person: media playing, downloads, navigation, the system's own. */
const QUIET = new Set(['transport', 'progress', 'service', 'sys', 'status', 'navigation', 'recommendation', 'promo', 'alarm', 'stopwatch', 'workout', 'location_sharing']);
/** One buzz per app in this time: a busy group chat would otherwise keep the band buzzing. */
export const RATE_MS = 3000;

/**
 * The kind to send for a notification, or null to stay quiet: not MOOP's own, not ongoing (music, a call in progress is
 * counted once when it rings), not a group summary (it repeats the messages), not a quiet category, an enabled group, a kind the
 * band lists (an unlisted one falls back to "other" when that is listed), and not within RATE_MS of the last buzz for the app.
 */
export function forwardKind(p: Posted, own: string, enabled: ReadonlySet<GroupId>, supported: readonly number[], last: Map<string, number>): number | null {
  if (p.pkg === own || p.groupSummary) return null;
  const known = PACKAGES[p.pkg];
  const isCall = p.category === 'call' || known === KIND.call;
  if (p.ongoing && !isCall) return null;
  if (p.category && QUIET.has(p.category)) return null;
  const kind = isCall ? KIND.call : known ?? (p.category === 'email' ? KIND.email : KIND.other);
  const group = GROUPS.find((g) => (g.kinds as readonly number[]).includes(kind));
  if (!group || !enabled.has(group.id)) return null;
  const sendable = supported.length === 0 || supported.includes(kind) ? kind : supported.includes(KIND.other) ? KIND.other : null;
  if (sendable === null) return null;
  const before = last.get(p.pkg);
  if (before !== undefined && p.at - before < RATE_MS) return null;
  last.set(p.pkg, p.at);
  return sendable;
}
