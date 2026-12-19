import { useCallback, useEffect, useRef, useState } from 'react';

// Only the currently displayed notice can expire. Old success timers must not
// erase a later error or unknown-outcome recovery action.
export function useNotice() {
  const [notice, setValue] = useState('');
  const timer = useRef(null);
  const setNotice = useCallback((message, duration = 0) => {
    clearTimeout(timer.current);
    timer.current = null;
    setValue(message);
    if (message && duration > 0) {
      timer.current = setTimeout(() => {
        timer.current = null;
        setValue('');
      }, duration);
    }
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [notice, setNotice];
}
