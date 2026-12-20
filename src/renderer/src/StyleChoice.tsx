// Choosing a style, wherever one is chosen: in «Innstillinger», at import and
// for a new lecture. Each style stands with a small picture of itself, and a
// style of the lecturer's own is put together here: light or dark ground, two
// colours and the typeface of the titles. The other colours are worked out
// from those (src/shared/theme/own.ts).
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  THEME_STYLES,
  type OwnStyle,
  type ProjectTheme,
  type ThemeStyle,
} from '../../shared/format/schema';
import { contrast, difference, ownColors, type Moved } from '../../shared/theme/own';
import {
  STYLE_NAMES,
  THEME_REN,
  defaultTextColor,
  getTheme,
  type Theme,
} from '../../shared/theme/theme';
import { READY_ACCENT, READY_MAIN, readColorCode, type ReadyColor } from './readyColors';

/** The styles a project can have, in the lecturer's words. */
const STYLES: Record<ThemeStyle, string> = {
  lys: 'Blått og grått på hvit bunn. God i lyse rom og på papir.',
  mork: 'De samme fargene på mørk bunn. God i mørke rom og på skjerm.',
  ren: 'USNs farger og skrifter, med USNs logo og former.',
  egen: 'Du velger farger og skrift. Lysark sørger for at teksten kan leses.',
};

const sameOwn = (a: OwnStyle | undefined, b: OwnStyle | undefined): boolean =>
  a?.ground === b?.ground && a?.main === b?.main && a?.accent === b?.accent && a?.type === b?.type;

/** Whether slides in these two look the same. The own style is only looked at where it is used. */
export function sameLook(a: ProjectTheme, b: ProjectTheme): boolean {
  return a.style === b.style && (a.style !== 'egen' || sameOwn(a.own, b.own));
}

/** A tiny slide in the colours of a style: lines for the text, and an area in each of its two colours. */
function StyleSample({ theme }: { theme: Theme }) {
  const { area, text } = theme.colors;
  const ground = theme.surfaces.content;
  const title = text[defaultTextColor(theme, ground, 'title', theme.roles.title.size)];
  const body = text[defaultTextColor(theme, ground, 'body', theme.roles.body.size)];
  // A title that is not bold is a thinner line.
  const thick = theme.roles.title.weight === 700 ? 10 : 6;
  return (
    <svg className="style-sample" viewBox="0 0 160 90" aria-hidden="true" focusable="false">
      <rect width="160" height="90" fill={area[ground]} />
      <rect x="12" y={17 - thick / 2} width="92" height={thick} fill={title} />
      <rect x="12" y="34" width="62" height="4" fill={body} />
      <rect x="12" y="44" width="54" height="4" fill={body} />
      <rect x="12" y="54" width="60" height="4" fill={body} />
      <rect x="88" y="34" width="60" height="26" fill={area.lilla} />
      <rect x="88" y="66" width="60" height="12" fill={area.oransje} />
    </svg>
  );
}

