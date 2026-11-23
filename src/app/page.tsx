export default function HomePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-16">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-12">
        <h1 className="text-4xl font-bold tracking-tight text-indigo-700 sm:text-5xl">
          StudyQuest
        </h1>
        <p className="mt-5 text-lg leading-relaxed text-slate-600">
          Подготовка к экзаменам по вашим конспектам.
        </p>
        <p className="mt-8 border-t border-slate-200 pt-6 text-base leading-relaxed text-slate-600">
          Проект в разработке. Скоро здесь появятся предметы и интерактивные уроки.
        </p>
      </div>
    </main>
  );
}
