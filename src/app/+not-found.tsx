import { Redirect } from 'expo-router';

// An unknown link (bestim://anything) opens Home instead of the English "Unmatched Route" page (BUG-055); signed out, Home sends to the intro.
export default function NotFound() {
  return <Redirect href="/" />;
}
