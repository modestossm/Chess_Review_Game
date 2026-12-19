import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

const serverModules = [
  'identity',
  'games',
  'review',
  'realtime',
  'ai',
  'ranking',
];

const serverModuleBoundaryConfigs = serverModules.map((mod) => {
  const siblings = serverModules.filter((other) => other !== mod);
  const restrictedPatterns = siblings.flatMap((other) => [
    `../${other}/*`,
    `../${other}/**`,
    `**/modules/${other}/*`,
    `**/modules/${other}/**`,
    `!../${other}/index.js`,
    `!../${other}/index.ts`,
    `!**/modules/${other}/index.js`,
    `!**/modules/${other}/index.ts`,
  ]);
  return {
    files: [`apps/server/src/modules/${mod}/**/*.ts`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: restrictedPatterns,
              message:
                'Server modules may only communicate through sibling public index interfaces or internal events, never direct internal/schema imports.',
            },
          ],
        },
      ],
    },
  };
});

const architectureGuardConfigs = [
  {
    files: ['apps/server/src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../modules/*', '../modules/**', '**/modules/**'],
              message: 'Server shared infrastructure must not import from domain modules.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/server/src/app.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                './modules/*/*',
                './modules/*/**',
                '!./modules/*/index.js',
                '!./modules/*/index.ts',
              ],
              message: 'Composition root (app.ts) must only import module public index barrels.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/chess-core/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@chess/review-core', '@chess/engine-adapter', '@chess/contracts', '**/apps/**'],
              message: '@chess/chess-core is a foundational package and cannot depend on higher layers.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/apps/server/**'],
              message: 'Frontend must never import from apps/server; share contracts via @chess/contracts.',
            },
          ],
        },
      ],
    },
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      'apps/web/public/stockfish/**',
      'apps/web/src/generated/**',
      'apps/web/playwright-report/**',
      'apps/web/test-results/**',
      'apps/server/drizzle/**',
      'coverage/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/web/scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
      },
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  ...serverModuleBoundaryConfigs,
  ...architectureGuardConfigs,
);
