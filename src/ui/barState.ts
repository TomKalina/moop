// Whether the floating tab bar is out of the way: 1 hidden, 0 shown. Written by the tab screens' scrolling (kit.tsx Screen with
// `tabs`), read by the bar (tabbar.tsx), which the navigator renders outside the screens; hence one value for the module.
import { makeMutable } from 'react-native-reanimated';

export const barHidden = makeMutable(0);
