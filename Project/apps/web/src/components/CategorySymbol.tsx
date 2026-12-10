import type { MoveCategory } from '@chess/review-core';
import { CATEGORY_VISUALS } from './categoryVisuals';

interface CategorySymbolProps {
  category: MoveCategory;
}

/**
 * Renders the visual symbol inside a move-category badge: an illustrated open-book SVG
 * for theoretical `book` moves, or the short glyph (e.g. `!!`, `B`, `??`) for all other categories.
 */
export function CategorySymbol({ category }: CategorySymbolProps) {
  if (category === 'book') {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="w-[68%] h-[68%]"
        fill="none"
      >
        <path
          d="M2.5 6.2C2.5 5.1 3.4 4.3 4.5 4.5C7.2 4.9 9.9 6.0 12 7.5C14.1 6.0 16.8 4.9 19.5 4.5C20.6 4.3 21.5 5.1 21.5 6.2V17.4C21.5 18.4 20.7 19.2 19.7 19.1C17.0 18.8 14.3 19.5 12.2 20.9C12.1 21.0 11.9 21.0 11.8 20.9C9.7 19.5 7.0 18.8 4.3 19.1C3.3 19.2 2.5 18.4 2.5 17.4V6.2Z"
          fill="currentColor"
          fillOpacity="0.95"
        />
        <path
          d="M12 7.5V20.8"
          stroke="#7c5b37"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M5.2 8.4C7.0 8.7 8.7 9.4 10.1 10.3M5.2 11.7C7.0 12.0 8.7 12.7 10.1 13.6M5.2 15.0C7.0 15.3 8.7 15.9 10.1 16.8"
          stroke="#7c5b37"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M18.8 8.4C17.0 8.7 15.3 9.4 13.9 10.3M18.8 11.7C17.0 12.0 15.3 12.7 13.9 13.6M18.8 15.0C17.0 15.3 15.3 15.9 13.9 16.8"
          stroke="#7c5b37"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return <>{CATEGORY_VISUALS[category].symbol}</>;
}
