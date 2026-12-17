// The optional AI assistant with the owner's own key, as a conversation: reports and suggested questions on chips, follow-ups that
// keep the thread, the provider and model behind the gear. Nothing is sent until the owner sets a key and sends something; "What
// is sent" shows the exact data first. The conversation stays on this device.
import { getStringAsync } from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { withTiming } from 'react-native-reanimated';
import { barHidden } from '@/src/ui/barState';
import { Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, type ScrollViewInstance, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { askAi, type AiSettings, checkKey, DEFAULT_BASE_URL, DEFAULT_MODEL, EmptyAnswer, isOpenRouter } from '@/src/ai/client';
import { apiMessages, type ChatMessage, REPORT_PROMPT, suggestions } from '@/src/ai/chat';
import { actionsPrompt, type AiAction, parseActions } from '@/src/ai/actions';
import { aboutLines, ALL_SHARE, type AiShare, dataSummary, DEFAULT_SHARE, systemPrompt } from '@/src/ai/context';
import { type AiAbout, clearChat, emptyAbout, forgetAiKey, loadAbout, loadAi, loadChat, loadShare, saveAbout, saveAi, saveChat, saveShare } from '@/src/state/ai';
import { applyAiAction, logNote } from '@/src/state/store';
import { SPORT_NAMES } from '@/src/data/sportNames';
import { useData } from '@/src/state/useData';
import { LANG, LOCALE, t } from '@/src/ui/i18n';
import { Icon } from '@/src/ui/icons';
import { Btn, Card, Item, num, Screen, Seg, sport, Step, Toggle } from '@/src/ui/kit';
import { Markdown } from '@/src/ui/markdown';
import { useToday } from '@/src/ui/clock';
import { C, S } from '@/src/ui/theme';

function Field({ label, value, onChange, secret, hint }: { label: string; value: string; onChange: (v: string) => void; secret?: boolean; hint?: string }) {
  return (
    <View style={{ marginVertical: 6 }}>
      <Text style={[S.dim, { marginBottom: 4 }]}>{label}</Text>
      <TextInput accessibilityLabel={label} style={S.input} value={value} onChangeText={onChange} secureTextEntry={secret} autoCapitalize="none" autoCorrect={false} placeholder={hint} placeholderTextColor={C.faint} />
    </View>
  );
}

/** The providers' messages are short English codes; say what they mean and what to do. */
function friendly(e: unknown) {
  if (e instanceof EmptyAnswer) {
    return e.reason === 'length'
      ? t('The model used up its answer length before it wrote anything (it thinks a lot). Try again, or pick another model.')
      : t('The model sent an empty answer. Try again, or pick another model.');
  }
  const message = e instanceof Error ? e.message : String(e);
  if (/user not found|authenticat|unauthori|invalid.*key|no auth|\b401\b/i.test(message)) return t('The provider did not accept this key. Check that it was copied whole, or create a new key (step 2).');
  if (/network|fetch failed|failed to fetch|failed to connect|connectexception|unknownhost|unable to resolve|timeout|timed out|load failed|socket/i.test(message)) return t('No connection to the AI provider. Check the internet connection and try again.');
  if (/credit|insufficient|\b402\b|quota|rate limit|\b429\b/i.test(message)) return t('The provider refused because of credit or too many requests. Try again later or pick the free model.');
  return t('The provider answered: {message}', { message });
}

const MODELS = [
  { id: 'openrouter/auto', title: 'Automatic', sub: 'OpenRouter picks the best model for the question; paid from your OpenRouter credit.' },
  { id: 'openrouter/free', title: 'Free', sub: 'OpenRouter picks one of its free models. Costs nothing; free models may keep what you send.' },
];

/** The guided setup: account, key, a check of the key that sends no data, the model; another provider under "Advanced". */
function Setup({ cfg, setCfg, done, saveLabel, compact }: { cfg: AiSettings; setCfg: (c: AiSettings) => void; done: () => void; saveLabel?: string; compact?: boolean }) {
  const [advanced, setAdvanced] = useState(!isOpenRouter(cfg.baseUrl));
  const [check, setCheck] = useState<'idle' | 'busy' | 'ok' | { error: string }>('idle');
  const [customModel, setCustomModel] = useState(!MODELS.some((m) => m.id === cfg.model));
  const edit = (patch: Partial<AiSettings>) => { setCfg({ ...cfg, ...patch }); setCheck('idle'); };
  const verify = async () => { setCheck('busy'); const error = await checkKey(cfg); setCheck(error ? { error } : 'ok'); };
  return (
    <Card>
      {/* with a key already set (the settings sheet) the account steps are left out */}
      {compact ? <Text style={S.h2}>{t('API key')}</Text> : (
        <>
          <Text style={S.h2}>{t('Set up the AI assistant')}</Text>
          <Step n={1} title={t('Create an OpenRouter account')} text={t('OpenRouter gives one key for many AI models, free ones included. Sign up with e-mail or Google.')}>
            <Btn small label={t('Open OpenRouter')} onPress={() => void Linking.openURL('https://openrouter.ai/')} />
          </Step>
          <Step n={2} title={t('Create a key')} text={t('In OpenRouter: Keys → Create key, name it MOOP. A credit limit of 0 keeps the key to free models.')}>
            <Btn small label={t('Open the keys page')} onPress={() => void Linking.openURL('https://openrouter.ai/keys')} />
          </Step>
          <Step n={3} title={t('Paste the key here')} text={t('It starts with sk-or-. It stays in this device\'s keystore.')} />
        </>
      )}
      <TextInput accessibilityLabel={t('API key')} style={[S.input, { marginTop: 8 }]} value={cfg.apiKey} onChangeText={(apiKey) => edit({ apiKey })} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="sk-or-…" placeholderTextColor={C.faint} />
      <View style={[S.row, { marginTop: 8 }]}>
        <Btn small style={{ flex: 1 }} label={t('Paste from clipboard')} onPress={() => void getStringAsync().then((v) => edit({ apiKey: v.trim() })).catch(() => {})} />
        <Btn small style={{ flex: 1 }} disabled={!cfg.apiKey.trim() || check === 'busy'} label={check === 'busy' ? t('Checking…') : t('Test the key')} onPress={() => void verify()} />
      </View>
      {check === 'ok' ? <Text style={[S.dim, { marginTop: 6, color: C.ok }]}>{t('The key works. Nothing of your data was sent for the test.')}</Text>
        : typeof check === 'object' ? <Text style={[S.dim, { marginTop: 6, color: C.danger }]}>{friendly(check.error)}</Text> : null}
      {compact ? <Text style={[S.h2, { marginTop: 14 }]}>{t('Model')}</Text> : <Step n={4} title={t('Pick a model')} text={t('You can change it later.')} />}
      <View style={[S.list, { marginTop: 8 }]}>
        {MODELS.map((m, i) => (
          <Item key={m.id} first={i === 0} title={t(m.title)} sub={`${m.id} · ${t(m.sub)}`} onPress={() => { setCustomModel(false); edit({ model: m.id }); }}
            right={<Text style={{ color: C.text, fontSize: 18, minWidth: 18 }}>{!customModel && cfg.model === m.id ? '✓' : ''}</Text>} />
        ))}
        <Item title={t('Another model')} sub={t('Any model name of your provider, e.g. anthropic/… or google/…')} onPress={() => setCustomModel(true)}
          right={<Text style={{ color: C.text, fontSize: 18, minWidth: 18 }}>{customModel ? '✓' : ''}</Text>} />
      </View>
      {customModel ? <Field label={t('Model')} value={cfg.model} onChange={(model) => edit({ model })} hint={DEFAULT_MODEL} /> : null}
      <Text style={[S.dim, { marginTop: 6 }]}>{t('Free models are run by providers that may store or use what you send. For health data a paid model that keeps nothing is the safer choice.')}</Text>
      <Btn small style={{ marginTop: 10, alignSelf: 'flex-start' }} label={advanced ? t('Hide advanced') : t('Advanced: another provider')} onPress={() => setAdvanced(!advanced)} />
      {advanced ? <Field label={t('API address')} value={cfg.baseUrl} onChange={(baseUrl) => edit({ baseUrl })} hint={DEFAULT_BASE_URL} /> : null}
      <Btn primary style={{ marginTop: 12 }} disabled={!cfg.apiKey.trim() || !cfg.baseUrl.trim() || !cfg.model.trim()} label={saveLabel ?? t('Save and start')} onPress={() => void saveAi(cfg).then(done)} />
    </Card>
  );
}

/** Three dots that take turns, while the model writes. */
function Typing() {
  const [n, setN] = useState(0);
  useEffect(() => { const timer = setInterval(() => setN((x) => x + 1), 350); return () => clearInterval(timer); }, []);
  return (
    <View style={[bubble.ai, { flexDirection: 'row', gap: 5, paddingVertical: 14 }]} accessibilityLabel={t('Waiting for the answer…')}>
      {[0, 1, 2].map((i) => <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.dim, opacity: n % 3 === i ? 1 : 0.35 }} />)}
    </View>
  );
}

