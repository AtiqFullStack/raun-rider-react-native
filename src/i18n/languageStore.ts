import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { Language } from './translations';

const STORAGE_KEY = 'app.language';

type LanguageState = {
  language: Language;
  setLanguage: (language: Language) => void;
};

export const useLanguageStore = create<LanguageState>(set => ({
  language: 'en',
  setLanguage: language => {
    set({ language });
    AsyncStorage.setItem(STORAGE_KEY, language).catch(() => undefined);
  },
}));

export const hydrateLanguage = async () => {
  try {
    const savedLanguage = await AsyncStorage.getItem(STORAGE_KEY);
    if (savedLanguage === 'en' || savedLanguage === 'ms') {
      useLanguageStore.setState({ language: savedLanguage });
    }
  } catch {
    // Keep English as the default when device storage is unavailable.
  }
};
