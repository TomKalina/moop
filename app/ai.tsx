// The optional AI assistant with the owner's own key: a report of the day or the week, or a question, answered by the provider the
// owner chose. Nothing is sent until they set a key and tap a button; "What is sent" shows the exact text first.
import { getStringAsync } from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Text, TextInput, View } from 'react-native';

import { askAi, type AiSettings, checkKey, DEFAULT_BASE_URL, DEFAULT_MODEL, EmptyAnswer, isOpenRouter } from '@/src/ai/client';
import { type AiTask, dataSummary, systemPrompt, userPrompt } from '@/src/ai/context';
import { dayKey } from '@/src/data/model';
import { forgetAiKey, loadAi, saveAi } from '@/src/state/ai';
import { logNote } from '@/src/state/store';
import { useData } from '@/src/state/useData';
import { LANG, t } from '@/src/ui/i18n';
import { Btn, Card, Item, Screen, Step } from '@/src/ui/kit';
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
  if (/network|failed to fetch|timeout|load failed/i.test(message)) return t('No connection to the AI provider. Check the internet connection and try again.');
  if (/credit|insufficient|\b402\b|quota|rate limit|\b429\b/i.test(message)) return t('The provider refused because of credit or too many requests. Try again later or pick the free model.');
  return t('The provider answered: {message}', { message });
}

const MODELS = [
  { id: 'openrouter/auto', title: 'Automatic', sub: 'OpenRouter picks the best model for the question; paid from your OpenRouter credit.' },
  { id: 'openrouter/free', title: 'Free', sub: 'OpenRouter picks one of its free models. Costs nothing; free models may keep what you send.' },
];

/** The guided setup: account, key, a check of the key that sends no data, the model; another provider under "Advanced". */
function Setup({ cfg, setCfg, done }: { cfg: AiSettings; setCfg: (c: AiSettings) => void; done: () => void }) {
  const [advanced, setAdvanced] = useState(!isOpenRouter(cfg.baseUrl));
  const [check, setCheck] = useState<'idle' | 'busy' | 'ok' | { error: string }>('idle');
  const [customModel, setCustomModel] = useState(!MODELS.some((m) => m.id === cfg.model));
  const edit = (patch: Partial<AiSettings>) => { setCfg({ ...cfg, ...patch }); setCheck('idle'); };
  const verify = async () => { setCheck('busy'); const error = await checkKey(cfg); setCheck(error ? { error } : 'ok'); };
  return (
    <Card>
      <Text style={S.h2}>{t('Set up the AI assistant')}</Text>
      <Step n={1} title={t('Create an OpenRouter account')} text={t('OpenRouter gives one key for many AI models, free ones included. Sign up with e-mail or Google.')}>
        <Btn small label={t('Open OpenRouter')} onPress={() => void Linking.openURL('https://openrouter.ai/')} />
      </Step>
      <Step n={2} title={t('Create a key')} text={t('In OpenRouter: Keys → Create key, name it MOOP. A credit limit of 0 keeps the key to free models.')}>
        <Btn small label={t('Open the keys page')} onPress={() => void Linking.openURL('https://openrouter.ai/keys')} />
      </Step>
      <Step n={3} title={t('Paste the key here')} text={t('It starts with sk-or-. It stays in this device\'s keystore.')} />
      <TextInput accessibilityLabel={t('API key')} style={[S.input, { marginTop: 8 }]} value={cfg.apiKey} onChangeText={(apiKey) => edit({ apiKey })} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="sk-or-…" placeholderTextColor={C.faint} />
      <View style={[S.row, { marginTop: 8 }]}>
        <Btn small style={{ flex: 1 }} label={t('Paste from clipboard')} onPress={() => void getStringAsync().then((v) => edit({ apiKey: v.trim() })).catch(() => {})} />
        <Btn small style={{ flex: 1 }} disabled={!cfg.apiKey.trim() || check === 'busy'} label={check === 'busy' ? t('Checking…') : t('Test the key')} onPress={() => void verify()} />
      </View>
      {check === 'ok' ? <Text style={[S.dim, { marginTop: 6, color: C.ok }]}>{t('The key works. Nothing of your data was sent for the test.')}</Text>
        : typeof check === 'object' ? <Text style={[S.dim, { marginTop: 6, color: C.danger }]}>{friendly(check.error)}</Text> : null}
      <Step n={4} title={t('Pick a model')} text={t('You can change it later.')} />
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
      <Btn primary style={{ marginTop: 12 }} disabled={!cfg.apiKey.trim() || !cfg.baseUrl.trim() || !cfg.model.trim()} label={t('Save and start')} onPress={() => void saveAi(cfg).then(done)} />
    </Card>
  );
}

