// The AI key in the browser: the page's own storage (the browser has no keystore for a web app).
import AsyncStorage from '@react-native-async-storage/async-storage';

export const getSecret = (key: string) => AsyncStorage.getItem(key);
export const setSecret = (key: string, value: string) => (value ? AsyncStorage.setItem(key, value) : AsyncStorage.removeItem(key));
