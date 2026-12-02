import { Stack } from 'expo-router';
import { APP_STACK_PUSH_OPTIONS } from '../../../utils/transitions';

export default function PacientesLayout() {
  return <Stack screenOptions={APP_STACK_PUSH_OPTIONS} />;
}
