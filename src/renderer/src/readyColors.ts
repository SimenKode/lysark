// Colours that are ready to be chosen for a style of the lecturer's own, and
// how a colour that is typed is read.
//
// The main colours can be read with light text on them and are seen on a dark
// ground, and the colours to highlight with can have dark text on them, so
// each of them is used as it is (tests/styles.test.ts).

export interface ReadyColor {
  name: string;
  color: string;
}

export const READY_MAIN: ReadyColor[] = [
  { name: 'Blå', color: '#1f5f8b' },
  { name: 'Petrol', color: '#0b6268' },
  { name: 'Grønn', color: '#2c6a3f' },
  { name: 'Fiolett', color: '#62409a' },
  { name: 'Rød', color: '#a3262e' },
  { name: 'Vinrød', color: '#7c2146' },
  { name: 'Brun', color: '#75492a' },
  { name: 'Skifergrå', color: '#46535f' },
];

export const READY_ACCENT: ReadyColor[] = [
  { name: 'Ravgul', color: '#f2b24c' },
  { name: 'Gul', color: '#ffd83d' },
  { name: 'Oransje', color: '#f58a3c' },
  { name: 'Korall', color: '#f47c6c' },
  { name: 'Rosa', color: '#f291bd' },
  { name: 'Himmelblå', color: '#63b8ee' },
  { name: 'Turkis', color: '#4fc4b4' },
  { name: 'Lysegrønn', color: '#a2d45e' },
];

/** "1F5", "#1f5" and "1F5F8B" as a colour is kept: "#11ff55", "#1f5f8b". Undefined for anything else. */
export function readColorCode(typed: string): string | undefined {
  const code = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(typed.trim())?.[1]?.toLowerCase();
  if (!code) return undefined;
  return `#${code.length === 3 ? code.replace(/./g, (digit) => digit + digit) : code}`;
}
