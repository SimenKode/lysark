// The program's own icons: plain line drawings made for Lysark, so that no
// icon library has to be taken in. An icon never stands alone without a
// name: a button that shows only an icon carries its name for screen
// readers and as a tooltip.
//
// Where an icon is used and where it is not (the owner asked for this to be
// thought through, 22.11.2026):
// - Icon only, for the few things everyone knows by their sign and uses all
//   the time: undo, redo, move up and down, copy, delete, fold and unfold,
//   and the three dots that open the choices for what they stand beside (as
//   the arrow beside «Nytt lysark» opens the layouts it can be made from);
//   and the row that lines elements up and spreads them evenly, whose signs
//   every drawing program has (Figma, PowerPoint), and which would not fit
//   with words.
// - Icon and text, for the actions one looks for: open and import, save,
//   preview, export, insert, a new slide or chapter, record, play.
// - Text only, for choices inside a dialog and for tools whose meaning no
//   sign carries (cutting sound, pauses, "Ferdig", "Lukk", "Avbryt").
// - A larger drawing over its name, for the figures in the gallery «Figur»
//   and the six choices of «Oppsett»: each is a small drawing of how its
//   boxes stand, as the layouts for a new slide are shown as small pictures.
import { PICTURE_ICON } from '../../shared/render/scene';

const PATHS = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  save: 'M5 3h11l3 3v15H5zM8 3v6h7V3M8 21v-7h8v7',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  export: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8',
  film: 'M3 5h18v14H3zM10 9l5 3-5 3z',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  plus: 'M12 5v14M5 12h14',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  text: 'M5 6h14M12 6v13M9 19h6',
  image: PICTURE_ICON,
  shape: 'M3 12h9v9H3zM21 8.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z',
  figure: 'M2 9h6v6H2zM16 9h6v6h-6zM8 12h7M12.5 9.5 15 12l-2.5 2.5',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  quiz: 'm3 6 2 2 3.5-4M12 6h9M12 12h9M12 18h9M7 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM7 18a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  play: 'M7 4l13 8-13 8z',
  stop: 'M6 6h12v12H6z',
  import: 'M12 3v12M8 11l4 4 4-4M5 15v5h14v-5',
  folder: 'M3 6h7l2 3h9v10H3z',
  newFile: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6',
  pdf: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6',
  slides: 'M3 5h18v11H3zM12 16v4M8 20h8',
  grid: 'M4 4h16v16H4zM4 12h16M12 4v16',
  pencil: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  speaker: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  zoomIn: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20M10.5 8v5M8 10.5h5',
  zoomOut: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20M8 10.5h5',
  split: 'M12 3v18M5 8l4 4-4 4M19 8l-4 4 4 4',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  chapter: 'M4 5h16M8 12h12M8 19h12',
  open: 'm6 9 6 6 6-6',
  folded: 'm9 6 6 6-6 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  // Lining up: the line things are lined up on, and two boxes of different lengths.
  alignLeft: 'M4 3v18M8 6h12v4H8zM8 14h7v4H8z',
  alignCentre: 'M12 3v3M12 10v4M12 18v3M5 6h14v4H5zM8 14h8v4H8z',
  alignRight: 'M20 3v18M4 6h12v4H4zM9 14h7v4H9z',
  alignTop: 'M3 4h18M6 8h4v12H6zM14 8h4v7h-4z',
  alignMiddle: 'M3 12h3M10 12h4M18 12h3M6 5h4v14H6zM14 8h4v8h-4z',
  alignBottom: 'M3 20h18M6 4h4v12H6zM14 9h4v7h-4z',
  // Spreading evenly: a box between two lines, with room on both sides.
  spreadAcross: 'M4 3v18M20 3v18M10 7h4v10h-4z',
  spreadDown: 'M3 4h18M3 20h18M7 10h10v4H7z',
  // The figures, as their boxes stand: a list, a row, a grid, a process, a cycle and layers,
  figList: 'M4 3h16v4.5H4zM4 9.75h16v4.5H4zM4 16.5h16v4.5H4z',
  figRow: 'M2 7h5.3v10H2zM9.35 7h5.3v10h-5.3zM16.7 7H22v10h-5.3z',
  figGrid: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
  figProcess:
    'M1.5 8.5h5v7h-5zM9.5 8.5h5v7h-5zM17.5 8.5h5v7h-5zM6.5 12h2.6M7.9 10.7 9.2 12l-1.3 1.3M14.5 12h2.6M15.9 10.7l1.3 1.3-1.3 1.3',
  figCycle:
    'M8.5 1.5h7v5h-7zM15.5 15h7v5h-7zM1.5 15h7v5h-7zM16.3 4.2a8.5 8.5 0 0 1 4.2 8.3M19 11.4l1.5 1.3 1.3-1.6M14.6 18.8H9.4M10.8 17.4 9.4 18.8l1.4 1.4M3.5 12.6a8.5 8.5 0 0 1 4.2-8.3M5.9 3.9l1.8.4-.4 1.8',
  figLayers: 'M3 4h18v16H3zM3 9.33h18M3 14.67h18',
  // a comparison, a time axis, bars, a line and a network.
  figComparison:
    'M2.5 3.5H11v4H2.5zM13 3.5h8.5v4H13zM2.5 7.5H11v13H2.5zM13 7.5h8.5v13H13zM5 11.5h3.5M5 15h3.5M15.5 11.5H19M15.5 15H19',
  figTimeAxis:
    'M2 17h20M6.5 17a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM13.5 17a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM20.5 17a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM2.5 5h5v6h-5zM9.5 5h5v6h-5zM16.5 5h5v6h-5z',
  figBars: 'M3 3v18h18M6.5 12h3v6h-3zM11.5 7h3v11h-3zM16.5 10h3v8h-3z',
  figLine: 'M3 3v18h18M6 16l4-5 4 3 6-7',
  figNetwork: 'M2 3h7v5H2zM15 3h7v5h-7zM8.5 16h7v5h-7zM5.5 8l5 8M18.5 8l-5 8M9 5.5h6',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
