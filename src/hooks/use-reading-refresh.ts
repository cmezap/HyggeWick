import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';
import { localDateKey } from '@/features/profile/reading-streak';

// A tab can stay focused through midnight, including while the app is asleep.
export function useReadingRefresh(refresh: () => void) {
  useFocusEffect(useCallback(() => {
    let day = '';
    let timer: ReturnType<typeof setTimeout>;
    function checkDate() {
      clearTimeout(timer);
      const now = new Date();
      const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(checkDate, nextDay.getTime() - now.getTime() + 100);
      const today = localDateKey(now);
      if (today !== day) {
        day = today;
        refresh();
      }
    }
    checkDate();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') checkDate();
      else clearTimeout(timer);
    });
    return () => {
      subscription.remove();
      clearTimeout(timer);
    };
  }, [refresh]));
}
