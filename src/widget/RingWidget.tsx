// The small home screen widget (one cell): the three rings of Today (recovery, sleep, activity) with the recovery in the middle,
// or last night's sleep score while there is no recovery yet. Glance cannot draw arcs, so the app draws the rings into a PNG
// (ringsPng.ts) and passes its file; the number is text on top. Like TodayWidget, the 'widget' function runs apart from the app
// and gets everything as props. A tap opens MOOP.
import { Box, Column, Image, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

export type RingProps = { value: string; label: string; image: string };

const RingWidget = (p: RingProps) => {
  'widget';
  return (
    <Box modifiers={[fillMaxSize(), background('#0C0F17'), cornerRadius(22), paddingAll(6), openURL('moop://')]} contentAlignment="center">
      {p.image ? <Image source={{ uri: p.image }} contentScale="fit" modifiers={[fillMaxSize()]} /> : null}
      <Column horizontalAlignment="center">
        <Text color="#F4F6FA" maxLines={1} style={{ fontSize: 17, fontWeight: '700' }}>{p.value}</Text>
        <Text color="#A9B3C4" maxLines={1} style={{ fontSize: 7 }}>{p.label}</Text>
      </Column>
    </Box>
  );
};

export default createWidget('Ring', RingWidget, { value: '–', label: 'MOOP', image: '' });