const bubble = {
  get me() { return { alignSelf: 'flex-end' as const, maxWidth: '82%' as const, backgroundColor: C.primary, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 15 }; },
  get ai() { return { alignSelf: 'flex-start' as const, maxWidth: '92%' as const, backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 16 }; },
};

function Chip({ label, onPress, strong, disabled }: { label: string; onPress: () => void; strong?: boolean; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ pressed }) => [{ borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, borderColor: strong ? C.primary : C.line, backgroundColor: strong ? C.primary : C.card2 }, (pressed || disabled) && { opacity: 0.6 }]}>
      <Text style={{ color: strong ? C.onPrimary : C.text, fontSize: 13.5, fontWeight: strong ? '600' : '400' }}>{label}</Text>
    </Pressable>
  );
}

const STYLES: { value: AiAbout['style']; label: string }[] = [{ value: 'short', label: 'Briefly' }, { value: 'detailed', label: 'In detail' }, { value: 'coach', label: 'Like a coach' }];

/** "About me": a goal, health and limits, the routine, how to advise. Sent with every question; kept on this device. */
function AboutMe({ about, setAbout }: { about: AiAbout; setAbout: (a: AiAbout) => void }) {
  const [draft, setDraft] = useState(about);
  const [saved, setSaved] = useState(false);
  const edit = (patch: Partial<AiAbout>) => { setDraft({ ...draft, ...patch }); setSaved(false); };
  const field = (key: 'goal' | 'health' | 'routine', label: string, hint: string) => (
    <View style={{ marginVertical: 5 }}>
      <Text style={[S.dim, { marginBottom: 4 }]}>{label}</Text>
      <TextInput accessibilityLabel={label} style={[S.input, { minHeight: 46, paddingVertical: 10 }]} multiline value={draft[key]} onChangeText={(v) => edit({ [key]: v })} placeholder={hint} placeholderTextColor={C.faint} />
    </View>
  );
  return (
    <Card>
      <Text style={S.h2}>{t('About me')}</Text>
      <Text style={[S.dim, { marginBottom: 6 }]}>{t('The assistant takes this into account, so the advice fits you. Write only what you want to.')}</Text>
      {field('goal', t('My goal'), t('e.g. a half marathon in April, more energy, losing weight'))}
      {field('health', t('Health and limits'), t('e.g. a sore knee, shift work, pregnancy'))}
      {field('routine', t('My routine'), t('e.g. I work from home, the kids wake at 6:00'))}
      <Text style={[S.dim, { marginTop: 6, marginBottom: 4 }]}>{t('How to advise me')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {STYLES.map((x) => <Chip key={x.value} strong={draft.style === x.value} label={t(x.label)} onPress={() => edit({ style: x.value })} />)}
      </View>
      <Text style={[S.dim, { marginTop: 8, fontSize: 12 }]}>{t('Kept only on this phone. Sent with every question to your AI provider.')}</Text>
      <View style={[S.row, { marginTop: 10 }]}>
        <Btn small primary style={{ flex: 1 }} label={saved ? t('Saved') : t('Save')} onPress={() => { const next = { ...draft, notes: about.notes }; void saveAbout(next); setAbout(next); setSaved(true); }} />
        <Btn small danger style={{ flex: 1 }} label={t('Delete')} onPress={() => { const e = emptyAbout(); setDraft(e); void saveAbout(e); setAbout(e); }} />
      </View>
    </Card>
  );
}

/** What a proposal does, in the owner's words. */
function proposalText(a: AiAction): string {
  const when = (x: { date: string; start: string }) => `${new Date(`${x.date}T12:00:00`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'numeric' })} ${x.start}`;
  const name = (type: number | null, raw: string) => (type !== null ? sport(type) : `${raw} (${t('new sport')})`);
  if (a.kind === 'add') return t('Add {sport}: {when}, {n} min', { sport: name(a.type, a.sport), when: when(a), n: a.minutes });
  if (a.kind === 'sport') return t('Change the workout of {when} to {sport}', { when: when(a), sport: name(a.type, a.sport) });
  if (a.kind === 'delete') return t('Delete the workout of {when}', { when: when(a) });
  if (a.kind === 'goals') return t('Set the daily goals: {goals}', { goals: [a.steps ? `${num(a.steps)} ${t('steps')}` : '', a.kcal ? `${a.kcal} kcal` : '', a.minutes ? `${a.minutes} min` : ''].filter(Boolean).join(', ') });
  return t('Remember: {text}', { text: a.text });
}

/** A change the assistant proposes: nothing happens until the owner taps "Do it". */
function Proposal({ action, answer, onAnswer, onForget }: { action: AiAction; answer: string | null; onAnswer: (yes: boolean) => void; onForget: () => void }) {
  if (action.kind === 'remember') {
    return (
      <View style={[S.banner, { borderColor: C.line, backgroundColor: C.card2, marginTop: 8 }]}>
        <Text style={S.text}>{answer === 'forgotten' ? t('Forgotten: {text}', { text: action.text }) : t('Remembered: {text}', { text: action.text })}</Text>
        {answer !== 'forgotten' ? <Btn small style={{ marginTop: 8, alignSelf: 'flex-start' }} label={t('Forget')} onPress={onForget} /> : null}
      </View>
    );
  }
  return (
    <View style={[S.banner, { borderColor: C.line, backgroundColor: C.card2, marginTop: 8 }]}>
      <Text style={S.text}>{proposalText(action)}</Text>
      {answer === null ? (
        <View style={[S.row, { marginTop: 8 }]}>
          <Btn small primary style={{ flex: 1 }} label={t('Do it')} onPress={() => onAnswer(true)} />
          <Btn small style={{ flex: 1 }} label={t('No')} onPress={() => onAnswer(false)} />
        </View>
      ) : <Text style={[S.dim, { marginTop: 4 }]}>{answer === 'done' ? t('Done') : answer === 'no' ? t('Not done') : t(answer)}</Text>}
    </View>
  );
}

/**
 * What the assistant remembers about the owner: notes it saved from the conversation (at once, no confirming) or the owner
 * wrote. Sent with every question; kept on this phone; each can go.
 */
function Memory({ about, setAbout }: { about: AiAbout; setAbout: (a: AiAbout) => void }) {
  const [text, setText] = useState('');
  const notes = about.notes ?? [];
  const save = (next: string[]) => { const a = { ...about, notes: next }; setAbout(a); void saveAbout(a); };
  const add = () => { const n = text.trim(); if (n) { save([...notes, n.slice(0, 300)]); setText(''); } };
  return (
    <Card>
      <Text style={S.h2}>{t('What the assistant remembers')}</Text>
      <Text style={[S.dim, { marginBottom: 6 }]}>{t('When you tell the assistant something about yourself, it keeps it here and takes it into account. You can add your own and delete any.')}</Text>
      {notes.length ? notes.map((n, i) => (
        <View key={i} style={[S.between, { paddingVertical: 4 }]}>
          <Text style={[S.text, { flex: 1, paddingRight: 10 }]}>{n}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Delete the note')} hitSlop={10} onPress={() => save(notes.filter((_, j) => j !== i))}>
            <Text style={{ color: C.faint, fontSize: 18 }}>×</Text>
          </Pressable>
        </View>
      )) : <Text style={[S.dim, { marginBottom: 4 }]}>{t('Nothing yet.')}</Text>}
      <View style={[S.row, { marginTop: 6 }]}>
        <TextInput accessibilityLabel={t('A note for the assistant')} style={[S.input, { flex: 1 }]} value={text} onChangeText={setText} placeholder={t('e.g. CrossFit on Mondays and Wednesdays')}
          placeholderTextColor={C.faint} maxLength={300} returnKeyType="done" onSubmitEditing={add} />
        <Btn small primary disabled={!text.trim()} label={t('Add')} onPress={add} />
      </View>
      <Text style={[S.dim, { marginTop: 6, fontSize: 12 }]}>{t('Kept only on this phone. Sent with every question to your AI provider.')}</Text>
    </Card>
  );
}

/** Room for the floating menu under the question field (ui/tabbar.tsx). */
const TAB_SPACE = 96;

/** Characters above which a summary is large: about 25 000 tokens, sent again with every question. */
const LARGE = 100_000;

/** What the assistant gets: the parts, how many days, the band's own readings, or everything; with the size it makes. */
function ShareCard({ share, setShare, size }: { share: AiShare; setShare: (s: AiShare) => void; size: number }) {
  const set = (patch: Partial<AiShare>) => setShare({ ...share, ...patch });
  const all = JSON.stringify(share) === JSON.stringify(ALL_SHARE);
  return (
    <Card>
      <Text style={S.h2}>{t('What the assistant gets')}</Text>
      <Text style={[S.dim, { marginBottom: 8 }]}>{t('Pick what is sent with each question. Never the band\'s name or address.')}</Text>
      <View style={[S.between, { paddingVertical: 4 }]}><Text style={[S.text, { flex: 1, paddingRight: 10 }]}>{t('Profile (sex, age, height, weight)')}</Text><Toggle label={t('Profile (sex, age, height, weight)')} value={share.profile} onChange={(profile) => set({ profile })} /></View>
      <View style={[S.between, { paddingVertical: 4 }]}><Text style={[S.text, { flex: 1, paddingRight: 10 }]}>{t('Daily goals')}</Text><Toggle label={t('Daily goals')} value={share.goals} onChange={(goals) => set({ goals })} /></View>
      <View style={[S.between, { paddingVertical: 4 }]}><Text style={[S.text, { flex: 1, paddingRight: 10 }]}>{t('MOOP\'s estimates (sleep need, habit journal, remarks)')}</Text><Toggle label={t('MOOP\'s estimates (sleep need, habit journal, remarks)')} value={share.estimates} onChange={(estimates) => set({ estimates })} /></View>
      <View style={[S.between, { paddingVertical: 4 }]}><Text style={[S.text, { flex: 1, paddingRight: 10 }]}>{t('Workouts')}</Text><Toggle label={t('Workouts')} value={share.workouts} onChange={(workouts) => set({ workouts })} /></View>
      <Text style={[S.dim, { marginTop: 10, marginBottom: 4 }]}>{t('Daily overview (sleep, resting heart rate, HRV, steps, temperature, strain)')}</Text>
      <Seg label={t('Daily overview')} value={share.days} onChange={(days) => set({ days })}
        options={[14, 30, 90, 0].map((n) => ({ value: n, label: n ? t('{n} days', { n }) : t('All days') }))} />
      <Text style={[S.dim, { marginTop: 10, marginBottom: 4 }]}>{t('The band\'s own readings (heart rate every 5 minutes, steps, sleep)')}</Text>
      <Seg label={t('The band\'s own readings')} value={share.detail} onChange={(detail) => set({ detail })}
        options={[0, 1, 2, 7, 30, -1].map((n) => ({ value: n, label: n === 0 ? t('None') : n === -1 ? t('All days') : n === 1 ? t('Today') : n === 2 ? t('Today and yesterday') : t('{n} days', { n }) }))} />
      <Text style={[S.dim, { marginTop: 10 }]}>{t('About {n} characters with each question.', { n: num(size) })}</Text>
      {size > LARGE ? <Text style={[S.text, { color: C.warn, marginTop: 4 }]}>{t('That is a lot: it goes again with every question and follow-up. Free models may refuse it or read only a part; paid ones charge for all of it.')}</Text> : null}
      <View style={[S.row, { marginTop: 10 }]}>
        <Btn small primary={!all} style={{ flex: 1 }} disabled={all} label={t('Send everything')} onPress={() => setShare(ALL_SHARE)} />
        <Btn small style={{ flex: 1 }} label={t('Back to the default')} onPress={() => setShare(DEFAULT_SHARE)} />
      </View>
    </Card>
  );
}

/** Provider, key, model; what is sent; deleting the conversation or the key. A sheet over the conversation. */
function Settings({ cfg, setCfg, summary, about, setAbout, share, setShare, open, close, cleared, removed }: {
  cfg: AiSettings; setCfg: (c: AiSettings) => void; summary: string; about: AiAbout; setAbout: (a: AiAbout) => void; share: AiShare; setShare: (s: AiShare) => void;
  open: boolean; close: () => void; cleared: () => void; removed: () => void;
}) {
  const [showSent, setShowSent] = useState(false);
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={close}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }} onPress={close} accessibilityLabel={t('Close')} />
      <View style={{ maxHeight: '88%', backgroundColor: C.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1, borderColor: C.line }}>
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <View style={{ width: 42, height: 5, borderRadius: 3, backgroundColor: C.line, alignSelf: 'center', marginBottom: 10 }} />
          <View style={S.between}><Text style={S.h2}>{t('AI settings')}</Text><Btn small label={t('Close')} onPress={close} /></View>
          <AboutMe about={about} setAbout={setAbout} />
          <Memory about={about} setAbout={setAbout} />
          <ShareCard share={share} setShare={setShare} size={summary.length + aboutLines(about).length} />
          <Setup compact cfg={cfg} setCfg={setCfg} done={close} saveLabel={t('Save')} />
          <View style={S.list}>
            <Item first title={showSent ? t('Hide what is sent') : t('What is sent')} sub={t('The exact text the model gets with each question')} onPress={() => setShowSent(!showSent)} />
            {showSent ? <Text selectable style={[S.dim, { fontSize: 11, padding: 14 }]}>{[aboutLines(about), summary].filter(Boolean).join('\n\n')}</Text> : null}
            <Item title={t('Delete the conversation')} sub={t('On this device; the provider keeps what its own rules say')} onPress={() => void clearChat().then(cleared)} />
            <Item title={t('Remove the key')} sub={t('Nothing can be sent until you add a key again')} onPress={() => void forgetAiKey().then(removed)} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

