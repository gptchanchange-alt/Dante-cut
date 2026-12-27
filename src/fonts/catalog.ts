export type BundledFont = {
  id: string;
  name: string;
  family: string;
  file: string;
  license: 'OFL-1.1';
};

export const BUNDLED_FONTS: BundledFont[] = [
  { id: 'montserrat', name: 'Montserrat', family: 'Montserrat', file: 'Montserrat.ttf', license: 'OFL-1.1' },
  { id: 'poppins', name: 'Poppins', family: 'Poppins', file: 'Poppins-Regular.ttf', license: 'OFL-1.1' },
  { id: 'bebas', name: 'Bebas Neue', family: 'BebasNeue', file: 'BebasNeue-Regular.ttf', license: 'OFL-1.1' },
  { id: 'playfair', name: 'Playfair Display', family: 'PlayfairDisplay', file: 'PlayfairDisplay.ttf', license: 'OFL-1.1' },
  { id: 'oswald', name: 'Oswald', family: 'Oswald', file: 'Oswald.ttf', license: 'OFL-1.1' },
  { id: 'inter', name: 'Inter', family: 'Inter', file: 'Inter.ttf', license: 'OFL-1.1' },
  { id: 'roboto-mono', name: 'Roboto Mono', family: 'RobotoMono', file: 'RobotoMono.ttf', license: 'OFL-1.1' },
  { id: 'jakarta', name: 'Plus Jakarta Sans', family: 'PlusJakartaSans', file: 'PlusJakartaSans.ttf', license: 'OFL-1.1' },
  { id: 'bangers', name: 'Bangers', family: 'Bangers', file: 'Bangers-Regular.ttf', license: 'OFL-1.1' },
  { id: 'pacifico', name: 'Pacifico', family: 'Pacifico', file: 'Pacifico-Regular.ttf', license: 'OFL-1.1' },
];

export function fontByFamily(family: string | null | undefined): BundledFont | null {
  if (!family) return null;
  return BUNDLED_FONTS.find((font) => font.family === family || font.id === family) ?? null;
}
