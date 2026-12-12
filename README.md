# Мой планировщик — GitHub Pages + Supabase

В `app.js` уже прописаны Project URL и Publishable key. Publishable key предназначен для браузерного приложения. **Не добавляй Secret key или service_role key в сайт и не присылай их.**

## 1. Создать таблицы
1. Открой проект Supabase → SQL Editor → New query.
2. Скопируй весь `schema.sql` и нажми Run.
3. Таблицы создаются с Row Level Security: пользователь видит и меняет только свои записи.

## 2. Настроить Google-вход
1. Supabase → Authentication → Providers → Google → включи провайдер.
2. Открой Google Cloud Console: https://console.cloud.google.com/apis/credentials
3. Создай OAuth Client ID типа Web application.
4. В Authorized redirect URIs добавь Callback URL, который Supabase показывает в настройках Google provider.
5. Скопируй Google Client ID и Client Secret в Supabase Google provider и сохрани. Не вставляй Client Secret в файлы сайта.
6. Supabase → Authentication → URL Configuration:
   - Site URL: адрес опубликованного GitHub Pages сайта.
   - Redirect URLs: добавь точный URL, например `https://USERNAME.github.io/lavender-planner/`.
   - Для локального теста можно добавить `http://localhost:8000/`.

## 3. Опубликовать на GitHub Pages
1. Создай GitHub repository `lavender-planner`.
2. Загрузи все файлы архива в корень репозитория.
3. Settings → Pages → Build and deployment → Deploy from a branch.
4. Выбери `main` и `/ (root)`, нажми Save.
5. Дождись URL вида `https://USERNAME.github.io/lavender-planner/`.
6. Добавь этот адрес в Supabase Authentication → URL Configuration и укажи как Site URL.

## 4. iPhone
Открой сайт в Safari → Поделиться → На экран «Домой» → Добавить.

## Важно
- Вход на обоих устройствах должен быть через один Google-аккаунт.
- Синхронизируются задачи, предметы, заметки и учебные сессии.
- Таймер считает время, пока страница открыта; напоминания в этой версии срабатывают только в открытой вкладке, а не как гарантированные фоновые push-уведомления.
- Для синхронизации нужен интернет. Service worker кэширует оболочку сайта, но не облачные данные.
