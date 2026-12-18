import { router } from 'expo-router';
import { useEffect } from 'react';

// Where Paymob's page sends the user back (bestim://pay-done). On iPhone the in-app browser closes itself before this is
// reached; on Android the link also opens this route, so it just steps back to the payment screen, which is still waiting.
export default function PayDone() {
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, []);
  return null;
}
