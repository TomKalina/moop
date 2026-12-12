// The home screen widget, built with expo-widgets: recovery, last night's sleep and today's steps. The 'widget' function is
// compiled into its own bundle and runs apart from the app, so it may use nothing from outside its body: the numbers and the
// labels (already translated) come in as props. A tap opens MOOP (moop://).
import { Column, Row, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

export type TodayProps = { recovery: string; sleep: string; steps: string; recoveryLabel: string; sleepLabel: string; stepsLabel: string };

const TodayWidget = (p: TodayProps) => {
  'widget';
  return (
    <Column modifiers={[fillMaxSize(), background('#0C0F17'), cornerRadius(24), paddingAll(14), openURL('moop://')]} verticalArrangement="center">
      <Text color="#6E7A8E" style={{ fontSize: 11 }}>MOOP</Text>
      <Row modifiers={[fillMaxWidth()]} horizontalArrangement="spaceAround">
        <Column horizontalAlignment="center">
          <Text color="#F4F6FA" style={{ fontSize: 22 }}>{p.recovery}</Text>
          <Text color="#A9B3C4" style={{ fontSize: 12 }}>{p.recoveryLabel}</Text>
        </Column>
        <Column horizontalAlignment="center">
          <Text color="#F4F6FA" style={{ fontSize: 22 }}>{p.sleep}</Text>
          <Text color="#A9B3C4" style={{ fontSize: 12 }}>{p.sleepLabel}</Text>
        </Column>
        <Column horizontalAlignment="center">
          <Text color="#F4F6FA" style={{ fontSize: 22 }}>{p.steps}</Text>
          <Text color="#A9B3C4" style={{ fontSize: 12 }}>{p.stepsLabel}</Text>
        </Column>
      </Row>
    </Column>
  );
};

export default createWidget('Today', TodayWidget, { recovery: '–', sleep: '–', steps: '–', recoveryLabel: 'Recovery', sleepLabel: 'Sleep', stepsLabel: 'Steps' });
