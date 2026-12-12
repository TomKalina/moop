// The home screen widget (react-native-android-widget): recovery, last night's sleep and today's steps. The numbers are saved
// after each read of the band and drawn from there, also when Android asks for the widget with MOOP closed.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlexWidget, registerWidgetTaskHandler, requestPinWidget, requestWidgetUpdate, TextWidget } from 'react-native-android-widget';

import { type Digest, digest } from '../data/digest.ts';
import type { Data } from '../data/model.ts';
import { t } from '../ui/i18n.ts';

const NAME = 'Today';
const KEY = 'moop-widget';

function Value({ label, value }: { label: string; value: string }) {
  return (
    <FlexWidget style={{ flex: 1, flexDirection: 'column', alignItems: 'center' }}>
      <TextWidget text={value} style={{ fontSize: 24, color: '#F4F6FA' }} />
      <TextWidget text={label} style={{ fontSize: 12, color: '#A9B3C4' }} />
    </FlexWidget>
  );
}

function TodayWidget({ d }: { d: Digest | null }) {
  const sleep = d?.sleepMin != null ? `${Math.floor(d.sleepMin / 60)}:${String(Math.round(d.sleepMin % 60)).padStart(2, '0')}` : '–';
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center', padding: 12, borderRadius: 24, backgroundColor: '#0C0F17' }}>
      <TextWidget text="MOOP" style={{ fontSize: 11, color: '#6E7A8E', letterSpacing: 0.15, marginBottom: 6 }} />
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent' }}>
        <Value label={t('Recovery')} value={d?.recovery != null ? `${d.recovery} %` : '–'} />
        <Value label={t('Sleep')} value={sleep} />
        <Value label={t('Steps')} value={d ? d.steps.toLocaleString() : '–'} />
      </FlexWidget>
    </FlexWidget>
  );
}

const saved = async (): Promise<Digest | null> => {
  const v = await AsyncStorage.getItem(KEY).catch(() => null);
  return v ? (JSON.parse(v) as Digest) : null;
};

export function registerWidget() {
  registerWidgetTaskHandler(async ({ widgetAction, renderWidget }) => {
    if (widgetAction === 'WIDGET_DELETED') return;
    renderWidget(<TodayWidget d={await saved()} />);
  });
}

/** After each read of the band: save the numbers and redraw the widgets on the home screen (none there: nothing happens). */
export async function updateWidget(data: Data) {
  const d = digest(data, Date.now());
  await AsyncStorage.setItem(KEY, JSON.stringify(d)).catch(() => {});
  await requestWidgetUpdate({ widgetName: NAME, renderWidget: () => <TodayWidget d={d} /> }).catch(() => {});
}

export const widgetAvailable = true;
/** Android's dialog that puts the widget on the home screen (launchers that support it). */
export const pinWidget = () => requestPinWidget({ widgetName: NAME });
