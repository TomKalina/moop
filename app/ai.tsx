// The optional AI assistant with the owner's own key: a report of the day or the week, or a question, answered by the provider the
// owner chose. Nothing is sent until they set a key and tap a button; "What is sent" shows the exact text first.
import { useEffect, useState } from 'react';
import { Linking, Text, TextInput, View } from 'react-native';

import { askAi, type AiSettings, DEFAULT_BASE_URL, DEFAULT_MODEL } from '@/src/ai/client';
import { type AiTask, dataSummary, systemPrompt, userPrompt } from '@/src/ai/context';
import { dayKey } from '@/src/data/model';
import { forgetAiKey, loadAi, saveAi } from '@/src/state/ai';
import { useApp } from '@/src/state/store';
import { LANG, t } from '@/src/ui/i18n';
import { Btn, Card, Screen } from '@/src/ui/kit';
import { C, S } from '@/src/ui/theme';

function Field({ label, value, onChange, secret, hint }: { label: string; value: string; onChange: (v: string) => void; secret?: boolean; hint?: string }) {
  return (
    <View style={{ marginVertical: 6 }}>
      <Text style={[S.dim, { marginBottom: 4 }]}>{label}</Text>
      <TextInput accessibilityLabel={label} style={S.input} value={value} onChangeText={onChange} secureTextEntry={secret} autoCapitalize="none" autoCorrect={false} placeholder={hint} placeholderTextColor={C.faint} />
    </View>
  );
}

export default function Ai() {
  const data = useApp((s) => s.data);
  const [cfg, setCfg] = useState<AiSettings | null>(null);
  const [editing, setEditing] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSent, setShowSent] = useState(false);
  useEffect(() => { void loadAi().then((s) => { setCfg(s); setEditing(!s.apiKey); }); }, []);
  if (!cfg) return <Screen title={t('AI assistant')} back>{null}</Screen>;

  const now = Date.now();
  const summary = dataSummary(data, dayKey(now), now);
  const run = async (task: AiTask) => {
    setBusy(true); setError(''); setAnswer('');
    try {
      setAnswer(await askAi(cfg, systemPrompt(LANG), userPrompt(task, summary, question)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={t('AI assistant')} back>
      <Card>
        <Text style={S.dim}>{t('For advanced users: MOOP has no AI of its own. With your own key from an AI provider (OpenRouter or any service with an OpenAI-style API), a summary of your last 14 days goes to that provider when you tap a button, and the answer comes back here. The provider\'s terms and prices apply; MOOP sees neither.')}</Text>
      </Card>
      {editing ? (
        <Card>
          <Text style={S.h2}>{t('Your provider')}</Text>
          <Field label={t('API address')} value={cfg.baseUrl} onChange={(baseUrl) => setCfg({ ...cfg, baseUrl })} hint={DEFAULT_BASE_URL} />
          <Field label={t('API key')} value={cfg.apiKey} onChange={(apiKey) => setCfg({ ...cfg, apiKey })} secret hint="sk-or-…" />
          <Field label={t('Model')} value={cfg.model} onChange={(model) => setCfg({ ...cfg, model })} hint={DEFAULT_MODEL} />
          <Text style={[S.dim, { marginVertical: 6 }]}>{t('The key stays in this device\'s keystore. "openrouter/auto" lets OpenRouter pick a model; you can name any model of your provider instead.')}</Text>
          <View style={S.row}>
            <Btn primary style={{ flex: 1 }} disabled={!cfg.apiKey.trim() || !cfg.baseUrl.trim() || !cfg.model.trim()} label={t('Save')} onPress={() => void saveAi(cfg).then(() => setEditing(false))} />
            <Btn style={{ flex: 1 }} label={t('Get a key at OpenRouter')} onPress={() => void Linking.openURL('https://openrouter.ai/keys')} />
          </View>
        </Card>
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
