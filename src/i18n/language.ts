import 'expo-sqlite/localStorage/install';
import { useCallback, useSyncExternalStore } from 'react';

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
  },
  "Quick Connect": {
    "ru": "Быстрое подключение",
    "el": "Γρήγορη σύνδεση"
  },
  "Show or scan a one-time code to add a driver": {
    "ru": "Показать или сканировать одноразовый код водителя",
    "el": "Εμφάνιση ή σάρωση κωδικού μίας χρήσης για προσθήκη οδηγού"
  },
  "Profile settings": {
    "ru": "Настройки профиля",
    "el": "Ρυθμίσεις προφίλ"
  },
  "PROFILE": {
    "ru": "ПРОФИЛЬ",
    "el": "ΠΡΟΦΙΛ"
  },
  "NOXA Driver": {
    "ru": "Водитель NOXA",
    "el": "Οδηγός NOXA"
  },
  "Add username": {
    "ru": "Добавить никнейм",
    "el": "Προσθήκη ονόματος χρήστη"
  },
  "Tell the community about yourself.": {
    "ru": "Расскажите сообществу о себе.",
    "el": "Μιλήστε στην κοινότητα για εσάς."
  },
  "Loading profile…": {
    "ru": "Загрузка профиля…",
    "el": "Φόρτωση προφίλ…"
  },
  "EDIT PROFILE": {
    "ru": "РЕДАКТИРОВАТЬ ПРОФИЛЬ",
    "el": "ΕΠΕΞΕΡΓΑΣΙΑ ΠΡΟΦΙΛ"
  },
  "RETRY": {
    "ru": "ПОВТОРИТЬ",
    "el": "ΕΠΑΝΑΛΗΨΗ"
  },
  "YOUR GARAGE": {
    "ru": "ВАШ ГАРАЖ",
    "el": "ΤΟ ΓΚΑΡΑΖ ΣΑΣ"
  },
  "Add your first vehicle": {
    "ru": "Добавьте первый транспорт",
    "el": "Προσθέστε το πρώτο σας όχημα"
  },
  "Make your automotive identity visible in NOXA.": {
    "ru": "Покажите свой автомобильный стиль в NOXA.",
    "el": "Αναδείξτε την αυτοκινητική σας ταυτότητα στο NOXA."
  },
  "MOTORCYCLE": {
    "ru": "МОТОЦИКЛ",
    "el": "ΜΟΤΟΣΙΚΛΕΤΑ"
  },
  "CAR": {
    "ru": "АВТОМОБИЛЬ",
    "el": "ΑΥΤΟΚΙΝΗΤΟ"
  },
  "PRIMARY": {
    "ru": "ОСНОВНОЙ",
    "el": "ΚΥΡΙΟ"
  },
  "1 VEHICLE": {
    "ru": "1 ТРАНСПОРТ",
    "el": "1 ΟΧΗΜΑ"
  },
  "Vehicle": {
    "ru": "Транспорт",
    "el": "Όχημα"
  },
  "VIEW ALL": {
    "ru": "СМОТРЕТЬ ВСЕ",
    "el": "ΠΡΟΒΟΛΗ ΟΛΩΝ"
  },
  "NO PHOTO": {
    "ru": "НЕТ ФОТО",
    "el": "ΧΩΡΙΣ ΦΩΤΟΓΡΑΦΙΑ"
  },
  "COMMUNITY": {
    "ru": "СООБЩЕСТВО",
    "el": "ΚΟΙΝΟΤΗΤΑ"
  },
  "Followers": {
    "ru": "Подписчики",
    "el": "Ακόλουθοι"
  },
  "Following": {
    "ru": "Подписки",
    "el": "Ακολουθείτε"
  },
  "MOMENTS": {
    "ru": "МОМЕНТЫ",
    "el": "ΣΤΙΓΜΕΣ"
  },
  "Create post": {
    "ru": "Создать публикацию",
    "el": "Δημιουργία δημοσίευσης"
  },
  "Open post": {
    "ru": "Открыть публикацию",
    "el": "Άνοιγμα δημοσίευσης"
  },
  "Loading moments…": {
    "ru": "Загрузка моментов…",
    "el": "Φόρτωση στιγμών…"
  },
  "Share a photo when you want to.": {
    "ru": "Поделитесь фотографией, когда захотите.",
    "el": "Μοιραστείτε μια φωτογραφία όποτε θέλετε."
  },
  "Settings": {
    "ru": "Настройки",
    "el": "Ρυθμίσεις"
  },
  "Logging out…": {
    "ru": "Выход…",
    "el": "Αποσύνδεση…"
  },
  "Log Out": {
    "ru": "Выйти",
    "el": "Αποσύνδεση"
  },
  "Sign in to load profile.": {
    "ru": "Войдите, чтобы загрузить профиль.",
    "el": "Συνδεθείτε για να φορτώσετε το προφίλ."
  },
  "Unable to load profile.": {
    "ru": "Не удалось загрузить профиль.",
    "el": "Αδυναμία φόρτωσης προφίλ."
  },
  "Profile loaded, but moments are unavailable.": {
    "ru": "Профиль загружен, но моменты недоступны.",
    "el": "Το προφίλ φορτώθηκε, αλλά οι στιγμές δεν είναι διαθέσιμες."
  },
  "Logout paused": {
    "ru": "Выход приостановлен",
    "el": "Η αποσύνδεση διακόπηκε"
  },
  "Logout failed": {
    "ru": "Не удалось выйти",
    "el": "Η αποσύνδεση απέτυχε"
  },
  "We couldn't log you out. Please try again.": {
    "ru": "Не удалось выйти. Попробуйте снова.",
    "el": "Δεν ήταν δυνατή η αποσύνδεση. Δοκιμάστε ξανά."
  },
  "Log out of NOXA?": {
    "ru": "Выйти из NOXA?",
    "el": "Αποσύνδεση από το NOXA;"
  },
  "PUBLIC": {
    "ru": "ПУБЛИЧНЫЙ",
    "el": "ΔΗΜΟΣΙΟ"
  },
  "PRIVATE": {
    "ru": "ПРИВАТНЫЙ",
    "el": "ΙΔΙΩΤΙΚΟ"
  },
  "Add build details anytime": {
    "ru": "Добавьте характеристики в любое время",
    "el": "Προσθέστε στοιχεία βελτίωσης όποτε θέλετε"
  },
  "Make primary": {
    "ru": "Сделать основным",
    "el": "Ορισμός ως κύριου"
  },
  "PRIMARY VEHICLE": {
    "ru": "ОСНОВНОЙ ТРАНСПОРТ",
    "el": "ΚΥΡΙΟ ΟΧΗΜΑ"
  },
  "Loading your garage…": {
    "ru": "Загрузка гаража…",
    "el": "Φόρτωση γκαράζ…"
  },
  "Garage unavailable": {
    "ru": "Гараж недоступен",
    "el": "Το γκαράζ δεν είναι διαθέσιμο"
  },
  "Your vehicles could not be loaded.": {
    "ru": "Не удалось загрузить ваш транспорт.",
    "el": "Δεν ήταν δυνατή η φόρτωση των οχημάτων σας."
  },
  "TRY AGAIN": {
    "ru": "ПОВТОРИТЬ",
    "el": "ΔΟΚΙΜΑΣΤΕ ΞΑΝΑ"
  },
  "Your garage is empty": {
    "ru": "Ваш гараж пуст",
    "el": "Το γκαράζ σας είναι άδειο"
  },
  "Add a car or motorcycle and start building your NOXA identity.": {
    "ru": "Добавьте автомобиль или мотоцикл и создайте свой профиль в NOXA.",
    "el": "Προσθέστε αυτοκίνητο ή μοτοσικλέτα και δημιουργήστε την ταυτότητά σας στο NOXA."
  },
  "ADD FIRST VEHICLE": {
    "ru": "ДОБАВИТЬ ТРАНСПОРТ",
    "el": "ΠΡΟΣΘΗΚΗ ΟΧΗΜΑΤΟΣ"
  },
  "Add Vehicle": {
    "ru": "Добавить транспорт",
    "el": "Προσθήκη οχήματος"
  },
  "ADD": {
    "ru": "ДОБАВИТЬ",
    "el": "ΠΡΟΣΘΗΚΗ"
  },
  "Loading vehicles…": {
    "ru": "Загрузка транспорта…",
    "el": "Φόρτωση οχημάτων…"
  },
  "GARAGE": {
    "ru": "ГАРАЖ",
    "el": "ΓΚΑΡΑΖ"
  },
  "Add another vehicle": {
    "ru": "Добавить транспорт",
    "el": "Προσθήκη άλλου οχήματος"
  },
  "Performance car at night": {
    "ru": "Спортивный автомобиль ночью",
    "el": "Σπορ αυτοκίνητο τη νύχτα"
  },
  "Premium Automotive Community": {
    "ru": "Премиальное автосообщество",
    "el": "Premium κοινότητα αυτοκίνησης"
  },
  "YOUR WORLD.": {
    "ru": "ТВОЙ МИР.",
    "el": "Ο ΚΟΣΜΟΣ ΣΟΥ."
  },
  "ON THE ROAD.": {
    "ru": "НА ДОРОГЕ.",
    "el": "ΣΤΟΝ ΔΡΟΜΟ."
  },
  "Connect with passionate drivers. Discover exclusive events. Join crews that match your drive.": {
    "ru": "Общайтесь с увлечёнными водителями. Открывайте новые события. Вступайте в команды по интересам.",
    "el": "Συνδεθείτε με παθιασμένους οδηγούς. Ανακαλύψτε ξεχωριστές εκδηλώσεις. Μπείτε σε ομάδες που σας ταιριάζουν."
  },
  "Create Account": {
    "ru": "Создать аккаунт",
    "el": "Δημιουργία λογαριασμού"
  },
  "Sign In": {
    "ru": "Войти",
    "el": "Σύνδεση"
  },
  "Sign Up": {
    "ru": "Регистрация",
    "el": "Εγγραφή"
  },
  "Don't have an account? ": {
    "ru": "Нет аккаунта? ",
    "el": "Δεν έχετε λογαριασμό; "
  },
  "Forgot password?": {
    "ru": "Забыли пароль?",
    "el": "Ξεχάσατε τον κωδικό;"
  },
  "Sign in to continue your journey.": {
    "ru": "Войдите, чтобы продолжить путешествие.",
    "el": "Συνδεθείτε για να συνεχίσετε το ταξίδι σας."
  },
  "Welcome back.": {
    "ru": "С возвращением.",
    "el": "Καλώς ήρθατε ξανά."
  },
  "Email": {
    "ru": "Электронная почта",
    "el": "Email"
  },
  "Password": {
    "ru": "Пароль",
    "el": "Κωδικός πρόσβασης"
  },
  "Incorrect email or password.": {
    "ru": "Неверная почта или пароль.",
    "el": "Λανθασμένο email ή κωδικός πρόσβασης."
  },
  "Confirm your email before signing in.": {
    "ru": "Подтвердите почту перед входом.",
    "el": "Επιβεβαιώστε το email σας πριν συνδεθείτε."
  },
  "Unable to connect. Check your internet connection.": {
    "ru": "Не удалось подключиться. Проверьте интернет.",
    "el": "Αδυναμία σύνδεσης. Ελέγξτε τη σύνδεσή σας στο διαδίκτυο."
  },
  "Unable to sign in. Please try again.": {
    "ru": "Не удалось войти. Попробуйте снова.",
    "el": "Αδυναμία σύνδεσης. Δοκιμάστε ξανά."
  },
  "Email is required.": {
    "ru": "Укажите электронную почту.",
    "el": "Το email είναι υποχρεωτικό."
  },
  "Enter a valid email address.": {
    "ru": "Введите действительный адрес почты.",
    "el": "Εισαγάγετε έγκυρη διεύθυνση email."
  },
  "Password is required.": {
    "ru": "Введите пароль.",
    "el": "Ο κωδικός είναι υποχρεωτικός."
  },
  "Password must be at least 8 characters.": {
    "ru": "Пароль должен содержать не менее 8 символов.",
    "el": "Ο κωδικός πρέπει να έχει τουλάχιστον 8 χαρακτήρες."
  },
  "Please wait before requesting another confirmation email.": {
    "ru": "Подождите перед повторной отправкой письма.",
    "el": "Περιμένετε πριν ζητήσετε νέο email επιβεβαίωσης."
  },
  "Unable to resend the confirmation email. Please try again.": {
    "ru": "Не удалось отправить письмо повторно. Попробуйте снова.",
    "el": "Αδυναμία επαναποστολής email επιβεβαίωσης. Δοκιμάστε ξανά."
  },
  "A new confirmation email was sent.": {
    "ru": "Новое письмо подтверждения отправлено.",
    "el": "Στάλθηκε νέο email επιβεβαίωσης."
  },
  "Unable to connect. Check your internet connection and try again.": {
    "ru": "Проверьте интернет и попробуйте снова.",
    "el": "Ελέγξτε τη σύνδεσή σας στο διαδίκτυο και δοκιμάστε ξανά."
  },
  "Resend confirmation email": {
    "ru": "Отправить письмо повторно",
    "el": "Επαναποστολή email επιβεβαίωσης"
  },
  "Resend in {seconds}s": {
    "ru": "Повтор через {seconds} с",
    "el": "Επαναποστολή σε {seconds} δ."
  },
  "Already confirmed or registered? ": {
    "ru": "Уже подтвердили почту или зарегистрировались? ",
    "el": "Έχετε ήδη επιβεβαιώσει ή εγγραφεί; "
  },
  "Already have an account? ": {
    "ru": "Уже есть аккаунт? ",
    "el": "Έχετε ήδη λογαριασμό; "
  },
  "If this is a new NOXA account, check {email} for a confirmation email.": {
    "ru": "Если это новый аккаунт NOXA, проверьте письмо на {email}.",
    "el": "Αν πρόκειται για νέο λογαριασμό NOXA, ελέγξτε το {email} για μήνυμα επιβεβαίωσης."
  },
  "Start your automotive journey today.": {
    "ru": "Начните своё автомобильное путешествие сегодня.",
    "el": "Ξεκινήστε σήμερα το ταξίδι σας στην αυτοκίνηση."
  },
  "Check your inbox.": {
    "ru": "Проверьте почту.",
    "el": "Ελέγξτε τα εισερχόμενά σας."
  },
  "Join NOXA.": {
    "ru": "Присоединяйтесь к NOXA.",
    "el": "Γίνετε μέλος του NOXA."
  },
  "Unable to request another confirmation email. Please try again.": {
    "ru": "Не удалось запросить новое письмо. Попробуйте снова.",
    "el": "Αδυναμία αίτησης νέου email επιβεβαίωσης. Δοκιμάστε ξανά."
  },
  "If this email is waiting for NOXA confirmation, a new message has been requested.": {
    "ru": "Если адрес ожидает подтверждения NOXA, запрошено новое письмо.",
    "el": "Αν το email αναμένει επιβεβαίωση NOXA, ζητήθηκε νέο μήνυμα."
  },
  "Confirm on this phone": {
    "ru": "Подтвердите на этом телефоне",
    "el": "Επιβεβαίωση σε αυτό το τηλέφωνο"
  },
  "For a new account, tap “Confirm email address” in the newest NOXA email. The link will return you to NOXA and open your account automatically.": {
    "ru": "Для нового аккаунта нажмите «Confirm email address» в последнем письме NOXA. Ссылка вернёт вас в приложение и автоматически откроет аккаунт.",
    "el": "Για νέο λογαριασμό, πατήστε «Confirm email address» στο πιο πρόσφατο email NOXA. Ο σύνδεσμος θα σας επιστρέψει στο NOXA και θα ανοίξει αυτόματα τον λογαριασμό σας."
  },
  "Display name is required.": {
    "ru": "Введите имя.",
    "el": "Το εμφανιζόμενο όνομα είναι υποχρεωτικό."
  },
  "Confirm your password.": {
    "ru": "Подтвердите пароль.",
    "el": "Επιβεβαιώστε τον κωδικό σας."
  },
  "Passwords must match.": {
    "ru": "Пароли должны совпадать.",
    "el": "Οι κωδικοί πρέπει να ταιριάζουν."
  },
  "Unable to create your account. Please try again.": {
    "ru": "Не удалось создать аккаунт. Попробуйте снова.",
    "el": "Αδυναμία δημιουργίας λογαριασμού. Δοκιμάστε ξανά."
  },
  "Full Name": {
    "ru": "Полное имя",
    "el": "Ονοματεπώνυμο"
  },
  "Confirm Password": {
    "ru": "Подтвердите пароль",
    "el": "Επιβεβαίωση κωδικού"
  },
  "By creating an account, you confirm you are at least 16 and agree to the NOXA": {
    "ru": "Создавая аккаунт, вы подтверждаете, что вам не менее 16 лет, и принимаете",
    "el": "Δημιουργώντας λογαριασμό, επιβεβαιώνετε ότι είστε τουλάχιστον 16 ετών και αποδέχεστε τους"
  },
  "and": {
    "ru": "и",
    "el": "και"
  },
  "By continuing you agree to our Terms of Service and Privacy Policy": {
    "ru": "Продолжая, вы соглашаетесь с условиями использования и политикой конфиденциальности.",
    "el": "Συνεχίζοντας, αποδέχεστε τους Όρους χρήσης και την Πολιτική απορρήτου μας."
  },
  "{count} vehicles": {
    "ru": "Транспорт: {count}",
    "el": "Οχήματα: {count}"
  },
  "{count} shared moments": {
    "ru": "Моменты: {count}",
    "el": "Στιγμές: {count}"
  },
  "{count} VEHICLES": {
    "ru": "ТРАНСПОРТ: {count}",
    "el": "ΟΧΗΜΑΤΑ: {count}"
  },
  "CAR MEET": {
    "ru": "АВТОВСТРЕЧА",
    "el": "ΣΥΝΑΝΤΗΣΗ ΑΥΤΟΚΙΝΗΤΩΝ"
  },
  "DRIVE": {
    "ru": "ПОЕЗДКА",
    "el": "ΔΙΑΔΡΟΜΗ"
  },
  "TRACK": {
    "ru": "ТРЕК",
    "el": "ΠΙΣΤΑ"
  },
  "DRIFT": {
    "ru": "ДРИФТ",
    "el": "DRIFT"
  },
  "DRAG": {
    "ru": "ДРЭГ",
    "el": "DRAG"
  },
  "RALLY": {
    "ru": "РАЛЛИ",
    "el": "ΡΑΛΙ"
  },
  "OFF-ROAD": {
    "ru": "БЕЗДОРОЖЬЕ",
    "el": "ΕΚΤΟΣ ΔΡΟΜΟΥ"
  },
  "SHOW": {
    "ru": "ВЫСТАВКА",
    "el": "ΕΚΘΕΣΗ"
  },
  "SOCIAL": {
    "ru": "ОБЩЕНИЕ",
    "el": "ΚΟΙΝΩΝΙΚΟ"
  },
  "EVENT": {
    "ru": "СОБЫТИЕ",
    "el": "ΕΚΔΗΛΩΣΗ"
  },
  "LIVE": {
    "ru": "СЕЙЧАС",
    "el": "ΣΕ ΕΞΕΛΙΞΗ"
  },
  "TODAY": {
    "ru": "СЕГОДНЯ",
    "el": "ΣΗΜΕΡΑ"
  },
  "SOON": {
    "ru": "СКОРО",
    "el": "ΣΥΝΤΟΜΑ"
  },
  "UPCOMING": {
    "ru": "ПРЕДСТОЯЩИЕ",
    "el": "ΠΡΟΣΕΧΩΣ"
  },
  "VIEW EVENT": {
    "ru": "СМОТРЕТЬ СОБЫТИЕ",
    "el": "ΠΡΟΒΟΛΗ ΕΚΔΗΛΩΣΗΣ"
  },
  "GOING ✓": {
    "ru": "УЧАСТВУЮ ✓",
    "el": "ΣΥΜΜΕΤΕΧΩ ✓"
  },
  "I'M GOING": {
    "ru": "Я ПОЙДУ",
    "el": "ΘΑ ΠΑΩ"
  },
  "Attendance unavailable": {
    "ru": "Данные об участии недоступны",
    "el": "Η συμμετοχή δεν είναι διαθέσιμη"
  },
  "Be the first driver going": {
    "ru": "Станьте первым участником",
    "el": "Γίνετε ο πρώτος συμμετέχων"
  },
  "CREW EVENT": {
    "ru": "СОБЫТИЕ КОМАНДЫ",
    "el": "ΕΚΔΗΛΩΣΗ ΟΜΑΔΑΣ"
  },
  "COMMUNITY EVENT": {
    "ru": "СОБЫТИЕ СООБЩЕСТВА",
    "el": "ΕΚΔΗΛΩΣΗ ΚΟΙΝΟΤΗΤΑΣ"
  },
  "THIS WEEK": {
    "ru": "НА ЭТОЙ НЕДЕЛЕ",
    "el": "ΑΥΤΗ ΤΗΝ ΕΒΔΟΜΑΔΑ"
  },
  "Upcoming events will appear here": {
    "ru": "Здесь появятся предстоящие события",
    "el": "Εδώ θα εμφανίζονται οι επερχόμενες εκδηλώσεις"
  },
  "Loading events…": {
    "ru": "Загрузка событий…",
    "el": "Φόρτωση εκδηλώσεων…"
  },
  "Events unavailable": {
    "ru": "События недоступны",
    "el": "Οι εκδηλώσεις δεν είναι διαθέσιμες"
  },
  "NOXA could not load the event feed.": {
    "ru": "Не удалось загрузить ленту событий.",
    "el": "Το NOXA δεν μπόρεσε να φορτώσει τις εκδηλώσεις."
  },
  "Nothing scheduled yet": {
    "ru": "Пока ничего не запланировано",
    "el": "Δεν έχει προγραμματιστεί κάτι ακόμη"
  },
  "Create the first event or Car Meet in your city.": {
    "ru": "Создайте первое событие или автовстречу в своём городе.",
    "el": "Δημιουργήστε την πρώτη εκδήλωση ή συνάντηση αυτοκινήτων στην πόλη σας."
  },
  "CREATE EVENT": {
    "ru": "СОЗДАТЬ СОБЫТИЕ",
    "el": "ΔΗΜΙΟΥΡΓΙΑ ΕΚΔΗΛΩΣΗΣ"
  },
  "UPCOMING & LIVE": {
    "ru": "ПРЕДСТОЯЩИЕ И ТЕКУЩИЕ",
    "el": "ΠΡΟΣΕΧΩΣ ΚΑΙ ΣΕ ΕΞΕΛΙΞΗ"
  },
  "MORE EVENTS": {
    "ru": "ДРУГИЕ СОБЫТИЯ",
    "el": "ΠΕΡΙΣΣΟΤΕΡΕΣ ΕΚΔΗΛΩΣΕΙΣ"
  },
  "Create event": {
    "ru": "Создать событие",
    "el": "Δημιουργία εκδήλωσης"
  },
  "CREATE": {
    "ru": "СОЗДАТЬ",
    "el": "ΔΗΜΙΟΥΡΓΙΑ"
  },
  "What is happening around you.": {
    "ru": "Что происходит рядом с вами.",
    "el": "Τι συμβαίνει γύρω σας."
  },
  "EVENTS": {
    "ru": "СОБЫТИЯ",
    "el": "ΕΚΔΗΛΩΣΕΙΣ"
  },
  "{count} going": {
    "ru": "Участников: {count}",
    "el": "Συμμετοχές: {count}"
  },
  "Events this week: {count}": {
    "ru": "Событий на неделе: {count}",
    "el": "Εκδηλώσεις αυτή την εβδομάδα: {count}"
  },
  "VIEW CREW": {
    "ru": "СМОТРЕТЬ КОМАНДУ",
    "el": "ΠΡΟΒΟΛΗ ΟΜΑΔΑΣ"
  },
  "OWNER": {
    "ru": "ВЛАДЕЛЕЦ",
    "el": "ΙΔΙΟΚΤΗΤΗΣ"
  },
  "JOINED": {
    "ru": "В КОМАНДЕ",
    "el": "ΜΕΛΟΣ"
  },
  "REQUESTED": {
    "ru": "ЗАПРОС ОТПРАВЛЕН",
    "el": "ΑΙΤΗΜΑ ΣΤΑΛΘΗΚΕ"
  },
  "INVITE ONLY": {
    "ru": "ПО ПРИГЛАШЕНИЮ",
    "el": "ΜΟΝΟ ΜΕ ΠΡΟΣΚΛΗΣΗ"
  },
  "REQUEST": {
    "ru": "ЗАПРОС",
    "el": "ΑΙΤΗΜΑ"
  },
  "JOIN": {
    "ru": "ВСТУПИТЬ",
    "el": "ΣΥΜΜΕΤΟΧΗ"
  },
  "Crew view": {
    "ru": "Вид команд",
    "el": "Προβολή ομάδων"
  },
  "YOUR CREWS": {
    "ru": "ВАШИ КОМАНДЫ",
    "el": "ΟΙ ΟΜΑΔΕΣ ΣΑΣ"
  },
  "DISCOVER": {
    "ru": "НАЙТИ",
    "el": "ΑΝΑΚΑΛΥΨΗ"
  },
  "YOUR CREW": {
    "ru": "ВАША КОМАНДА",
    "el": "Η ΟΜΑΔΑ ΣΑΣ"
  },
  "ORGANIZER": {
    "ru": "ОРГАНИЗАТОР",
    "el": "ΔΙΟΡΓΑΝΩΤΗΣ"
  },
  "YOURS": {
    "ru": "ВАША",
    "el": "ΔΙΚΗ ΣΑΣ"
  },
  "UPCOMING FROM YOUR CREW": {
    "ru": "СКОРО В ВАШЕЙ КОМАНДЕ",
    "el": "ΠΡΟΣΕΧΩΣ ΑΠΟ ΤΗΝ ΟΜΑΔΑ ΣΑΣ"
  },
  "Crew members are invited": {
    "ru": "Участники команды приглашены",
    "el": "Τα μέλη της ομάδας προσκαλούνται"
  },
  "Close": {
    "ru": "Закрыть",
    "el": "Κλείσιμο"
  },
  "CREATE CREW": {
    "ru": "СОЗДАТЬ КОМАНДУ",
    "el": "ΔΗΜΙΟΥΡΓΙΑ ΟΜΑΔΑΣ"
  },
  "CREW NAME": {
    "ru": "НАЗВАНИЕ КОМАНДЫ",
    "el": "ΟΝΟΜΑ ΟΜΑΔΑΣ"
  },
  "CITY": {
    "ru": "ГОРОД",
    "el": "ΠΟΛΗ"
  },
  "DESCRIPTION": {
    "ru": "ОПИСАНИЕ",
    "el": "ΠΕΡΙΓΡΑΦΗ"
  },
  "What brings your crew together?": {
    "ru": "Что объединяет вашу команду?",
    "el": "Τι ενώνει την ομάδα σας;"
  },
  "ACCESS": {
    "ru": "ДОСТУП",
    "el": "ΠΡΟΣΒΑΣΗ"
  },
  "JOIN POLICY": {
    "ru": "ПРАВИЛА ВСТУПЛЕНИЯ",
    "el": "ΠΟΛΙΤΙΚΗ ΕΓΓΡΑΦΗΣ"
  },
  "OPEN": {
    "ru": "ОТКРЫТО",
    "el": "ΑΝΟΙΧΤΗ"
  },
  "APPROVAL": {
    "ru": "ПО ОДОБРЕНИЮ",
    "el": "ΕΓΚΡΙΣΗ"
  },
  "INVITE": {
    "ru": "ПРИГЛАШЕНИЕ",
    "el": "ΠΡΟΣΚΛΗΣΗ"
  },
  "YOUR CITY": {
    "ru": "ВАШ ГОРОД",
    "el": "Η ΠΟΛΗ ΣΑΣ"
  },
  "Leave crew?": {
    "ru": "Покинуть команду?",
    "el": "Αποχώρηση από την ομάδα;"
  },
  "Leave": {
    "ru": "Покинуть",
    "el": "Αποχώρηση"
  },
  "Loading crews…": {
    "ru": "Загрузка команд…",
    "el": "Φόρτωση ομάδων…"
  },
  "No crews yet": {
    "ru": "Пока нет команд",
    "el": "Δεν υπάρχουν ομάδες ακόμη"
  },
  "No crews to discover yet": {
    "ru": "Пока нет доступных команд",
    "el": "Δεν υπάρχουν διαθέσιμες ομάδες ακόμη"
  },
  "Create a crew or discover a community that matches your road.": {
    "ru": "Создайте команду или найдите сообщество по интересам.",
    "el": "Δημιουργήστε ομάδα ή βρείτε μια κοινότητα που σας ταιριάζει."
  },
  "New public crews will appear here when drivers create them.": {
    "ru": "Здесь появятся новые публичные команды.",
    "el": "Εδώ θα εμφανίζονται νέες δημόσιες ομάδες."
  },
  "REFRESH": {
    "ru": "ОБНОВИТЬ",
    "el": "ΑΝΑΝΕΩΣΗ"
  },
  "MORE OF YOUR CREWS": {
    "ru": "ДРУГИЕ ВАШИ КОМАНДЫ",
    "el": "ΠΕΡΙΣΣΟΤΕΡΕΣ ΟΜΑΔΕΣ ΣΑΣ"
  },
  "ACTIVE NEAR YOU": {
    "ru": "АКТИВНЫЕ РЯДОМ",
    "el": "ΕΝΕΡΓΕΣ ΚΟΝΤΑ ΣΑΣ"
  },
  "YOUR COMMUNITY": {
    "ru": "ВАШЕ СООБЩЕСТВО",
    "el": "Η ΚΟΙΝΟΤΗΤΑ ΣΑΣ"
  },
  "Create crew": {
    "ru": "Создать команду",
    "el": "Δημιουργία ομάδας"
  },
  "Find your people. Drive together.": {
    "ru": "Найдите своих. Путешествуйте вместе.",
    "el": "Βρείτε τους ανθρώπους σας. Οδηγήστε μαζί."
  },
  "CREWS": {
    "ru": "КОМАНДЫ",
    "el": "ΟΜΑΔΕΣ"
  },
  "Hosted by {name}": {
    "ru": "Организатор: {name}",
    "el": "Διοργάνωση: {name}"
  },
  "Leave {name}?": {
    "ru": "Покинуть {name}?",
    "el": "Αποχώρηση από {name};"
  },
  "{count} members": {
    "ru": "Участников: {count}",
    "el": "Μέλη: {count}"
  },
  "NEXT:": {
    "ru": "ДАЛЕЕ:",
    "el": "ΕΠΟΜΕΝΟ:"
  },
  "{count} crews connected to your garage": {
    "ru": "Ваши команды: {count}",
    "el": "Οι ομάδες σας: {count}"
  },
  "{count} public crews to discover": {
    "ru": "Доступные команды: {count}",
    "el": "Διαθέσιμες ομάδες: {count}"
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
export function translate(key: string, locale: Language, values?: Record<string, string>) {
  const message = locale === 'en' ? key : translations[key as TranslationKey]?.[locale] ?? key;
  return message.replace(/\{(\w+)\}/g, (match, name: string) => values?.[name] ?? match);
}
export function useLanguage() {
  const current = useSyncExternalStore(subscribe, getLanguage, getServerLanguage);
  const t = useCallback((key: string, values?: Record<string, string>) => translate(key, current, values), [current]);
  return {
    language: current,
    setLanguage,
    t,
  };
}
