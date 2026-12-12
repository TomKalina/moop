// The AI key on the phone: in the system's keystore (expo-secure-store), not in the app's plain storage.
import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';

export const getSecret = (key: string) => getItemAsync(key);
export const setSecret = (key: string, value: string) => (value ? setItemAsync(key, value) : deleteItemAsync(key));
