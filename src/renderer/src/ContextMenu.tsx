// The menu that comes up with a right-click, with the keyboard's menu key,
// or from a button with three dots. It stands where it was asked for, over
// that place when there is no room under it, and always whole inside the window. The arrow keys, Home and End go through
// it; Escape, a click elsewhere or turning the wheel puts it away. Focus
// goes back to where it was, before what was chosen is done.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface MenuEntry {
  label: string;
  /** A small second line that says what will happen. */
  note?: string;
  title?: string;
  disabled?: boolean;
  /** A line over it: it begins a new group of entries. */
  divided?: boolean;
  run: () => void;
}

/** How near the edges of the window the menu may stand. */
const MARGIN = 8;

/**
 * Where a menu asked for with `event` is to stand: at the pointer, or, when
 * the keyboard asked and gave no place, on what has focus.
 */
export function menuPoint(event: React.MouseEvent<HTMLElement>): { x: number; y: number } {
  const box = event.currentTarget.getBoundingClientRect();
  const { clientX: x, clientY: y } = event;
  if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return { x, y };
  return { x: box.left + 16, y: box.top + Math.min(box.height, 32) };
}

export function ContextMenu({
  label,
  x,
  y,
  entries,
  anchor,
  onClose,
}: {
  /** What the menu is called for those who cannot see it. */
  label: string;
  x: number;
  y: number;
  entries: ReadonlyArray<MenuEntry>;
  /** The button that opens and closes the menu: a click on it is the button's own business. */
  anchor?: HTMLElement | null;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: x, top: y });
  const [opener] = useState(() => document.activeElement);
  const close = useRef(onClose);
  close.current = onClose;

  const giveBackFocus = (): void => {
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  };
  const items = (): HTMLButtonElement[] => [
    ...(box.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []),
  ];

  useLayoutEffect(() => {
    const el = box.current!;
    // The measures of the box itself: the movement it comes in with is not counted.
    const { offsetWidth: width, offsetHeight: height } = el;
    const lowest = window.innerHeight - height - MARGIN;
    // Where there is no room under the pointer, or under its button, it stands over it.
    const above = (anchor ? anchor.getBoundingClientRect().top - 4 : y) - height;
    setPlace({
      left: Math.max(MARGIN, Math.min(x, window.innerWidth - width - MARGIN)),
      top: y <= lowest ? y : Math.max(MARGIN, Math.min(above, lowest)),
    });
    el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [x, y, anchor]);

  useEffect(() => {
    const away = (event: Event): void => {
      const target = event.target as Node;
      if (box.current?.contains(target) || anchor?.contains(target)) return;
      close.current();
    };
    const gone = (): void => close.current();
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', away, { capture: true, passive: true });
    window.addEventListener('blur', gone);
    window.addEventListener('resize', gone);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', away, true);
      window.removeEventListener('blur', gone);
      window.removeEventListener('resize', gone);
    };
  }, [anchor]);

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to =
      event.key === 'ArrowDown'
        ? (at + 1) % all.length
        : event.key === 'ArrowUp'
          ? (at <= 0 ? all.length : at) - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? all.length - 1
              : undefined;
    if (to !== undefined) {
      all[to]?.focus();
      event.preventDefault();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      giveBackFocus();
      onClose();
    } else if (event.key === 'Tab') {
      // On from where the menu was opened.
      giveBackFocus();
      onClose();
    }
    event.stopPropagation();
  };

  return (
    <div
      ref={box}
      className="menu context-menu"
      role="menu"
      aria-label={label}
      style={place}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {entries.map((entry) => (
        <button
          key={entry.label}
          type="button"
          role="menuitem"
          tabIndex={-1}
          className={entry.divided ? 'menu-divided' : undefined}
          title={entry.title}
          disabled={entry.disabled}
          onClick={() => {
            giveBackFocus();
            onClose();
            entry.run();
          }}
        >
          {entry.label}
          {entry.note && <span className="menu-note">{entry.note}</span>}
        </button>
      ))}
    </div>
  );
}
