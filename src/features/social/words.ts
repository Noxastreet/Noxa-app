import { useLanguage } from '@/src/i18n/language';

const words = {
  en: {
    invite: 'Join my drive in NOXA', inviteHint: 'Only the invited account can join. Send this link in WhatsApp or Telegram, or copy it for an Instagram DM.',
    link: 'Copy link', copied: 'Link copied', share: 'Share', close: 'Close', failed: 'Could not share. Please try again.',
    sticker: 'Vehicle QR sticker', print: 'Share sticker · PNG', publicOnly: 'A QR sticker is available for public vehicles. You can change visibility in the vehicle editor.',
    stickerHint: 'Scan to view the vehicle in NOXA. Making it private stops others opening the profile. Test your print before applying it.',
    story: 'Drive Story', storyAction: 'Share Story', planned: 'Planned distance', crew: 'Participants',
    crop: 'Hide ends', more: 'Middle only', hidden: 'No route', privacy: 'Only the route shape and group size are shown. A familiar route may be recognisable.',
    noPath: 'No route is shown. Names and addresses stay private.', show: 'View Story', hide: 'Hide a section', restore: 'Restore section',
    near: 'Near you', city: 'In your city', today: 'Today', unit: 'km', live: 'Now', studio: 'Explore photo', zoom: 'Zoom', reset: 'Reset',
    drag: 'Drag to explore the photo. Tap to zoom.', preview: 'Preview city', missing: 'City not found. Check the name or continue without a preview.',
  },
  ru: {
    invite: 'Поехали вместе в NOXA', inviteHint: 'Вступить сможет только приглашённый аккаунт. Отправь ссылку в WhatsApp или Telegram либо скопируй для личных сообщений Instagram.',
    link: 'Скопировать ссылку', copied: 'Ссылка скопирована', share: 'Поделиться', close: 'Закрыть', failed: 'Не удалось поделиться. Попробуй ещё раз.',
    sticker: 'QR для наклейки', print: 'Поделиться наклейкой · PNG', publicOnly: 'QR доступен для публичных машин. Видимость можно изменить в редакторе транспорта.',
    stickerHint: 'Код открывает машину в NOXA. Если скрыть профиль машины, другие его не увидят. Проверь код на бумаге до печати наклейки.',
    story: 'История поездки', storyAction: 'Поделиться в Stories', planned: 'Длина маршрута по плану', crew: 'Участники',
    crop: 'Без краёв', more: 'Середина', hidden: 'Без пути', privacy: 'Видны только контур маршрута и число участников. Знакомые места можно узнать по форме пути.',
    noPath: 'Маршрут скрыт. Имена и адреса не попадут в историю.', show: 'Смотреть историю', hide: 'Скрыть участок', restore: 'Вернуть участок',
    near: 'Рядом с тобой', city: 'В твоём городе', today: 'Сегодня', unit: 'км', live: 'Сейчас', studio: 'Рассмотреть фото', zoom: 'Приблизить', reset: 'Сбросить',
    drag: 'Перетаскивай фото. Коснись для приближения.', preview: 'Посмотреть город', missing: 'Город не найден. Проверь название или продолжи без просмотра.',
  },
  el: {
    invite: 'Πάμε μαζί με το NOXA', inviteHint: 'Μόνο ο προσκεκλημένος λογαριασμός μπορεί να μπει. Στείλε τον σύνδεσμο σε WhatsApp ή Telegram ή αντίγραψέ τον για μήνυμα στο Instagram.',
    link: 'Αντιγραφή συνδέσμου', copied: 'Αντιγράφηκε', share: 'Κοινοποίηση', close: 'Κλείσιμο', failed: 'Η κοινοποίηση απέτυχε. Δοκίμασε ξανά.',
    sticker: 'Αυτοκόλλητο QR', print: 'Κοινοποίηση QR · PNG', publicOnly: 'Το QR είναι διαθέσιμο για δημόσια οχήματα. Άλλαξε την ορατότητα από την επεξεργασία οχήματος.',
    stickerHint: 'Το QR ανοίγει το όχημα στο NOXA. Αν το κάνεις ιδιωτικό, οι άλλοι δεν θα το βλέπουν. Δοκίμασέ το πριν την εκτύπωση.',
    story: 'Ιστορία διαδρομής', storyAction: 'Κοινοποίηση Story', planned: 'Σχεδιασμένη απόσταση', crew: 'Συμμετέχοντες',
    crop: 'Χωρίς άκρα', more: 'Κέντρο', hidden: 'Απόκρυψη', privacy: 'Φαίνονται μόνο το σχήμα της διαδρομής και το μέγεθος της ομάδας. Μια γνώριμη διαδρομή μπορεί να αναγνωριστεί.',
    noPath: 'Η διαδρομή, τα ονόματα και οι διευθύνσεις μένουν κρυφά.', show: 'Δες την ιστορία', hide: 'Κρύψε τμήμα', restore: 'Εμφάνιση τμήματος',
    near: 'Κοντά σου', city: 'Στην πόλη σου', today: 'Σήμερα', unit: 'χλμ.', live: 'Τώρα', studio: 'Προβολή φωτογραφίας', zoom: 'Μεγέθυνση', reset: 'Επαναφορά',
    drag: 'Σύρε τη φωτογραφία. Πάτησε για μεγέθυνση.', preview: 'Προβολή πόλης', missing: 'Δεν βρέθηκε πόλη. Έλεγξε το όνομα ή συνέχισε χωρίς προεπισκόπηση.',
  },
};
export function useSocialWords() {
  return words[useLanguage().language];
}
