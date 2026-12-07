import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Text from '../components/ui/Text';
import { colors, spacing } from '../theme';
import { useOffline } from './OfflineContext';
import { dismissRejected } from './sync';
import type { Op } from './outbox';

function clock(ms: number) {
  const d = new Date(ms);
  const sameDay = d.toDateString() === new Date().toDateString();
  const time = d.toTimeString().slice(0, 5);
  return sameDay ? time : `${d.toLocaleDateString()} ${time}`;
}

function describeOp(op: Op) {
  if (op.kind === 'add') return `ADD "${op.track.title}"`;
  if (op.kind === 'delete') return 'REMOVE A TRACK';
  return 'MOVE A TRACK';
}

export default function OfflineBanner() {
  const { offline, staleSince, ops, rejected } = useOffline();

  return (
    <>
      {offline && (
        <View style={[styles.box, styles.offline]} accessibilityRole="alert">
          <Text size="xs" style={styles.warn}>
            {`// OFFLINE${staleSince ? ` — DATA FROM ${clock(staleSince)}` : ''}${
              ops.length ? ` — ${ops.length} CHANGE${ops.length > 1 ? 'S' : ''} WAITING TO SYNC` : ''
            }`}
          </Text>
        </View>
      )}
      {!offline && ops.length > 0 && (
        <View style={[styles.box, styles.offline]}>
          <Text size="xs" style={styles.warn}>{`// SYNCING ${ops.length} CHANGE${ops.length > 1 ? 'S' : ''}...`}</Text>
        </View>
      )}
      {rejected.length > 0 && (
        <View style={[styles.box, styles.rejected]} accessibilityRole="alert">
          <Text size="xs" danger>
            {`! ${rejected.length} OFFLINE CHANGE${rejected.length > 1 ? 'S' : ''} REJECTED`}
          </Text>
          {rejected.map((r) => (
            <Text key={r.op.id} size="xs" dim>
              {`- ${r.playlistName ? `${r.playlistName.toUpperCase()}: ` : ''}${describeOp(r.op)} — ${r.reason}`}
            </Text>
          ))}
          <Pressable onPress={dismissRejected} accessibilityRole="button" style={styles.dismiss}>
            <Text size="xs" accent>{'[ OK ]'}</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, padding: spacing.sm, marginBottom: spacing.sm },
  offline: { borderColor: colors.warning },
  warn: { color: colors.warning },
  rejected: { borderColor: colors.danger },
  dismiss: { alignSelf: 'flex-end', paddingTop: spacing.xs },
});
