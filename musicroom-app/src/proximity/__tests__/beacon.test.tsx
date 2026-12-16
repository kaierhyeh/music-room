// Bonus VI.2 — the simulated beacon, as the user lives it: the phone moves, the
// app polls its position, and an alert appears when a public event comes in
// range. GPS and the server are faked, everything else is the real app code.
import React, { act } from 'react';
import { AppState, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { ProximityProvider, useProximity, PROXIMITY_RADIUS_METERS } from '../ProximityContext';
import { eventsApi, type NearbyEvent } from '../../api/events';
import { navigationRef } from '../../navigation/navigationRef';
import { distanceMeters } from '../../screens/events/eventFormat';
import { elapse, render } from '../../../test-utils/render';

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock('../../navigation/navigationRef', () => ({
  navigationRef: { isReady: () => true, navigate: jest.fn() },
}));
jest.mock('../../api/events', () => ({ eventsApi: { nearby: jest.fn() } }));

const POLL_MS = 15_000;
const BANNER_MS = 8_000;

const SCHOOL = { latitude: 48.8966, longitude: 2.3185 };
const NEXT_DOOR = { latitude: 48.8975, longitude: 2.3185 }; // ~100 m from SCHOOL
const CITY_HALL = { latitude: 48.8566, longitude: 2.3522 }; // ~5 km from SCHOOL

const PARTIES = [
  { id: 'school', name: 'Party at 42', owner_display_name: 'Alice', ...SCHOOL },
  { id: 'hall', name: 'City Hall Jam', owner_display_name: 'Bob', ...CITY_HALL },
];

// What GET /events/nearby answers (the real one is covered by the backend e2e).
async function fakeNearby(latitude: number, longitude: number, radius = 2000) {
  return PARTIES.map((p) => {
    const d = Math.round(distanceMeters(latitude, longitude, p.latitude, p.longitude));
    return { ...p, distance_meters: d, in_vote_zone: d <= 200 } as unknown as NearbyEvent;
  }).filter((p) => p.distance_meters <= radius);
}

const nearby = eventsApi.nearby as jest.Mock;
const vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => {});

let phone = CITY_HALL;
const walkTo = (position: typeof SCHOOL) => {
  phone = position;
};

let beacon: ReturnType<typeof useProximity>;
function Probe() {
  beacon = useProximity();
  return null;
}

let screen: Awaited<ReturnType<typeof render>>;
const startApp = async () => {
  screen = await render(
    <ProximityProvider>
      <Probe />
    </ProximityProvider>,
  );
};
const switchOn = async () => {
  await act(async () => beacon.setEnabled(true));
  await elapse();
};
const nextPoll = () => elapse(POLL_MS);

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  AppState.currentState = 'active';
  phone = { latitude: 45.764, longitude: 4.8357 }; // Lyon: nothing around
  nearby.mockImplementation(fakeNearby);
  (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'granted' });
  (Location.getCurrentPositionAsync as jest.Mock).mockImplementation(async () => ({ coords: phone }));
});

afterEach(async () => {
  await screen.unmount();
  jest.useRealTimers();
});

it('does nothing until the user switches nearby alerts on', async () => {
  walkTo(SCHOOL);
  await startApp();
  await elapse(3 * POLL_MS);

  expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  expect(nearby).not.toHaveBeenCalled();
  expect(screen.text()).not.toContain('EVENT NEARBY');
});

it('alerts when the user walks into range of an event', async () => {
  await startApp();
  await switchOn();

  expect(nearby).toHaveBeenLastCalledWith(phone.latitude, phone.longitude, PROXIMITY_RADIUS_METERS);
  expect(screen.text()).not.toContain('EVENT NEARBY');
  expect(vibrate).not.toHaveBeenCalled();

  walkTo(NEXT_DOOR);
  await nextPoll();

  expect(screen.text()).toContain('EVENT NEARBY');
  expect(screen.text()).toContain('> Party at 42');
  expect(screen.text()).toContain('100 M AWAY · HOSTED BY Alice · YOU CAN VOTE FROM HERE');
  expect(screen.text()).not.toContain('City Hall Jam');
  expect(vibrate).toHaveBeenCalledTimes(1);
});

it('alerts once while the user stays, and again after they leave and come back', async () => {
  walkTo(NEXT_DOOR);
  await startApp();
  await switchOn();
  expect(vibrate).toHaveBeenCalledTimes(1);

  await elapse(BANNER_MS);
  expect(screen.text()).not.toContain('EVENT NEARBY'); // the banner leaves by itself

  await elapse(3 * POLL_MS);
  expect(vibrate).toHaveBeenCalledTimes(1);
  expect(screen.text()).not.toContain('EVENT NEARBY');

  walkTo(CITY_HALL);
  await nextPoll();
  expect(screen.text()).toContain('> City Hall Jam');
  expect(vibrate).toHaveBeenCalledTimes(2);

  walkTo(NEXT_DOOR);
  await nextPoll();
  expect(vibrate).toHaveBeenCalledTimes(3);
});

it('opens the event when the banner is tapped', async () => {
  walkTo(NEXT_DOOR);
  await startApp();
  await switchOn();

  await screen.press('TAP TO OPEN');

  expect(navigationRef.navigate).toHaveBeenCalledWith('EventsTab', {
    screen: 'EventDetail',
    params: { eventId: 'school' },
  });
  expect(screen.text()).not.toContain('EVENT NEARBY');
});

it('can be demoed from a desk with a simulated position, without any GPS', async () => {
  await startApp();
  await switchOn();
  (Location.getCurrentPositionAsync as jest.Mock).mockClear();

  await act(async () => beacon.setSimulated({ ...SCHOOL, label: '42 Paris' }));
  await elapse();

  expect(screen.text()).toContain('> Party at 42');
  expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
});

it('remembers the switch and the simulated position after a restart', async () => {
  await startApp();
  await act(async () => beacon.setSimulated({ ...SCHOOL, label: '42 Paris' }));
  await switchOn();
  await screen.unmount();
  nearby.mockClear();

  await startApp();

  expect(beacon.enabled).toBe(true);
  expect(nearby).toHaveBeenCalledWith(SCHOOL.latitude, SCHOOL.longitude, PROXIMITY_RADIUS_METERS);
});

it('stops polling once switched off, and while the app is in the background', async () => {
  await startApp();
  await switchOn();
  nearby.mockClear();

  AppState.currentState = 'background';
  await elapse(3 * POLL_MS);
  expect(nearby).not.toHaveBeenCalled();

  AppState.currentState = 'active';
  await act(async () => beacon.setEnabled(false));
  walkTo(NEXT_DOOR);
  await elapse(3 * POLL_MS);
  expect(nearby).not.toHaveBeenCalled();
  expect(vibrate).not.toHaveBeenCalled();
});

it('says why when location access is refused', async () => {
  (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'denied' });
  await startApp();
  await switchOn();

  expect(beacon.error).toContain('LOCATION ACCESS IS OFF');
  expect(nearby).not.toHaveBeenCalled();
});
