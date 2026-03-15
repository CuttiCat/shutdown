# Структура @moontalk/shutdown

> Организация файлов и директорий библиотеки graceful shutdown для Node.js

## Содержание

- [Обзор](#обзор)
- [Корневая директория](#корневая-директория)
- [Конфигурация](#конфигурация)

## Обзор

`@moontalk/shutdown` — standalone-библиотека для регистрации graceful shutdown обработчиков в Node.js. Регистрирует обработчики сигналов (SIGINT, SIGTERM, SIGHUP), необработанных исключений и промисов. Собирается в ESM-модуль через tsdown. Исходники в `lib/`, тесты в `tests/`, артефакты — в `dist/`.

## Корневая директория

```txt
shutdown/
├── lib/                     # Исходный код библиотеки
│   ├── constants.ts         # Значения по умолчанию
│   ├── types.ts             # Типы и интерфейсы
│   ├── functions.ts         # registerShutdown
│   └── index.ts             # Точка входа
├── tests/                   # Тесты
├── documents/               # Документация (SCRIPTS.md, STYLE_GUIDE.md, STRUCTURE.md)
├── dist/                    # Артефакты сборки (генерируется)
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.json
├── tsconfig.build.json
├── tsdown.config.ts
├── biome.json
├── gitflic-ci.yaml
├── .editorconfig
├── .gitignore
├── .cursorignore
├── .gitattributes
├── .npmrc
├── LICENSE.txt
└── README.md
```

## Конфигурация

- **tsconfig.json** — конфигурация TypeScript (включает `lib/` и `tests/`)
- **tsconfig.build.json** — расширяет tsconfig, только `lib/` для сборки
- **tsdown.config.ts** — сборка из `lib/index.ts` в `dist/`, ESM + d.ts, platform: node
- **biome.json** — форматирование и линтинг
