// Bonus VI.2 (IoT) — proximity notification, simulated with geolocation.
//
// The subject suggests iBeacons; a beacon only tells the phone "you are close
// to X". We reproduce that with GPS: every few seconds the app sends its
// position (real, or a simulated one so the feature can be demoed from a desk)
// to GET /events/nearby, and raises a notification for each public event that
// has just come within range. Notifications are an in-app banner plus a
// vibration on mobile, and a system notification on the web when allowed.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Vibration, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { eventsApi, NearbyEvent } from '../api/events';
import { apiError } from '../api/error';
import { currentPosition, formatDistance } from '../screens/events/eventFormat';
import { navigationRef } from '../navigation/navigationRef';
import Text from '../components/ui/Text';
import { colors, spacing } from '../theme';

export const PROXIMITY_RADIUS_METERS = 1000;
const POLL_MS = 15_000;
const BANNER_MS = 8_000;
const KEY_ENABLED = 'mr_proximity_enabled';
const KEY_SIMULATED = 'mr_proximity_simulated';

export type SimulatedPosition = { latitude: number; longitude: number; label: string };

type ProximityState = {
  enabled: boolean;
  setEnabled: (on: boolean) => void;
  simulated: SimulatedPosition | null;
  setSimulated: (pos: SimulatedPosition | null) => void;
  nearby: NearbyEvent[];
  lastCheck: Date | null;
  error: string;
  checkNow: () => void;
};

const Ctx = createContext<ProximityState | null>(null);

export function useProximity(): ProximityState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useProximity must be used inside <ProximityProvider>');
  return v;
}

function systemNotify(ev: NearbyEvent) {
  if (Platform.OS === 'web') {
    const N = (globalThis as any).Notification;
    if (N && N.permission === 'granted') {
      try {
        new N(`MusicRoom — ${ev.name}`, {
          body: `${formatDistance(ev.distance_meters)} away. Tap to join the vote.`,
          tag: `event-${ev.id}`,
        });
      } catch {
        // Some browsers (Android Chrome) only allow notifications from a service worker.
      }
    }
  } else {
    Vibration.vibrate([0, 200, 100, 200]);
  }
}

async function askWebPermission() {
  const N = Platform.OS === 'web' ? (globalThis as any).Notification : null;
  if (N && N.permission === 'default') {
    try { await N.requestPermission(); } catch { /* the in-app banner still works */ }
  }
}

export function ProximityProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = useState(false);
  const [simulated, setSimulatedState] = useState<SimulatedPosition | null>(null);
  const [nearby, setNearby] = useState<NearbyEvent[]>([]);
  const [lastCheck, setLastCheck] = useState<Date | null>(null);
  const [error, setError] = useState('');
  const [banners, setBanners] = useState<NearbyEvent[]>([]);

  // Events inside the radius at the previous check: only newcomers notify, so
  // standing next to an event does not re-alert every poll. Leaving and coming
  // back alerts again, like walking back into a beacon's range.
  const inside = useRef<Set<string>>(new Set());
  const simRef = useRef(simulated);
  simRef.current = simulated;

  useEffect(() => {
    (async () => {
      try {
        const [on, sim] = await Promise.all([
          AsyncStorage.getItem(KEY_ENABLED),
          AsyncStorage.getItem(KEY_SIMULATED),
        ]);
        if (sim) setSimulatedState(JSON.parse(sim));
        if (on === '1') setEnabledState(true);
      } catch { /* start disabled */ }
    })();
  }, []);

  const setEnabled = useCallback((on: boolean) => {
    setEnabledState(on);
    if (on) askWebPermission();
    else {
      inside.current = new Set();
      setNearby([]);
      setError('');
    }
    AsyncStorage.setItem(KEY_ENABLED, on ? '1' : '0').catch(() => {});
  }, []);

  const setSimulated = useCallback((pos: SimulatedPosition | null) => {
    setSimulatedState(pos);
    inside.current = new Set();
    (pos ? AsyncStorage.setItem(KEY_SIMULATED, JSON.stringify(pos)) : AsyncStorage.removeItem(KEY_SIMULATED))
      .catch(() => {});
  }, []);

  const busy = useRef(false);
  const check = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const pos = simRef.current ?? (await currentPosition());
      const found = await eventsApi.nearby(pos.latitude, pos.longitude, PROXIMITY_RADIUS_METERS);
      const fresh = found.filter((ev) => !inside.current.has(ev.id));
      inside.current = new Set(found.map((ev) => ev.id));
      setNearby(found);
      setLastCheck(new Date());
      setError('');
      if (fresh.length) {
        fresh.forEach(systemNotify);
        setBanners((prev) => [...prev.filter((b) => !fresh.some((f) => f.id === b.id)), ...fresh]);
      }
    } catch (e: any) {
      setError(e?.message && !e?.response ? e.message : apiError(e, 'COULD NOT CHECK FOR EVENTS NEARBY'));
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    check();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') check();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [enabled, simulated, check]);

  useEffect(() => {
    if (!banners.length) return;
    const t = setTimeout(() => setBanners((prev) => prev.slice(1)), BANNER_MS);
    return () => clearTimeout(t);
  }, [banners]);

  const value: ProximityState = {
    enabled, setEnabled, simulated, setSimulated, nearby, lastCheck, error, checkNow: check,
  };

  return (
    <Ctx.Provider value={value}>
      <View style={{ flex: 1 }}>
        {children}
        {banners[0] ? (
          <ProximityBanner
            event={banners[0]}
            more={banners.length - 1}
            onClose={() => setBanners((prev) => prev.slice(1))}
          />
        ) : null}
      </View>
    </Ctx.Provider>
  );
}

function ProximityBanner({ event, more, onClose }: { event: NearbyEvent; more: number; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  function open() {
    onClose();
    if (navigationRef.isReady()) {
      navigationRef.navigate('EventsTab', { screen: 'EventDetail', params: { eventId: event.id } });
    }
  }
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + spacing.sm }]}>
      <Pressable style={styles.banner} onPress={open} accessibilityRole="button">
        <View style={styles.row}>
          <Text size="sm" accent>{'◉ EVENT NEARBY'}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Dismiss">
            <Text size="sm" dim>{'[X]'}</Text>
          </Pressable>
        </View>
        <Text size="md" numberOfLines={1}>{`> ${event.name}`}</Text>
        <Text size="xs" dim>
          {`// ${formatDistance(event.distance_meters)} AWAY · HOSTED BY ${event.owner_display_name}`}
          {event.in_vote_zone ? ' · YOU CAN VOTE FROM HERE' : ''}
        </Text>
        <Text size="xs" accent>{`TAP TO OPEN${more > 0 ? `   (+${more} MORE)` : ''}`}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: spacing.md, zIndex: 1000 },
  banner: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    padding: spacing.sm,
    shadowColor: colors.accent,
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
