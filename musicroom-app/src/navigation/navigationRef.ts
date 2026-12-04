import { createNavigationContainerRef } from '@react-navigation/native';

// Lets code that lives above the navigators (the proximity banner) open a
// screen without being rendered inside one.
export const navigationRef = createNavigationContainerRef<any>();
