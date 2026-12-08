import AsyncStorage from '@react-native-async-storage/async-storage';

let mockDefault = 'https://api-a.example';
jest.mock('../defaultBaseUrl', () => ({
  get DEFAULT_BASE_URL() {
    return mockDefault;
  },
}));

import { getBaseUrl, setBaseUrl } from '../storage';

beforeEach(async () => {
  await AsyncStorage.clear();
  mockDefault = 'https://api-a.example';
});

test('uses the start-time default when nothing was saved', async () => {
  expect(await getBaseUrl()).toBe('https://api-a.example');
});

test('a saved URL overrides the default it was saved against', async () => {
  await setBaseUrl('http://192.168.1.10:8080');
  expect(await getBaseUrl()).toBe('http://192.168.1.10:8080');
});

test('a saved URL is dropped once the app starts with another default', async () => {
  await setBaseUrl('http://192.168.1.10:8080');
  mockDefault = 'https://api-b.example';
  expect(await getBaseUrl()).toBe('https://api-b.example');
});

test('a URL saved by an older app version (no default recorded) is ignored', async () => {
  await AsyncStorage.setItem('mr_base_url', 'https://old-random.ngrok-free.app');
  expect(await getBaseUrl()).toBe('https://api-a.example');
});
