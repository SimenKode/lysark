// What «Figur» opens: the figures that draw themselves from a form, each as
// a small line drawing of how it stands with its name under it, in groups
// (lists and processes, time, numbers, network). The first has focus when
// it opens; the arrow keys go through them as they stand, Home and End to
// the first and the last, Enter or a click puts one in, and Escape, Tab or a
// click elsewhere puts the gallery away, as in the other menus.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FigureTemplate, ListArrangement } from '../../shared/format/schema';
import { Icon, type IconName } from './Icon';
import { ARRANGEMENT_NAMES, TEMPLATE_NAMES } from './ops';

/** What is chosen: a figure, and for a list how its boxes stand. */
export interface FigureChoice {
  template: FigureTemplate;
  arrangement?: ListArrangement;
}

type Item = FigureChoice & { icon: IconName };

const GROUPS: ReadonlyArray<{ name: string; items: Item[] }> = [
  {
    name: 'Lister og prosesser',
    items: [
      { template: 'list', arrangement: 'column', icon: 'figList' },
      { template: 'list', arrangement: 'row', icon: 'figRow' },
      { template: 'list', arrangement: 'grid', icon: 'figGrid' },
      { template: 'process', icon: 'figProcess' },
      { template: 'list', arrangement: 'cycle', icon: 'figCycle' },
      { template: 'layers', icon: 'figLayers' },
      { template: 'comparison', icon: 'figComparison' },
    ],
  },
  { name: 'Tid', items: [{ template: 'timeAxis', icon: 'figTimeAxis' }] },
  {
    name: 'Tall',
    items: [
      { template: 'bars', icon: 'figBars' },
      { template: 'line', icon: 'figLine' },
    ],
  },
  { name: 'Nettverk', items: [{ template: 'network', icon: 'figNetwork' }] },
];

/** The columns of the gallery: the first group fills its rows, the others share one. */
const COLUMNS = 4;

/** What a figure is called in the gallery: a list by how its boxes stand. */
export function choiceName(choice: FigureChoice): string {
  return choice.template === 'list'
    ? ARRANGEMENT_NAMES[choice.arrangement ?? 'column']
    : TEMPLATE_NAMES[choice.template];
}

export function FigureGallery({
  anchor,
  onChoose,
  onClose,
}: {
  /** The button that opens and closes it: a click on it is the button's own business. */
  anchor: HTMLElement | null;
  onChoose: (choice: FigureChoice) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [opener] = useState(() => document.activeElement);
  const close = useRef(onClose);
  close.current = onClose;

  const giveBackFocus = (): void => {
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const away = (event: Event): void => {
      const target = event.target as Node;
      if (box.current?.contains(target) || anchor?.contains(target)) return;
      close.current();
    };
    const gone = (): void => close.current();
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('blur', gone);
    window.addEventListener('resize', gone);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('blur', gone);
      window.removeEventListener('resize', gone);
    };
  }, [anchor]);

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      giveBackFocus();
      onClose();
      return;
    }
    if (event.key === 'Tab') {
      // On from where the gallery was opened.
      giveBackFocus();
      onClose();
      return;
    }
    const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const here = items[at]!.getBoundingClientRect();
    const middle = (el: HTMLElement): number => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    };
    let to: HTMLElement | undefined;
    if (event.key === 'ArrowRight') to = items[(at + 1) % items.length];
    else if (event.key === 'ArrowLeft') to = items[(at - 1 + items.length) % items.length];
    else if (event.key === 'Home') to = items[0];
    else if (event.key === 'End') to = items[items.length - 1];
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // The nearest in the row below or above, as they stand.
      const down = event.key === 'ArrowDown';
      const rows = items.filter((el) => {
        const r = el.getBoundingClientRect();
        return down ? r.top > here.top + 4 : r.top < here.top - 4;
      });
      if (rows.length === 0) return event.preventDefault();
      const row = down
        ? Math.min(...rows.map((el) => el.getBoundingClientRect().top))
        : Math.max(...rows.map((el) => el.getBoundingClientRect().top));
      const x = here.left + here.width / 2;
      to = rows
        .filter((el) => Math.abs(el.getBoundingClientRect().top - row) < 4)
        .sort((a, b) => Math.abs(middle(a) - x) - Math.abs(middle(b) - x))[0];
    } else return;
    event.preventDefault();
    to?.focus();
  };

  return (
    <div
      ref={box}
      className="menu figure-gallery"
      role="menu"
      aria-label="Figurer"
      style={{ gridTemplateColumns: `repeat(${COLUMNS}, 1fr)` }}
      onKeyDown={onKeyDown}
    >
      {GROUPS.map((group, g) => (
        <div
          key={group.name}
          role="group"
          aria-labelledby={`figure-group-${g}`}
          className="figure-gallery-group"
          style={{ gridColumn: `span ${Math.min(COLUMNS, group.items.length)}` }}
        >
          <span id={`figure-group-${g}`} className="figure-gallery-heading">
            {group.name}
          </span>
          <div
            className="figure-gallery-grid"
            style={{
              gridTemplateColumns: `repeat(${Math.min(COLUMNS, group.items.length)}, 1fr)`,
            }}
          >
            {group.items.map((item) => (
              <button
                key={`${item.template}-${item.arrangement ?? ''}`}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="figure-gallery-item"
                onClick={() => {
                  giveBackFocus();
                  onClose();
                  onChoose(item);
                }}
              >
                <Icon name={item.icon} />
                <span>{choiceName(item)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
