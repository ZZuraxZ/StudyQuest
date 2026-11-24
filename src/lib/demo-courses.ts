export type Topic = {
  id: string;
  title: string;
  description: string;
  pages: string;
  minutes: number;
  hasLesson?: boolean;
};
export type Course = {
  id: string;
  title: string;
  description: string;
  symbol: string;
  completedTopics: number;
  completedTopicIds?: string[];
  topics: Topic[];
};

export const demoCourses: Course[] = [
  {
    id: "programming",
    title: "Программирование",
    symbol: "{ }",
    completedTopics: 2,
    completedTopicIds: ["functions", "parameters"],
    description: "От первых функций до работы с файлами. Основы языка C++.",
    topics: [
      {
        id: "functions",
        title: "Функции",
        description: "Объявление, вызов и возвращаемое значение функции.",
        pages: "3–12",
        minutes: 8,
      },
      {
        id: "parameters",
        title: "Параметры функций",
        description: "Передача аргументов по значению и по ссылке.",
        pages: "13–21",
        minutes: 10,
      },
      {
        id: "recursion",
        hasLesson: true,
        title: "Рекурсия",
        description: "Базовый случай, рекурсивный вызов и стек выполнения.",
        pages: "22–34",
        minutes: 12,
      },
      {
        id: "structures",
        title: "Структуры",
        description: "Объединение данных и обращение к полям структуры.",
        pages: "35–46",
        minutes: 10,
      },
      {
        id: "files",
        title: "Работа с файлами",
        description: "Файловые потоки, чтение и запись данных.",
        pages: "47–58",
        minutes: 12,
      },
    ],
  },
  {
    id: "mathematics",
    title: "Математический анализ",
    symbol: "∫",
    completedTopics: 0,
    completedTopicIds: [],
    description: "Пределы, производные и интегралы. Разбираемся по порядку.",
    topics: [
      {
        id: "sequences",
        title: "Последовательности",
        description: "Сходимость и свойства числовых последовательностей.",
        pages: "2–14",
        minutes: 12,
      },
      {
        id: "limits",
        title: "Предел функции",
        description: "Односторонние пределы и непрерывность.",
        pages: "15–29",
        minutes: 14,
      },
      {
        id: "derivatives",
        title: "Производная",
        description: "Смысл производной и правила дифференцирования.",
        pages: "30–44",
        minutes: 12,
      },
      {
        id: "integrals",
        title: "Интегралы",
        description: "Первообразная и определённый интеграл.",
        pages: "45–62",
        minutes: 15,
      },
    ],
  },
  {
    id: "history",
    title: "История",
    symbol: "§",
    completedTopics: 3,
    completedTopicIds: ["reforms", "industrialization", "modernity"],
    description: "Ключевые события и их связи. От реформ до современности.",
    topics: [
      {
        id: "reforms",
        title: "Эпоха реформ",
        description: "Причины преобразований и их последствия.",
        pages: "2–16",
        minutes: 10,
      },
      {
        id: "industrialization",
        title: "Индустриальное общество",
        description: "Изменения экономики, технологий и повседневной жизни.",
        pages: "17–30",
        minutes: 12,
      },
      {
        id: "modernity",
        title: "Мир в XX веке",
        description: "Основные события и международные отношения.",
        pages: "31–48",
        minutes: 14,
      },
    ],
  },
];

export function getCourseProgress(course: Course) {
  if (course.topics.length === 0) return 0;
  return Math.round((course.completedTopics / course.topics.length) * 100);
}
