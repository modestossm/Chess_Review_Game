import { ExternalLink, Scale } from 'lucide-react';
import {
  STOCKFISH_JS_FILE,
  STOCKFISH_VERSION,
  STOCKFISH_WASM_FILE,
} from '../generated/stockfishAsset';
import { useI18n } from '../i18n/I18nContext';

const PERMISSIVE_DEPS = [
  { name: 'React & React DOM', license: 'MIT', url: 'https://react.dev/' },
  { name: 'chess.js', license: 'BSD-2-Clause', url: 'https://github.com/jhlywa/chess.js' },
  { name: 'Tailwind CSS', license: 'MIT', url: 'https://tailwindcss.com/' },
  { name: 'Lucide React', license: 'ISC', url: 'https://lucide.dev/' },
  { name: 'idb', license: 'ISC', url: 'https://github.com/jakearchibald/idb' },
  { name: 'Vite & vite-plugin-pwa', license: 'MIT', url: 'https://vite.dev/' },
];

export function LicensesView() {
  const { t } = useI18n();

  return (
    <div className="h-full min-h-0 max-w-4xl w-full mx-auto flex flex-col gap-3 overflow-hidden">
      <div className="shrink-0 flex items-center gap-2.5">
        <Scale className="w-5 h-5 text-emerald-500 shrink-0" />
        <div className="min-w-0">
          <h1 className="text-lg sm:text-2xl font-bold truncate">{t.licenses.title}</h1>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 truncate">
            {t.licenses.subtitle}
          </p>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto pr-1">
        {/* Stockfish GPLv3 card */}
        <section className="rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-4 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-2">
            <h2 className="text-base font-bold">{t.licenses.stockfishTitle}</h2>
            <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              {t.licenses.stockfishDesc}
            </p>
            <div className="rounded-lg bg-stone-100 dark:bg-stone-900 p-2.5 text-xs font-mono space-y-0.5">
              <p>
                {t.licenses.stockfishVersion}: <strong>stockfish@{STOCKFISH_VERSION}</strong>
              </p>
              <p>Worker JS: {STOCKFISH_JS_FILE}</p>
              <p>WASM: {STOCKFISH_WASM_FILE}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 pt-1 text-xs sm:text-sm">
            <a
              href="/licenses/GPL-3.0.txt"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 underline font-medium"
            >
              {t.licenses.viewGpl}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://github.com/nmrugg/stockfish.js"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 underline font-medium"
            >
              {t.licenses.sourceWasm}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://github.com/official-stockfish/Stockfish"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 underline font-medium"
            >
              {t.licenses.sourceOfficial}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>

        <div className="flex flex-col gap-3 min-h-0">
          {/* Proprietary board/UI */}
          <section className="shrink-0 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-4 space-y-1.5">
            <h2 className="text-base font-bold">{t.licenses.proprietaryTitle}</h2>
            <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-300">
              {t.licenses.proprietaryDesc}
            </p>
          </section>

          {/* Permissive third-party */}
          <section className="flex-1 min-h-0 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-4 flex flex-col gap-2 overflow-hidden">
            <h2 className="shrink-0 text-base font-bold">{t.licenses.thirdPartyTitle}</h2>
            <ul className="flex-1 min-h-0 overflow-y-auto divide-y divide-stone-200 dark:divide-stone-800 text-xs sm:text-sm pr-1">
              {PERMISSIVE_DEPS.map((dep) => (
                <li key={dep.name} className="py-1.5 flex items-center justify-between gap-2">
                  <a
                    href={dep.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium hover:underline"
                  >
                    {dep.name}
                  </a>
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-stone-200 dark:bg-stone-800">
                    {dep.license}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
