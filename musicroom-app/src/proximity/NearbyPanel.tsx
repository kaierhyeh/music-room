import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useProximity, PROXIMITY_RADIUS_METERS } from './ProximityContext';
import { describePlace, findPlace, formatDistance } from '../screens/events/eventFormat';
import Text from '../components/ui/Text';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import { colors, spacing } from '../theme';

// Controls for the proximity notification (bonus VI.2), shown on the events
// list: switch it on, pick GPS or a simulated position, see what is in range.
export default function NearbyPanel() {
  const nav = useNavigation<any>();
  const { enabled, setEnabled, simulated, setSimulated, nearby, lastCheck, error } = useProximity();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [finding, setFinding] = useState(false);
  const [placeError, setPlaceError] = useState('');

  async function simulateAt() {
    if (!address.trim()) return;
    setPlaceError('');
    setFinding(true);
    try {
      const hit = await findPlace(address);
      if (!hit) {
        setPlaceError('NO PLACE MATCHES THIS ADDRESS. TRY ADDING THE CITY, OR TYPE "LAT, LNG".');
        return;
      }
      const label = (await describePlace(hit.latitude, hit.longitude)) ?? address.trim();
      setSimulated({ ...hit, label });
      setAddress('');
      if (!enabled) setEnabled(true);
    } catch {
      setPlaceError('ADDRESS SEARCH IS UNAVAILABLE RIGHT NOW. TYPE COORDINATES AS "LAT, LNG" INSTEAD.');
    } finally {
      setFinding(false);
    }
  }

  // Always available: drops any simulated position and turns alerts on, so
  // the device GPS can be used without typing coordinates first.
  function switchToRealGps() {
    setSimulated(null);
    setPlaceError('');
    if (!enabled) setEnabled(true);
  }

  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Pressable onPress={() => setOpen((o) => !o)} style={{ flex: 1 }} accessibilityRole="button">
          <Text size="sm" accent={enabled} dim={!enabled}>
            {`${open ? '▾' : '▸'} ◉ NEARBY ALERTS${enabled && nearby.length ? ` (${nearby.length})` : ''}`}
          </Text>
        </Pressable>
        <Pressable onPress={() => setEnabled(!enabled)} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: enabled }}>
          <Text size="sm" accent={enabled} dim={!enabled}>{enabled ? '[ ON ]' : '[ OFF ]'}</Text>
        </Pressable>
      </View>

      {open && (
        <View style={{ marginTop: spacing.xs }}>
          <Text size="xs" dim>
            {`// GET NOTIFIED WHEN A PUBLIC EVENT IS WITHIN ${formatDistance(PROXIMITY_RADIUS_METERS)} OF YOU.`}
          </Text>
          <Text size="xs" dim>
            {simulated ? `// POSITION: SIMULATED AT ${simulated.label.toUpperCase()}` : '// POSITION: DEVICE GPS'}
            {enabled && lastCheck ? ` · CHECKED ${lastCheck.toLocaleTimeString()}` : ''}
          </Text>
          {error ? <Text size="xs" danger>{`! ${error}`}</Text> : null}

          {enabled && nearby.map((ev) => (
            <Pressable key={ev.id} style={styles.hit} onPress={() => nav.navigate('EventDetail', { eventId: ev.id })}>
              <Text size="sm" accent numberOfLines={1} style={{ flex: 1 }}>{`> ${ev.name}`}</Text>
              <Text size="xs" dim>{`${formatDistance(ev.distance_meters)}${ev.in_vote_zone ? ' · IN ZONE' : ''}`}</Text>
            </Pressable>
          ))}
          {enabled && lastCheck && !nearby.length && !error ? (
            <Text size="xs" dim>{'// NOTHING IN RANGE RIGHT NOW.'}</Text>
          ) : null}

          <Input
            label="Simulate a position (address or lat, lng)"
            value={address}
            onChangeText={setAddress}
            onSubmitEditing={simulateAt}
            placeholder="48.8966, 2.3185"
            autoCapitalize="none"
            error={placeError}
          />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button label={finding ? 'LOCATING...' : '◎ SIMULATE HERE'} onPress={simulateAt} disabled={finding || !address.trim()} />
            </View>
            <View style={{ flex: 1, marginLeft: spacing.sm }}>
              <Button label="USE REAL GPS" variant="ghost" onPress={switchToRealGps} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.bgAlt,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hit: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
