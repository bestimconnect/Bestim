import { useRef } from 'react';

/**
 * `once(save)` in onPress: runs the save so a second tap while it runs is ignored (PT-B10). A `busy` state disables the button only after the next render,
 * so two quick taps both got through and saved twice; a ref is set at once.
 */
export function useOnce() {
  const running = useRef(false);
  return async (fn: () => unknown) => {
    if (running.current) return;
    running.current = true;
    try {
      await fn();
    } finally {
      running.current = false;
    }
  };
}
