// The home screen widget, built with expo-widgets: recovery, last night's sleep and today's strain (the `steps` fields), each with a bar towards its
// goal. The 'widget' function is compiled into its own bundle and runs apart from the app, so it may use nothing from outside its
// body: the numbers and the labels (already translated) come in as props. A tap opens MOOP (moop://).
//
// Android draws it with Glance, which knows far less than Compose: no weights and no "space around", so the three values are
// laid out with fixed spacers, and every bar has a fixed width.
import { Column, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, height, openURL, padding, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

export type TodayProps = {
  recovery: string; sleep: string; steps: string;
  /** Share of the goal, 0–1 (recovery: the score itself). */
  recoveryShare: number; sleepShare: number; stepsShare: number;
  recoveryLabel: string; sleepLabel: string; stepsLabel: string;
};

const TodayWidget = (p: TodayProps) => {
  'widget';
  const metric = (label: string, value: string, share: number, color: string) => (
    <Column>
      <Text color={color} maxLines={1} style={{ fontSize: 11, fontWeight: '600' }}>{label}</Text>
      <Spacer modifiers={[height(2)]} />
      <Text color="#F4F6FA" maxLines={1} style={{ fontSize: 20, fontWeight: '700' }}>{value}</Text>
      <Spacer modifiers={[height(6)]} />
      <LinearProgressIndicator progress={Math.max(0.02, Math.min(1, share))} color={color} trackColor="#232A38" modifiers={[width(64), height(4), cornerRadius(2)]} />
    </Column>
  );
  return (
    <Column modifiers={[fillMaxSize(), background('#0C0F17'), cornerRadius(24), padding(16, 10, 12, 10), openURL('moop://')]} verticalArrangement="center">
      <Row verticalAlignment="top">
        {metric(p.recoveryLabel, p.recovery, p.recoveryShare, '#36C2B4')}
        <Spacer modifiers={[width(16)]} />
        {metric(p.sleepLabel, p.sleep, p.sleepShare, '#8C6CE8')}
        <Spacer modifiers={[width(16)]} />
        {metric(p.stepsLabel, p.steps, p.stepsShare, '#E8553F')}
      </Row>
    </Column>
  );
};

export default createWidget('Today', TodayWidget, {
  recovery: '–', sleep: '–', steps: '–', recoveryShare: 0, sleepShare: 0, stepsShare: 0,
  recoveryLabel: 'Recovery', sleepLabel: 'Sleep', stepsLabel: 'Steps',
});
