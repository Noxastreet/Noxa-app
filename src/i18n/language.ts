import 'expo-sqlite/localStorage/install';
import { useSyncExternalStore } from 'react';

export const languages = [
  { code: 'en', name: 'English' },
  { code: 'ru', name: 'Русский' },
  { code: 'el', name: 'Ελληνικά' },
] as const;
export type Language = (typeof languages)[number]['code'];
const storageKey = 'noxa.language.v1';
export const translations = {
  "Go back": {
    "ru": "Назад",
    "el": "Πίσω"
  },
  "SETTINGS": {
    "ru": "НАСТРОЙКИ",
    "el": "ΡΥΘΜΙΣΕΙΣ"
  },
  "Account, privacy and app controls": {
    "ru": "Аккаунт, приватность и приложение",
    "el": "Λογαριασμός, απόρρητο και εφαρμογή"
  },
  "Complete your profile": {
    "ru": "Заполните профиль",
    "el": "Συμπληρώστε το προφίλ σας"
  },
  "Account settings could not be loaded.": {
    "ru": "Не удалось загрузить настройки аккаунта.",
    "el": "Δεν ήταν δυνατή η φόρτωση των ρυθμίσεων λογαριασμού."
  },
  "Sign out paused": {
    "ru": "Выход приостановлен",
    "el": "Η αποσύνδεση διακόπηκε"
  },
  "NOXA could not clear your current Group Drive location. Check your connection and try again.": {
    "ru": "NOXA не удалось очистить данные о вашем местоположении в групповой поездке. Проверьте подключение и повторите попытку.",
    "el": "Το NOXA δεν μπόρεσε να διαγράψει την τρέχουσα τοποθεσία σας στην ομαδική διαδρομή. Ελέγξτε τη σύνδεσή σας και δοκιμάστε ξανά."
  },
  "Sign out failed": {
    "ru": "Не удалось выйти",
    "el": "Η αποσύνδεση απέτυχε"
  },
  "Please try again.": {
    "ru": "Попробуйте ещё раз.",
    "el": "Δοκιμάστε ξανά."
  },
  "Sign out of NOXA?": {
    "ru": "Выйти из NOXA?",
    "el": "Αποσύνδεση από το NOXA;"
  },
  "You will need to sign in again on this device.": {
    "ru": "На этом устройстве потребуется снова войти в аккаунт.",
    "el": "Θα χρειαστεί να συνδεθείτε ξανά σε αυτή τη συσκευή."
  },
  "Cancel": {
    "ru": "Отмена",
    "el": "Ακύρωση"
  },
  "Sign Out": {
    "ru": "Выйти",
    "el": "Αποσύνδεση"
  },
  "NOXA Support": {
    "ru": "Поддержка NOXA",
    "el": "Υποστήριξη NOXA"
  },
  "Email unavailable": {
    "ru": "Почта недоступна",
    "el": "Το email δεν είναι διαθέσιμο"
  },
  "Contact us at {email}.": {
    "ru": "Напишите нам на {email}.",
    "el": "Επικοινωνήστε μαζί μας στο {email}."
  },
  "NOXA Guest": {
    "ru": "Гость NOXA",
    "el": "Επισκέπτης NOXA"
  },
  "Loading account…": {
    "ru": "Загрузка аккаунта…",
    "el": "Φόρτωση λογαριασμού…"
  },
  "Sign in to manage your account": {
    "ru": "Войдите, чтобы управлять аккаунтом",
    "el": "Συνδεθείτε για να διαχειριστείτε τον λογαριασμό σας"
  },
  "Tap to retry.": {
    "ru": "Нажмите, чтобы повторить.",
    "el": "Πατήστε για επανάληψη."
  },
  "ACCOUNT": {
    "ru": "АККАУНТ",
    "el": "ΛΟΓΑΡΙΑΣΜΟΣ"
  },
  "Your public identity and Garage": {
    "ru": "Ваш публичный профиль и гараж",
    "el": "Το δημόσιο προφίλ και το γκαράζ σας"
  },
  "Name, username, bio, city and photo": {
    "ru": "Имя, никнейм, описание, город и фото",
    "el": "Όνομα, όνομα χρήστη, βιογραφικό, πόλη και φωτογραφία"
  },
  "Edit Profile": {
    "ru": "Редактировать профиль",
    "el": "Επεξεργασία προφίλ"
  },
  "Cars and motorcycles connected to your identity": {
    "ru": "Ваши автомобили и мотоциклы",
    "el": "Τα αυτοκίνητα και οι μοτοσικλέτες σας"
  },
  "Garage": {
    "ru": "Гараж",
    "el": "Γκαράζ"
  },
  "PRIVACY & SAFETY": {
    "ru": "ПРИВАТНОСТЬ И БЕЗОПАСНОСТЬ",
    "el": "ΑΠΟΡΡΗΤΟ ΚΑΙ ΑΣΦΑΛΕΙΑ"
  },
  "Visibility, moderation and legal controls": {
    "ru": "Видимость, модерация и правовые настройки",
    "el": "Ορατότητα, εποπτεία και νομικές ρυθμίσεις"
  },
  "Real Crew, Event and community activity": {
    "ru": "Активность команд, событий и сообщества",
    "el": "Δραστηριότητα ομάδων, εκδηλώσεων και κοινότητας"
  },
  "Notifications": {
    "ru": "Уведомления",
    "el": "Ειδοποιήσεις"
  },
  "People hidden from your NOXA experience": {
    "ru": "Пользователи, которых вы заблокировали",
    "el": "Χρήστες που έχετε αποκλείσει"
  },
  "Blocked Users": {
    "ru": "Заблокированные пользователи",
    "el": "Αποκλεισμένοι χρήστες"
  },
  "How NOXA handles your data": {
    "ru": "Как NOXA обрабатывает ваши данные",
    "el": "Πώς το NOXA διαχειρίζεται τα δεδομένα σας"
  },
  "Privacy Policy": {
    "ru": "Политика конфиденциальности",
    "el": "Πολιτική απορρήτου"
  },
  "Rules for using NOXA": {
    "ru": "Правила использования NOXA",
    "el": "Κανόνες χρήσης του NOXA"
  },
  "Terms of Service": {
    "ru": "Условия использования",
    "el": "Όροι χρήσης"
  },
  "APP & SUPPORT": {
    "ru": "ПРИЛОЖЕНИЕ И ПОДДЕРЖКА",
    "el": "ΕΦΑΡΜΟΓΗ ΚΑΙ ΥΠΟΣΤΗΡΙΞΗ"
  },
  "Help, introduction and app information": {
    "ru": "Помощь, знакомство с приложением и информация",
    "el": "Βοήθεια, εισαγωγή και πληροφορίες εφαρμογής"
  },
  "Review the NOXA introduction": {
    "ru": "Посмотреть введение в NOXA",
    "el": "Δείτε ξανά την εισαγωγή στο NOXA"
  },
  "Replay Onboarding": {
    "ru": "Повторить знакомство",
    "el": "Επανάληψη εισαγωγής"
  },
  "Contact NOXA": {
    "ru": "Связаться с NOXA",
    "el": "Επικοινωνία με το NOXA"
  },
  "App Version": {
    "ru": "Версия приложения",
    "el": "Έκδοση εφαρμογής"
  },
  "SESSION": {
    "ru": "СЕАНС",
    "el": "ΣΥΝΔΕΣΗ"
  },
  "Signing Out…": {
    "ru": "Выход…",
    "el": "Αποσύνδεση…"
  },
  "SIGN IN TO NOXA": {
    "ru": "ВОЙТИ В NOXA",
    "el": "ΣΥΝΔΕΣΗ ΣΤΟ NOXA"
  },
  "ACCOUNT DELETION": {
    "ru": "УДАЛЕНИЕ АККАУНТА",
    "el": "ΔΙΑΓΡΑΦΗ ΛΟΓΑΡΙΑΣΜΟΥ"
  },
  "Permanently remove your NOXA account and associated data. Identity verification is required before deletion.": {
    "ru": "Безвозвратно удалить аккаунт NOXA и связанные данные. Перед удалением потребуется подтверждение личности.",
    "el": "Διαγράψτε οριστικά τον λογαριασμό NOXA και τα σχετικά δεδομένα. Πριν από τη διαγραφή απαιτείται επαλήθευση ταυτότητας."
  },
  "DELETE ACCOUNT": {
    "ru": "УДАЛИТЬ АККАУНТ",
    "el": "ΔΙΑΓΡΑΦΗ ΛΟΓΑΡΙΑΣΜΟΥ"
  },
  "LANGUAGE": {
    "ru": "ЯЗЫК",
    "el": "ΓΛΩΣΣΑ"
  },
  "Choose the language of NOXA": {
    "ru": "Выберите язык NOXA",
    "el": "Επιλέξτε τη γλώσσα του NOXA"
  },
  "Map": {
    "ru": "Карта",
    "el": "Χάρτης"
  },
  "Crew": {
    "ru": "Команды",
    "el": "Ομάδες"
  },
  "Events": {
    "ru": "События",
    "el": "Εκδηλ."
  },
  "Profile": {
    "ru": "Профиль",
    "el": "Προφίλ"
  }
} as const;
export type TranslationKey = keyof typeof translations;

function readLanguage(): Language {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === 'en' || saved === 'ru' || saved === 'el') return saved;
  } catch { /* Default to English if storage is unavailable. */ }
  return 'en';
}

let language: Language = readLanguage();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function getLanguage() { return language; }
function getServerLanguage(): Language { return 'en'; }
export function setLanguage(next: Language) {
  if (next === language) return;
  language = next;
  try { localStorage.setItem(storageKey, next); } catch { /* Session-only fallback. */ }
  listeners.forEach(listener => listener());
}
export function translate(key: TranslationKey, locale: Language, values?: Record<string, string>) {
  const message = locale === 'en' ? key : translations[key][locale] ?? key;
  return message.replace(/\{(\w+)\}/g, (match, name: string) => values?.[name] ?? match);
}
export function useLanguage() {
  const current = useSyncExternalStore(subscribe, getLanguage, getServerLanguage);
  return {
    language: current,
    setLanguage,
    t: (key: TranslationKey, values?: Record<string, string>) => translate(key, current, values),
  };
}