export default function Ai() {
  const data = useData();
  const [cfg, setCfg] = useState<AiSettings | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(false);
  const [about, setAbout] = useState<AiAbout>(emptyAbout());
  const [share, setShareState] = useState<AiShare>(DEFAULT_SHARE);
  // the chat does not scroll the menu away: bring it back when this tab opens
  useFocusEffect(useCallback(() => { barHidden.value = withTiming(0, { duration: 200 }); }, []));
  // while typing the menu steps aside and the question field sits right on the keyboard
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => { setTyping(true); barHidden.value = withTiming(1, { duration: 150 }); });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => { setTyping(false); barHidden.value = withTiming(0, { duration: 200 }); });
    return () => { show.remove(); hide.remove(); };
  }, []);
  const setShare = (s: AiShare) => { setShareState(s); void saveShare(s); };
  const scroll = useRef<ScrollViewInstance>(null);
  // opened from Today, Sleep or Trends: a report to run at once, or a question to start from
  const params = useLocalSearchParams<{ task?: string; q?: string }>();
  const [started, setStarted] = useState(false);
  useEffect(() => { void Promise.all([loadAi(), loadChat(), loadAbout(), loadShare()]).then(([s, chat, a, sh]) => { setCfg(s); setMessages(chat); setAbout(a); setShareState(sh); }); }, []);
  useEffect(() => { if (params.q) setInput(params.q); }, [params.q]);
  const today = useToday();
  // built when it is needed (a question, the open settings), not on every change while the band is read
  const summaryNow = () => dataSummary(data, today, Date.now(), share);
  const ready = !!cfg?.apiKey;

  const ask = async (thread: ChatMessage[]) => {
    if (!cfg) return;
    setMessages(thread);
    setBusy(true);
    const t0 = Date.now();
    let reply: ChatMessage;
    try {
      const names = [...Object.entries(SPORT_NAMES).filter(([k]) => Number(k) < 250 || Number(k) >= 1000).map(([, n]) => n), ...(data.customSports ?? []).map((c) => c.name)];
      const raw = await askAi(cfg, apiMessages(systemPrompt(LANG, about, actionsPrompt(names, new Date())), summaryNow(), thread));
      logNote(`AI ${cfg.model}: answer of ${raw.length} characters in ${Date.now() - t0} ms`);
      const { text, actions, next } = parseActions(raw, data.customSports);
      // notes are kept at once (the owner can forget them); changes to records wait for "Do it"
      const notes = actions.flatMap((a) => (a.kind === 'remember' ? [a.text] : []));
      if (notes.length) { const next = { ...about, notes: [...(about.notes ?? []), ...notes] }; setAbout(next); void saveAbout(next); }
      reply = { role: 'assistant', text, at: Date.now(), ...(actions.length ? { actions, answers: actions.map((a) => (a.kind === 'remember' ? 'done' : null)) } : {}), ...(next.length ? { next } : {}) };
    } catch (e) {
      logNote(`AI ${cfg.model}: ${e instanceof Error ? e.message : String(e)} after ${Date.now() - t0} ms`);
      reply = { role: 'assistant', text: '', error: friendly(e), at: Date.now() };
    }
    const next = [...thread, reply];
    setMessages(next);
    void saveChat(next);
    setBusy(false);
  };
  /** The owner's answer to a proposal of message `i`: carried out (or why not), or declined. */
  const answer = (i: number, k: number, yes: boolean) => {
    const m = messages[i];
    const a = m.actions?.[k];
    if (!a) return;
    let result: string = 'no';
    if (yes) {
      if (a.kind === 'remember') {
        const next = { ...about, notes: [...(about.notes ?? []), a.text] };
        setAbout(next);
        void saveAbout(next);
        result = 'done';
      } else result = applyAiAction(a) ?? 'done';
    }
    const updated = messages.map((x, j) => (j === i ? { ...x, answers: (x.answers ?? x.actions!.map(() => null)).map((v, n) => (n === k ? result : v)) } : x));
    setMessages(updated);
    void saveChat(updated);
  };
  /** Takes back a note the assistant kept from message `i`. */
  const forget = (i: number, k: number) => {
    const a = messages[i]?.actions?.[k];
    if (a?.kind !== 'remember') return;
    const notes = [...(about.notes ?? [])];
    const at = notes.lastIndexOf(a.text);
    if (at >= 0) notes.splice(at, 1);
    const next = { ...about, notes };
    setAbout(next);
    void saveAbout(next);
    const updated = messages.map((x, j) => (j === i ? { ...x, answers: (x.answers ?? []).map((v, n) => (n === k ? 'forgotten' : v)) } : x));
    setMessages(updated);
    void saveChat(updated);
  };
  const send = (text: string, prompt?: string) => {
    if (busy || !text.trim()) return;
    setInput('');
    void ask([...messages, { role: 'user', text: text.trim(), prompt, at: Date.now() }]);
  };
  const report = (kind: 'day' | 'week') => send(kind === 'day' ? t('Report of today') : t('Report of the week'), REPORT_PROMPT[kind]);
  // the failed answer goes, the question stays and is sent again
  const retry = () => void ask(messages.filter((m, i) => !(i === messages.length - 1 && m.error)));

  useEffect(() => {
    if (started || !ready || (params.task !== 'day' && params.task !== 'week')) return;
    setStarted(true);
    report(params.task);
  // once, when the settings are loaded; `report` and the params are read at that moment
  }, [ready]);

  if (!cfg) return <Screen tabs title={t('AI assistant')}>{null}</Screen>;
  if (!ready) {
    return (
      <Screen tabs title={t('AI assistant')}>
        <Card><Text style={S.dim}>{t('Optional. An AI service of your choice answers questions about your data. Set it up once below; nothing is sent until you tap a button.')}</Text></Card>
        <Setup cfg={cfg} setCfg={setCfg} done={() => void loadAi().then(setCfg)} />
      </Screen>
    );
  }

  const offers = suggestions(data, today);
  return (
    // a tab: the question field sits above the floating menu
    // Android draws edge to edge, so the window does not shrink for the keyboard: the view makes room itself, on both systems
    <SafeAreaView style={[S.screen, { paddingBottom: typing ? 0 : TAB_SPACE }]} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={[S.row, { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8 }]}>
          <Text style={[S.h1, { flex: 1 }]} accessibilityRole="header">{t('AI assistant')}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('AI settings')} onPress={() => setSettings(true)} style={[S.btn, { minHeight: 40, width: 40, paddingHorizontal: 0 }]}><Icon name="settings" size={20} color={C.text} /></Pressable>
        </View>
        <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 10, maxWidth: 720, width: '100%', alignSelf: 'center' }}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} keyboardShouldPersistTaps="handled">
          {messages.length === 0 ? (
            <>
              <View style={bubble.ai}><Text style={[S.kicker, { color: C.teal, marginBottom: 4 }]}>{t('AI assistant')}</Text><Text style={S.text}>{share.days === 14 ? t('I have your data of the last 14 days. What would you like to look at?') : share.days > 0 ? t('I have your data of the last {n} days. What would you like to look at?', { n: share.days }) : t('I have all your data. What would you like to look at?')}</Text></View>
              {!about.goal && !about.health && !about.routine ? (
                <Pressable onPress={() => setSettings(true)} accessibilityRole="button" style={[S.banner, { borderColor: C.line, backgroundColor: C.card2 }]}>
                  <Text style={S.text}>{t('Tell me about yourself')} ›</Text>
                  <Text style={S.dim}>{t('A goal, limits or your routine make the advice fit you.')}</Text>
                </Pressable>
              ) : null}
              <Text style={[S.kicker, { marginTop: 6 }]}>{t('Reports')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
                <Chip strong label={t('Report of today')} onPress={() => report('day')} />
                <Chip strong label={t('Report of the week')} onPress={() => report('week')} />
              </View>
              <Text style={[S.kicker, { marginTop: 6 }]}>{t('From your data')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
                {offers.map((o) => <Chip key={o.id} label={t(o.label, o.vars)} onPress={() => send(t(o.label, o.vars), o.prompt)} />)}
              </View>
            </>
          ) : messages.map((m, i) => (
            m.role === 'user' ? <View key={i} style={bubble.me}><Text style={{ color: C.onPrimary, fontSize: 16, lineHeight: 23 }} selectable>{m.text}</Text></View>
            : m.error ? (
              <View key={i} style={[S.banner, { borderColor: C.danger, backgroundColor: C.dangerBg, alignSelf: 'stretch' }]}>
                <Text style={S.text}>{m.error}</Text>
                {i === messages.length - 1 ? <View style={[S.row, { marginTop: 8 }]}><Btn small style={{ flex: 1 }} label={t('Try again')} disabled={busy} onPress={retry} /><Btn small style={{ flex: 1 }} label={t('Change the model')} onPress={() => setSettings(true)} /></View> : null}
              </View>
            ) : (
              <View key={i} style={bubble.ai}>
                <View style={[S.row, { marginBottom: 10 }]}>
                  <Icon name="ai" size={20} color={C.pillText} />
                  <Text style={[S.text, { fontWeight: '600', color: C.pillText }]}>{t('AI assistant')}</Text>
                </View>
                {m.text ? <Markdown text={m.text} /> : null}
                {m.actions?.map((a, k) => <Proposal key={k} action={a} answer={m.answers?.[k] ?? null} onAnswer={(yes) => answer(i, k, yes)} onForget={() => forget(i, k)} />)}
                {i === messages.length - 1 ? <Text style={[S.dim, { fontSize: 11, marginTop: 8 }]}>{t('Written by an AI model from your data. It can be wrong and is no medical advice.')}</Text> : null}
              </View>
            )
          ))}
          {busy ? <Typing /> : null}
          {messages.length && !busy ? (
            // the model's own follow-ups to its last answer, one under another so a longer question reads whole; else the usual offers
            messages[messages.length - 1]?.next?.length ? (
              <View style={{ alignItems: 'flex-start', gap: 7, paddingTop: 4 }}>
                {messages[messages.length - 1].next!.map((q) => <Chip key={q} label={q} onPress={() => send(q)} />)}
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingTop: 4 }}>
                <Chip label={t('Report of today')} onPress={() => report('day')} />
                {offers.slice(0, 3).map((o) => <Chip key={o.id} label={t(o.label, o.vars)} onPress={() => send(t(o.label, o.vars), o.prompt)} />)}
              </ScrollView>
            )
          ) : null}
        </ScrollView>
        <Pressable onPress={() => setSettings(true)} accessibilityRole="button"><Text style={[S.dim, { fontSize: 11.5, textAlign: 'center', paddingBottom: 4 }]}>{t('What is sent')} · {t('show')}</Text></Pressable>
        <View style={[S.row, { marginHorizontal: 16, marginTop: 6, padding: 8, borderRadius: 22, backgroundColor: C.card, alignItems: 'flex-end' }]}>
          <TextInput accessibilityLabel={t('Your question')} style={[S.input, { flex: 1, borderWidth: 0, backgroundColor: 'transparent', paddingVertical: 10, maxHeight: 120 }]} multiline value={input} onChangeText={setInput}
            placeholder={messages.length ? t('Ask a follow-up…') : t('Or write your own question…')} placeholderTextColor={C.faint} />
          <Pressable accessibilityRole="button" accessibilityLabel={t('Ask')} disabled={busy || !input.trim()} onPress={() => send(input)}
            style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', opacity: busy || !input.trim() ? 0.45 : 1 }}>
            <Icon name="send" size={20} color={C.onPrimary} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <Settings cfg={cfg} setCfg={setCfg} summary={settings ? summaryNow() : ''} about={about} setAbout={setAbout} share={share} setShare={setShare} open={settings} close={() => setSettings(false)}
        cleared={() => { setMessages([]); setSettings(false); }} removed={() => { setCfg({ ...cfg, apiKey: '' }); setSettings(false); }} />
    </SafeAreaView>
  );
}
