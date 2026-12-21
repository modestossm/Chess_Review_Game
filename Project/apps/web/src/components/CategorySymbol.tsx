import type { MoveCategory } from '@chess/review-core';

interface CategorySymbolProps {
  category: MoveCategory;
}

const SVG_BASE_CLASS =
  'w-[72%] h-[72%] block drop-shadow-[0_1px_0.8px_rgba(0,0,0,0.26)]';

/**
 * Renders hand-crafted, optically centered vector SVG glyphs for all 10 move categories
 * so badges stay crisp and uniform at 16px (move pills), 20px (stats), and 28–36px (board).
 */
export function CategorySymbol({ category }: CategorySymbolProps) {
  switch (category) {
    case 'brilliant':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={SVG_BASE_CLASS} fill="currentColor">
          <path d="M6.4 4.2c-.3-1 .4-1.9 1.5-1.9h1.5c1.1 0 1.8.9 1.6 1.9l-1 8.5c-.1.8-.7 1.3-1.4 1.3h-.2c-.7 0-1.3-.5-1.4-1.3l-.6-8.5z" />
          <circle cx="8.4" cy="18.6" r="2.05" />
          <path d="M13.6 4.2c-.2-1 .5-1.9 1.6-1.9h1.5c1.1 0 1.8.9 1.5 1.9l-.6 8.5c-.1.8-.7 1.3-1.4 1.3H16c-.7 0-1.3-.5-1.4-1.3l-1-8.5z" />
          <circle cx="15.7" cy="18.6" r="2.05" />
        </svg>
      );

    case 'great':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={SVG_BASE_CLASS} fill="currentColor">
          <path d="M9.7 4.2c-.2-1.1.7-2 1.8-2h1c1.1 0 2 .9 1.8 2l-.9 9.1c-.1.9-.7 1.5-1.4 1.5s-1.3-.6-1.4-1.5l-.9-9.1z" />
          <circle cx="12" cy="19.1" r="2.25" />
        </svg>
      );

    case 'best':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={SVG_BASE_CLASS} fill="currentColor">
          <path d="M12 2.4c.55 0 1.05.32 1.28.82l2.18 4.63 5.08.66c.56.07 1.02.47 1.17 1.01.15.54-.03 1.12-.46 1.48l-3.73 3.44.95 5.04c.1.55-.13 1.12-.59 1.44-.46.33-1.06.36-1.56.09L12 18.55l-4.32 2.46c-.5.27-1.1.24-1.56-.09-.46-.32-.69-.89-.59-1.44l.95-5.04-3.73-3.44c-.43-.36-.61-.94-.46-1.48.15-.54.61-.94 1.17-1.01l5.08-.66 2.18-4.63c.23-.5.73-.82 1.28-.82z" />
        </svg>
      );

    case 'excellent':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={SVG_BASE_CLASS} fill="currentColor">
          <path d="M4.2 10.8h2.6c.7 0 1.2.5 1.2 1.2v7.3c0 .7-.5 1.2-1.2 1.2H4.2c-.7 0-1.2-.5-1.2-1.2V12c0-.7.5-1.2 1.2-1.2z" />
          <path d="M9.6 10.6l2.9-5.9c.4-.8 1.2-1.3 2.1-1.2.9.1 1.6.9 1.6 1.9v4.1h3.1c1.3 0 2.3 1.2 2 2.5l-1.2 5.9c-.2 1.2-1.3 2.1-2.5 2.1H10.8c-.7 0-1.2-.5-1.2-1.2v-8.2z" />
        </svg>
      );

    case 'good':
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={SVG_BASE_CLASS}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4.8 12.6l4.8 4.9 9.6-10.2" />
        </svg>
      );

    case 'book':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={SVG_BASE_CLASS} fill="none">
          <path
            d="M3.2 6.5c0-1 .8-1.8 1.9-1.7 2.4.3 4.8 1.2 6.9 2.6 2.1-1.4 4.5-2.3 6.9-2.6 1.1-.1 1.9.7 1.9 1.7v10.7c0 .9-.7 1.7-1.7 1.6-2.4-.2-4.8.4-6.7 1.7-.2.1-.6.1-.8 0-1.9-1.3-4.3-1.9-6.7-1.7-1 .1-1.7-.7-1.7-1.6V6.5z"
            fill="currentColor"
          />
          <path d="M12 7.4v12.8" stroke="#7d5c38" strokeWidth="1.8" strokeLinecap="round" />
          <path
            d="M6.2 9.4c1.3.3 2.5.7 3.5 1.3M6.2 13.2c1.3.3 2.5.7 3.5 1.3"
            stroke="#7d5c38"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <path
            d="M17.8 9.4c-1.3.3-2.5.7-3.5 1.3M17.8 13.2c-1.3.3-2.5.7-3.5 1.3"
            stroke="#7d5c38"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'inaccuracy':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={SVG_BASE_CLASS} fill="none">
          <path
            d="M4.6 8.3c0-2.1 1.7-3.6 3.9-3.6 2.1 0 3.7 1.3 3.7 3.2 0 1.4-.7 2.2-1.9 3-.9.6-1.3 1.1-1.3 2v.4"
            stroke="currentColor"
            strokeWidth="2.7"
            strokeLinecap="round"
          />
          <circle cx="9.0" cy="18.3" r="1.75" fill="currentColor" />
          <path
            d="M15.4 5.2c-.2-.9.5-1.7 1.4-1.7h.9c.9 0 1.6.8 1.4 1.7l-.7 7.8c-.1.7-.6 1.2-1.2 1.2s-1.1-.5-1.2-1.2l-.6-7.8z"
            fill="currentColor"
          />
          <circle cx="17.2" cy="18.3" r="1.75" fill="currentColor" />
        </svg>
      );

    case 'mistake':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={SVG_BASE_CLASS} fill="none">
          <path
            d="M7.6 8.2c0-2.4 2-4.1 4.6-4.1 2.5 0 4.4 1.6 4.4 3.8 0 1.6-.8 2.6-2.3 3.5-1.1.7-1.6 1.3-1.6 2.4v.4"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="12.7" cy="19.0" r="2.1" fill="currentColor" />
        </svg>
      );

    case 'miss':
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={SVG_BASE_CLASS}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.6"
          strokeLinecap="round"
        >
          <path d="M6.4 6.4l11.2 11.2M17.6 6.4L6.4 17.6" />
        </svg>
      );

    case 'blunder':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className={SVG_BASE_CLASS} fill="none">
          <path
            d="M3.5 8.1c0-1.9 1.5-3.3 3.5-3.3 1.9 0 3.3 1.2 3.3 3 0 1.3-.7 2.1-1.7 2.8-.8.5-1.2 1-1.2 1.8v.4"
            stroke="currentColor"
            strokeWidth="2.55"
            strokeLinecap="round"
          />
          <circle cx="7.4" cy="18.0" r="1.65" fill="currentColor" />
          <path
            d="M13.5 8.1c0-1.9 1.5-3.3 3.5-3.3 1.9 0 3.3 1.2 3.3 3 0 1.3-.7 2.1-1.7 2.8-.8.5-1.2 1-1.2 1.8v.4"
            stroke="currentColor"
            strokeWidth="2.55"
            strokeLinecap="round"
          />
          <circle cx="17.4" cy="18.0" r="1.65" fill="currentColor" />
        </svg>
      );
  }
}
