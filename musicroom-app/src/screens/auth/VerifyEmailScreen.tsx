import React from 'react';
import { View } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import Screen from '../../components/ui/Screen';
import Text from '../../components/ui/Text';
import Button from '../../components/ui/Button';
import { spacing } from '../../theme';
import { AuthStackParams } from '../../navigation/AuthNavigator';

type Nav = StackNavigationProp<AuthStackParams, 'VerifyEmail'>;
type Route = RouteProp<AuthStackParams, 'VerifyEmail'>;

export default function VerifyEmailScreen() {
  const nav = useNavigation<Nav>();
  const route = useRoute<Route>();

  return (
    <Screen title="VERIFY EMAIL" scroll>
      <Text size="sm" dim>{`// CHECK EMAIL: ${route.params?.email ?? '?'}`}</Text>
      <Text size="sm" dim>{'// OPEN THE LINK TO ACTIVATE YOUR ACCOUNT'}</Text>
      <View style={{ height: spacing.md }} />
      <Button label="BACK TO LOGIN" onPress={() => nav.navigate('Login')} />
    </Screen>
  );
}
