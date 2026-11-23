# Работа со StudyQuest

- Общайся с владельцем проекта на русском. Используй английские имена в коде и технических идентификаторах.
- Выполняй согласованный этап. Перед крупной задачей предложи краткий план, после изменений запусти доступные проверки и укажи их результат.
- Сохраняй существующие рабочие сценарии. Обновляй документацию вместе с изменениями поведения и указывай фактическое состояние.
- Используй строгий TypeScript. Держи интерфейс, учебную логику, доступ к данным и AI раздельно. Проверяй данные на границах.
- Считай PDF и ответы модели недоверенными данными. Храни секреты на сервере, защищай данные политиками RLS, исключай тексты лекций и секреты из логов.
- Платные AI-запросы, production-развёртывание и разрушительные операции с базой требуют согласия владельца.
- Перед изменениями проверь состояние Git, если репозиторий настроен. Сохраняй чужие изменения. После важных изменений проверь результат, сделай коммит с понятным сообщением и отправь его в настроенный GitHub-репозиторий. К важным изменениям относятся завершённые этапы, рабочие функции и существенные правки архитектуры. Если push заблокирован, сообщи причину и укажи локальный коммит.
- Текущий этап — дизайн-система и экраны предметов на демонстрационных данных. Следующие функции реализуй по команде владельца. AI-генерацию вопросов подключай после проверки прототипа и выбора провайдера.
- Используй pnpm. После изменений кода запускай pnpm lint, pnpm typecheck и pnpm build.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