/** The styles to choose between. One that cannot be had is there, and says why. */
export function StyleOptions(props: {
  group: string;
  value: ThemeStyle;
  /** The lecturer's own style, as it is or would be. */
  own: OwnStyle;
  onChange: (style: ThemeStyle) => void;
  /** Why a dark style cannot be chosen, where it cannot. */
  notDark?: string;
  /** What is said of «Egen stil» where it cannot be changed. */
  aboutOwn?: string;
}) {
  return (
    <div className="style-row">
      {THEME_STYLES.map((style) => {
        const theme = getTheme({ theme: { style, own: props.own } });
        const why = theme.onPicture ? props.notDark : undefined;
        const about = style === 'egen' ? (props.aboutOwn ?? STYLES.egen) : STYLES[style];
        return (
          <label key={style} className={`look-option${why ? ' is-off' : ''}`}>
            <input
              type="radio"
              name={props.group}
              checked={props.value === style}
              disabled={!!why}
              onChange={() => props.onChange(style)}
            />
            <StyleSample theme={theme} />
            <span>
              <strong>{STYLE_NAMES[style]}</strong>
              <span>{why ?? about}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** Two choices side by side, the chosen one marked as any other choice in a dialog. */
function Pair<T extends string>(props: {
  label: string;
  value: T;
  options: Array<{ value: T; name: string; font?: string; weight?: number }>;
  onChange: (value: T) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <fieldset className="own-part" aria-describedby={props.hint ? id : undefined}>
      <legend>{props.label}</legend>
      <div className="own-pair">
        {props.options.map(({ value, name, font, weight }) => (
          <label key={value} className="look-option">
            <input
              type="radio"
              name={id}
              checked={props.value === value}
              onChange={() => props.onChange(value)}
            />
            <span style={font ? { fontFamily: font, fontWeight: weight } : undefined}>{name}</span>
          </label>
        ))}
      </div>
      {props.hint && (
        <p className="field-hint" id={id}>
          {props.hint}
        </p>
      )}
    </fieldset>
  );
}

/** What was done to a colour, and why. */
function movedSaid({ to, why, little }: Moved, dark: boolean): string {
  const how = `${little ? 'litt ' : ''}${to === 'darker' ? 'mørkere' : 'lysere'}`;
  return why === 'text'
    ? `Fargen er gjort ${how}, så teksten som står på den, kan leses.`
    : `Fargen er gjort ${how}, så den synes mot den ${dark ? 'mørke' : 'lyse'} bunnen.`;
}

/** Counts every time a colour is taken hold of in the system's own window for colours. */
let holds = 0;

/** One of the two colours: ready ones, the system's window for colours, and the colour's code. */
function ColorChoice(props: {
  label: string;
  ready: ReadyColor[];
  value: string;
  /** What was done to it, when it could not be used as it is. */
  note: string | undefined;
  /** `hold`: the same as long as the colour is dragged, so that it all can be undone as one change. */
  onChange: (color: string, hold?: string) => void;
}) {
  const { label, value, onChange } = props;
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // A colour that is dragged comes faster than a whole lecture can be drawn
  // anew, so only the latest is used, once for each picture on the screen.
  const [dragged, setDragged] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  const frame = useRef(0);
  const takeDragged = (): void => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    const color = latest.current;
    latest.current = null;
    if (color !== null && color !== value) onChange(color, `own-color-${holds}`);
  };
  const takeLatest = useRef(takeDragged);
  takeLatest.current = takeDragged;

  // A colour that comes from elsewhere takes the place of what stood in the fields.
  useEffect(() => {
    setTyped(null);
    setWrong(false);
    if (latest.current === null) setDragged(null);
  }, [value]);

  // The window for colours says "input" while a colour is dragged, and "change" when it is let go.
  useEffect(() => {
    const el = picker.current;
    const letGo = (): void => {
      takeLatest.current();
      holds += 1;
    };
    el?.addEventListener('change', letGo);
    return () => {
      letGo();
      el?.removeEventListener('change', letGo);
    };
  }, []);

  const take = (text: string): void => {
    const color = readColorCode(text);
    setWrong(!color);
    if (!color) return;
    setTyped(null);
    if (color !== value) onChange(color);
  };
  const chosen = props.ready.find(({ color }) => color === value);
  return (
    <fieldset className="own-part">
      <legend>
        {label} <span className="color-name">{chosen?.name ?? 'valgt selv'}</span>
      </legend>
      <div className="swatch-row">
        {props.ready.map(({ name, color }) => (
          <button
            key={color}
            type="button"
            className="swatch"
            title={name}
            aria-label={name}
            aria-pressed={color === value}
            style={{
              background: color,
              color: contrast(color, '#ffffff') >= 4.5 ? '#ffffff' : '#000000',
            }}
            onClick={() => {
              setTyped(null);
              setWrong(false);
              if (color !== value) onChange(color);
            }}
          >
            {color === value && (
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            )}
          </button>
        ))}
      </div>
      <div className="color-own">
        <label className="color-picker">
          <input
            ref={picker}
            type="color"
            value={dragged ?? value}
            onChange={(e) => {
              const color = e.target.value.toLowerCase();
              latest.current = color;
              setDragged(color);
              frame.current ||= requestAnimationFrame(() => takeLatest.current());
            }}
          />
          Velg selv
        </label>
        <label className="color-code">
          Fargekode
          <input
            type="text"
            spellCheck={false}
            value={typed ?? value}
            aria-invalid={wrong}
            aria-describedby={wrong ? id : undefined}
            onChange={(e) => {
              const text = e.target.value;
              setTyped(text);
              setWrong(false);
              // Six digits are a whole code; three can be the beginning of one.
              if (/^\s*#?[0-9a-f]{6}\s*$/i.test(text)) take(text);
            }}
            onBlur={() => typed !== null && take(typed)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && typed !== null) take(typed);
            }}
          />
        </label>
      </div>
      {wrong && (
        <p className="warning" id={id} role="alert">
          Det er ikke en fargekode. Den har tre eller seks tegn, 0–9 og A–F, som #1f5f8b.
        </p>
      )}
      <p className="field-hint" role="status">
        {props.note}
      </p>
    </fieldset>
  );
}

/** Where a style of the lecturer's own is put together. Every choice takes effect at once. */
export function OwnStyleEditor(props: {
  own: OwnStyle;
  /** `hold` is there while a colour is dragged: everything with the same one is one change. */
  onChange: (own: OwnStyle, hold?: string) => void;
}) {
  const { own } = props;
  const { moved, alike } = useMemo(() => {
    const worked = ownColors(own);
    const { area } = worked.colors;
    return { moved: worked.moved, alike: difference(area.lilla, area.oransje) < 0.08 };
  }, [own]);
  const dark = own.ground === 'dark';
  const change = (part: Partial<OwnStyle>, hold?: string): void => {
    const next = { ...own, ...part };
    if (!sameOwn(own, next)) props.onChange(next, hold);
  };
  return (
    <div className="own-style" role="group" aria-label="Egen stil">
      <Pair
        label="Bunn"
        value={own.ground}
        options={[
          { value: 'light', name: 'Lys' },
          { value: 'dark', name: 'Mørk' },
        ]}
        onChange={(ground) => change({ ground })}
      />
      <Pair
        label="Skrift i overskrifter"
        value={own.type}
        options={[
          {
            value: 'sans',
            name: 'Rett og enkel',
            font: THEME_REN.fonts.body,
            weight: 700,
          },
          {
            value: 'serif',
            name: 'Med små føtter, som i en bok',
            font: THEME_REN.fonts.title,
            weight: 400,
          },
        ]}
        onChange={(type) => change({ type })}
        hint="Gjelder også store tall. Annen tekst er alltid rett og enkel."
      />
      <ColorChoice
        label="Hovedfarge"
        ready={READY_MAIN}
        value={own.main}
        note={moved.main && movedSaid(moved.main, dark)}
        onChange={(main, hold) => change({ main }, hold && `${hold}-main`)}
      />
      <ColorChoice
        label="Farge til å framheve med"
        ready={READY_ACCENT}
        value={own.accent}
        note={moved.accent && movedSaid(moved.accent, dark)}
        onChange={(accent, hold) => change({ accent }, hold && `${hold}-accent`)}
      />
      {alike && (
        <p className="warning" role="status">
          De to fargene er nesten like. Velg to som er lette å skille, så det du framhever, synes.
        </p>
      )}
    </div>
  );
}
