// The little Markdown the AI assistant's models write: paragraphs, "- " or "1. " lists, **bold** (and stray # headings, shown
// bold). Everything else is plain text, so a model's odd formatting never breaks the screen.
import { Text, View } from 'react-native';

import { useTheme } from './theme.ts';

/** **bold** spans of one line as nested Text. */
function inline(line: string, key: string) {
  return line.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) =>
    /^\*\*[^*]+\*\*$/.test(part) ? <Text key={`${key}-${i}`} style={{ fontWeight: '700' }}>{part.slice(2, -2)}</Text> : part.replace(/(^|\s)\*(?!\s)([^*]+)\*/g, '$1$2'));
}

export function Markdown({ text }: { text: string }) {
  const { S } = useTheme();
  const blocks = text.replace(/\r/g, '').split('\n');
  return (
    <View style={{ gap: 4 }}>
      {blocks.map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <View key={i} style={{ height: 4 }} />;
        const heading = /^#{1,6}\s+(.*)$/.exec(line);
        if (heading) return <Text key={i} style={[S.text, { fontWeight: '700', marginTop: 4 }]}>{inline(heading[1], String(i))}</Text>;
        const item = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
        if (item) {
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 6, paddingLeft: /^\s{2,}/.test(line) ? 14 : 0 }}>
              <Text style={[S.text, { minWidth: 14 }]}>{item[1] ? `${item[1]}.` : '•'}</Text>
              <Text style={[S.text, { flex: 1, lineHeight: 21 }]} selectable>{inline(item[2], String(i))}</Text>
            </View>
          );
        }
        return <Text key={i} style={[S.text, { lineHeight: 21 }]} selectable>{inline(line, String(i))}</Text>;
      })}
    </View>
  );
}