export default function Ai() {
  const data = useData();
  const [cfg, setCfg] = useState<AiSettings | null>(null);
  const [editing, setEditing] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSent, setShowSent] = useState(false);
  // opened from Today, Sleep or Trends: a report to run at once, or a question to start from
  const params = useLocalSearchParams<{ task?: string; q?: string }>();
  const [started, setStarted] = useState(false);
  useEffect(() => { void loadAi().then((s) => { setCfg(s); setEditing(!s.apiKey); }); }, []);
  useEffect(() => { if (params.q) setQuestion(params.q); }, [params.q]);
  const now = Date.now();
  const summary = dataSummary(data, dayKey(now), now);
  const run = async (task: AiTask) => {
    if (!cfg) return;
    setBusy(true); setError(''); setAnswer('');
    const started = Date.now();
    try {
      const text = await askAi(cfg, systemPrompt(LANG), userPrompt(task, summary, question));
      logNote(`AI ${cfg.model} (${task}): answer of ${text.length} characters in ${Date.now() - started} ms`);
      setAnswer(text);
    } catch (e) {
      logNote(`AI ${cfg.model} (${task}): ${e instanceof Error ? e.message : String(e)} after ${Date.now() - started} ms`);
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (started || !cfg || editing || !cfg.apiKey || (params.task !== 'day' && params.task !== 'week')) return;
    setStarted(true);
    void run(params.task);
  // once, when the settings are loaded and set up; `run` and the params are read at that moment
  }, [cfg, editing]);

  if (!cfg) return <Screen title={t('AI assistant')} back>{null}</Screen>;

  return (
    <Screen title={t('AI assistant')} back>
      <Card>
        <Text style={S.dim}>{t('Optional. An AI service of your choice answers questions about your data. Set it up once below; nothing is sent until you tap a button.')}</Text>
      </Card>
      {editing ? (
        <Setup cfg={cfg} setCfg={setCfg} done={() => setEditing(false)} />
      ) : (
        <>
          <Card>
            <View style={[S.row, { flexWrap: 'wrap' }]}>
              <Btn primary style={{ flexGrow: 1 }} disabled={busy} label={t('Report of today')} onPress={() => void run('day')} />
              <Btn style={{ flexGrow: 1 }} disabled={busy} label={t('Report of the week')} onPress={() => void run('week')} />
            </View>
            <TextInput accessibilityLabel={t('Your question')} style={[S.input, { marginTop: 10, minHeight: 70, paddingVertical: 10, textAlignVertical: 'top' }]} multiline value={question} onChangeText={setQuestion}
              placeholder={t('Ask about your sleep, recovery or training…')} placeholderTextColor={C.faint} />
            <Btn style={{ marginTop: 8 }} disabled={busy || !question.trim()} label={busy ? t('Waiting for the answer…') : t('Ask')} onPress={() => void run('question')} />
          </Card>
          {answer ? <Card><Text style={S.text} selectable>{answer}</Text><Text style={[S.dim, { marginTop: 10 }]}>{t('Written by an AI model from your data. It can be wrong and is no medical advice.')}</Text></Card> : null}
          {error ? <View style={[S.banner, { borderColor: C.danger, backgroundColor: C.dangerBg }]}><Text style={S.text}>{error}</Text></View> : null}
          <Card>
            <Btn small label={showSent ? t('Hide what is sent') : t('What is sent')} onPress={() => setShowSent(!showSent)} />
            {showSent ? <Text selectable style={[S.dim, { marginTop: 10, fontSize: 11 }]}>{summary}</Text> : null}
          </Card>
          <View style={S.row}>
            <Btn small style={{ flex: 1 }} label={t('Change the provider')} onPress={() => setEditing(true)} />
            <Btn small danger style={{ flex: 1 }} label={t('Remove the key')} onPress={() => void forgetAiKey().then(() => { setCfg({ ...cfg, apiKey: '' }); setEditing(true); })} />
          </View>
        </>
      )}
    </Screen>
  );
}
