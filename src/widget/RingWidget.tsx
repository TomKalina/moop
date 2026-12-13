// The small home screen widget (one cell): today's recovery in a ring, or last night's sleep score while there is no recovery
// yet. Like TodayWidget, the 'widget' function runs apart from the app and gets everything as props. A tap opens MOOP.
import { Box, CircularProgressIndicator, Column, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, openURL, size } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

export type RingProps = { value: string; share: number; color: string; label: string };

const RingWidget = (p: RingProps) => {
  'widget';
  return (
    <Box modifiers={[fillMaxSize(), background('#0C0F17'), cornerRadius(22), openURL('moop://')]} contentAlignment="center">
      <CircularProgressIndicator progress={Math.max(0.02, Math.min(1, p.share))} color={p.color} trackColor="#232A38" modifiers={[size(58, 58)]} />
      <Column horizontalAlignment="center">
        <Text color="#F4F6FA" maxLines={1} style={{ fontSize: 18, fontWeight: '700' }}>{p.value}</Text>
        <Text color="#A9B3C4" maxLines={1} style={{ fontSize: 8 }}>{p.label}</Text>
      </Column>
    </Box>
  );
};

export default createWidget('Ring', RingWidget, { value: '–', share: 0, color: '#36C2B4', label: 'MOOP' });
