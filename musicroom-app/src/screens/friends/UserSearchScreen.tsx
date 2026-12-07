import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { usersApi, User } from '../../api/users';
import { friendsApi } from '../../api/friends';
import { apiError } from '../../api/error';
import Screen from '../../components/ui/Screen';
import Text from '../../components/ui/Text';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { colors, spacing } from '../../theme';

type Hit = Pick<User, 'id' | 'display_name'>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function UserSearchScreen() {
  const nav = useNavigation<any>();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [requested, setRequested] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function search() {
    const q = query.trim();
    setError('');
    setHits(null);
    setLoading(true);
    try {
      // A pasted UUID still works, for a friend who shared their id.
      const lookup = UUID.test(q) ? usersApi.getById(q).then((u) => [u]) : usersApi.search(q);
      const [found, friends] = await Promise.all([lookup, friendsApi.list().catch(() => [])]);
      setFriendIds(new Set(friends.map((f) => f.id)));
      setHits(found);
    } catch (e) {
      setError(apiError(e, 'USER NOT FOUND'));
    } finally {
      setLoading(false);
    }
  }

  async function sendRequest(id: string) {
    setError('');
    try {
      await friendsApi.send(id);
      setRequested((s) => new Set(s).add(id));
    } catch (e) {
      setError(apiError(e, 'COULD NOT SEND THE REQUEST'));
    }
  }

  return (
    <Screen title="FIND USER" scroll>
      <Input
        label="NAME OR UUID"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={search}
      />
      {error ? <Text size="sm" danger>{`! ${error}`}</Text> : null}
      <View style={{ height: spacing.sm }} />
      <Button label={loading ? 'SEARCHING...' : 'SEARCH'} onPress={search} disabled={loading} />
      {hits && hits.length === 0 && (
        <Text size="sm" dim style={styles.empty}>{'// NOBODY FOUND'}</Text>
      )}
      {hits?.map((u) => (
        <View key={u.id} style={styles.row}>
          <Pressable style={styles.name} onPress={() => nav.navigate('UserProfile', { userId: u.id })}>
            <Text size="sm" accent>{'> '}</Text>
            <Text size="sm">{u.display_name}</Text>
          </Pressable>
          {friendIds.has(u.id) ? (
            <Text size="xs" dim>{'// FRIENDS'}</Text>
          ) : requested.has(u.id) ? (
            <Text size="xs" dim>{'// REQUEST SENT'}</Text>
          ) : (
            <Pressable onPress={() => sendRequest(u.id)} accessibilityRole="button" hitSlop={8}>
              <Text size="xs" accent>{'[ ADD ]'}</Text>
            </Pressable>
          )}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: { marginTop: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  name: { flex: 1, flexDirection: 'row' },
});
