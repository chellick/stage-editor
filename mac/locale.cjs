'use strict'
// Language follows the editor, including a change made without relaunching the app.
let current='en'
const ru={
 'Theme':'Тема','Dark':'Тёмная','Light':'Светлая','Use System Setting':'Как в системе',
 'Check spelling…':'Проверить орфографию…',
 'Replace fonts…':'Заменить шрифты…','LaTeX formula…':'Формула LaTeX…','QR code…':'QR-код…','Vectorize image…':'Векторизовать изображение…',
 'SVG patterns…':'Узоры SVG…','Mesh gradient…':'Сетчатый градиент…',
 'Libraries':'Библиотеки','Components and styles':'Компоненты и стили','Manage libraries…':'Управление библиотеками…',
 'Publish on this Mac…':'Опубликовать на этом Mac…','Template style library…':'Библиотека стилей слайдов…',
 'Settings…':'Настройки…','Fonts…':'Шрифты…','File':'Файл','New slide deck':'Новая презентация','New design file':'Новый дизайн','Design':'Дизайн','Add screen…':'Добавить экран…','Prototype':'Прототип','Preview prototype':'Просмотр прототипа','Preview components':'Просмотр компонентов','Export selection as PNG…':'Экспорт выделения в PNG…','Export prototype…':'Экспорт прототипа…','Open…':'Открыть…',
 'Join a document…':'Подключиться к документу…','Save':'Сохранить','Save as…':'Сохранить как…',
 'Save to version history…':'Сохранить версию…','Show version history':'История версий',
 'Check presentation…':'Проверить презентацию…',
 'Export PDF…':'Экспорт в PDF…','Export PowerPoint…':'Экспорт в PowerPoint…',
 'Export interactive HTML…':'Интерактивная презентация в HTML…','Export video…':'Экспорт видео…',
 'Export slides as PNG…':'Экспорт слайдов в PNG…','Close tab':'Закрыть вкладку',
 'Edit':'Правка','Undo':'Отменить','Redo':'Повторить','Find…':'Найти…','View':'Вид',
 'Cut':'Вырезать','Copy':'Скопировать','Paste':'Вставить','Paste and Match Style':'Вставить и согласовать стиль','Select All':'Выбрать всё',
 'Slide view':'По одному слайду','Grid view':'Сетка слайдов','Design mode':'Режим дизайна',
 'Zoom to fit':'Вписать в окно','Zoom in':'Увеличить','Zoom out':'Уменьшить','Slide':'Слайд',
 'Edit together…':'Совместное редактирование…','New blank slide':'Новый пустой слайд','Choose layout…':'Выбрать макет…',
 'Place image…':'Вставить изображение…','Place video or audio…':'Вставить видео или аудио…',
 'Insert chart…':'Вставить диаграмму…','Insert table…':'Вставить таблицу…',
 'Present':'Начать показ','Present from start':'Показ с начала','Present with notes':'Показ с заметками',
 'Rehearse timings':'Репетиция с таймером','Plugins':'Плагины','Manage plugins…':'Управление плагинами…',
 'Run last plugin':'Повторить последний плагин','Help':'Справка','Keyboard shortcuts':'Сочетания клавиш',
 'Open example deck':'Открыть пример','Stage guide':'Руководство по Stage','Actions…':'Действия…',
 'Stage — Presenter':'Stage — Докладчик','Unable to open the document':'Не удалось открыть документ',
 'The editor stopped responding.':'Редактор перестал отвечать.','Reopen the editor to check local recovery copies.':'Снова откройте Stage для доступа к локальным копиям.',
 'Reopen':'Открыть снова','Close':'Закрыть','Unable to start Stage':'Не удалось запустить Stage',
 'Unsupported document.':'Неподдерживаемый тип документа.','Select a file up to 1 GB.':'Выберите файл размером до 1 ГБ.',
 'The file changed on disk while opening it. Try opening the file again.':'Файл на диске изменился во время чтения. Откройте его ещё раз.',
 'This read has expired. Open the document again.':'Время чтения истекло. Откройте документ ещё раз.',
 'Could not read the entire document.':'Не удалось прочитать весь файл.',
 'File is no longer in Open Recent.':'Файл исчез из списка недавних.',
 'Open a local copy':'Открыть локальную копию','Choose a file type.':'Выберите тип файла.',
 'Choose a regular file, not a link or folder.':'Выберите обычный файл.',
 'Please use Save As to choose the file again.':'Выберите файл ещё раз через «Сохранить как».',
 'Unsupported action.':'Действие недоступно.',
 'Invalid save chunk.':'Ошибка при записи части файла.',
 'This file changed on disk. Save As to keep both copies.':'Файл на диске изменился. Нажмите «Сохранить как», чтобы оставить обе копии.',
 'Presentations and designs':'Презентации и макеты',
 'Documents':'Документы','Slide decks':'Презентации','Open Recent':'Недавние документы','Clear Menu':'Очистить меню',
 'Window':'Окно','Hide UI':'Скрыть интерфейс','Minimize UI':'Свернуть панели',
 'Chat with Codex':'Чат с Codex','Local assistant…':'Локальный помощник…','Edit text…':'Изменить текст…','Import PDF pages…':'Импортировать страницы PDF…',
 'Import outline…':'Презентация из текста…','Select a file to insert':'Выберите файл для вставки'
}
function setLocale(value){current=typeof value==='string'&&value.toLowerCase().startsWith('ru')?'ru':'en'}
function language(){return current}
function tr(label){return current==='ru'&&Object.hasOwn(ru,label)?ru[label]:label}
module.exports={setLocale,language,tr}
