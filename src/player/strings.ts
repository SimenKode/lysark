// The player's own texts. Bokmål is the default; English is a choice per
// presentation.
import type { Project } from '../shared/format/schema';

export interface PlayerStrings {
  contents: string;
  previous: string;
  next: string;
  help: string;
  fullscreen: string;
  exitFullscreen: string;
  close: string;
  sceneOf: (n: number, total: number) => string;
  announce: (n: number, total: number, title: string) => string;
  /** The line one drags in to go to another slide. */
  progress: string;
  /** In the help: how the time line is used. */
  dragNote: string;
  stage: string;
  untitled: (n: number) => string;
  needsInternet: string;
  /** Makes the "Lær mer" panel as wide as the window, and back. */
  widen: string;
  narrow: string;
  credits: string;
  usedOn: (scenes: number[]) => string;
  helpTitle: string;
  keys: Array<[string, string]>;
  /** Shown in the help only when the lecture has the lecturer's voice. */
  playKey: [string, string];
  /** Starts and stops the lecturer's voice. */
  play: string;
  pause: string;
  printNote: string;
  /** Shown in the help only when there is a quiz in the lecture. */
  quizKey: [string, string];
  /** On paper: the heading over the answers to the quizzes, after the last slide. */
  quizAnswers: string;
}

export const PLAYER_STRINGS: Record<Project['meta']['language'], PlayerStrings> = {
  nb: {
    contents: 'Innhold',
    previous: 'Forrige',
    next: 'Neste',
    help: 'Hjelp',
    fullscreen: 'Fullskjerm',
    exitFullscreen: 'Avslutt fullskjerm',
    close: 'Lukk',
    sceneOf: (n, total) => `${n} / ${total}`,
    announce: (n, total, title) => `Lysark ${n} av ${total}: ${title}`,
    progress: 'Tidslinje',
    stage: 'Lysark',
    untitled: (n) => `Lysark ${n}`,
    needsInternet: 'krever nett',
    widen: 'Utvid',
    narrow: 'Gjør smalere',
    credits: 'Bildekilder',
    usedOn: (scenes) => `Lysark ${scenes.join(', ')}`,
    helpTitle: 'Tastatur',
    keys: [
      ['→  ↓  Mellomrom  Page Down', 'Neste steg eller lysark'],
      ['←  ↑  Page Up', 'Forrige steg eller lysark'],
      ['Home / End', 'Første / siste lysark'],
      ['I', 'Innhold'],
      ['F', 'Fullskjerm'],
      ['Tab, så Enter', 'Gå til et «+»-merke og åpne «Lær mer»'],
      ['Esc', 'Lukk boksen eller panelet som er åpent'],
      ['?', 'Denne hjelpen'],
    ],
    playKey: ['P', 'Spill av eller stopp stemmen'],
    play: 'Spill av',
    pause: 'Pause',
    dragNote:
      'Dra i tidslinjen nederst, eller klikk på den, for å gå rett til et annet lysark. Hold pekeren over den for å se hva lysarket heter.',
    printNote: 'Skriv ut fra nettleseren for å få alle lysarkene på papir eller som PDF.',
    quizKey: ['Tab, så Enter', 'Gå til et svar i en quiz og velg det'],
    quizAnswers: 'Svar på quizene',
  },
  en: {
    contents: 'Contents',
    previous: 'Previous',
    next: 'Next',
    help: 'Help',
    fullscreen: 'Full screen',
    exitFullscreen: 'Exit full screen',
    close: 'Close',
    sceneOf: (n, total) => `${n} / ${total}`,
    announce: (n, total, title) => `Slide ${n} of ${total}: ${title}`,
    progress: 'Time line',
    stage: 'Slide',
    untitled: (n) => `Slide ${n}`,
    needsInternet: 'needs internet',
    widen: 'Widen',
    narrow: 'Make narrower',
    credits: 'Picture credits',
    usedOn: (scenes) => `Slide ${scenes.join(', ')}`,
    helpTitle: 'Keyboard',
    keys: [
      ['→  ↓  Space  Page Down', 'Next step or slide'],
      ['←  ↑  Page Up', 'Previous step or slide'],
      ['Home / End', 'First / last slide'],
      ['I', 'Contents'],
      ['F', 'Full screen'],
      ['Tab, then Enter', 'Go to a "+" mark and open "Learn more"'],
      ['Esc', 'Close the box or panel that is open'],
      ['?', 'This help'],
    ],
    playKey: ['P', 'Play or stop the voice'],
    play: 'Play',
    pause: 'Pause',
    dragNote:
      'Drag the line at the bottom, or click on it, to go straight to another slide. Hold the pointer over it to see what the slide is called.',
    printNote: 'Print from the browser to get all slides on paper or as PDF.',
    quizKey: ['Tab, then Enter', 'Go to an answer in a quiz and choose it'],
    quizAnswers: 'Answers to the quizzes',
  },
};
