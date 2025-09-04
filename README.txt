
MoviePickr — Online PWA (GitHub Pages)
======================================

1) Развёртывание на GitHub Pages:
 - Создай репозиторий на GitHub (public).
 - Залей содержимое папки (включая index.html) в корень репозитория.
 - Settings -> Pages -> Branch: main, Folder: root -> Save.
 - После публикации сайт будет доступен по https://<username>.github.io/<repo>/

2) Настройка TMDB:
 - Получи API Key на https://www.themoviedb.org (v3).
 - Открой сайт и нажми ⚙️ -> вставь TMDB API Key.

3) Опциональная настройка Firebase (синхронизация):
 - Создай проект в Firebase и Web App. Скопируй конфиг (apiKey, authDomain, projectId...).
 - Вставь JSON-конфиг в поле "Firebase config" в настройках приложения.
 - Создай Firestore Database (можно в тестовом режиме пока).

4) Особенности и безопасность:
 - TMDB key хранится в localStorage. Для публичного релиза проксируй запросы через backend.
 - Firestore rules: настрой так, чтобы пользователь мог читать/писать только свои данные.

5) Что дальше я могу сделать:
 - Добавить Google Sign-In (OAuth), настроить правила Firestore.
 - Интегрировать TMDB "where to watch" с country mapping и кэшированием.
 - Подключить серверный прокси для TMDB и хранить ключ безопасно.
