// The building blocks of the forms in the side panel.
import { useEffect, useState, type ReactNode } from 'react';
import type { Element } from '../../shared/format/schema';
import { useStore } from './store';

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function NumberField(props: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const [text, setText] = useState(String(Math.round(props.value)));
  useEffect(() => setText(String(Math.round(props.value))), [props.value]);
  const commit = (raw: string): void => {
    const n = Number(raw.replace(',', '.'));
    if (!Number.isFinite(n)) return setText(String(Math.round(props.value)));
    const clamped = Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, n));
    if (clamped !== props.value) props.onChange(clamped);
    setText(String(Math.round(clamped)));
  };
  return (
    <label className="field field-number">
      <span className="field-label">{props.label}</span>
      <input
        type="text"
        inputMode="numeric"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit((e.target as HTMLInputElement).value);
        }}
      />
    </label>
  );
}

export function Segmented<T extends string>(props: {
  label: string;
  options: Array<[T, string]>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="segmented">
      <legend>{props.label}</legend>
      <div className="segmented-row">
        {props.options.map(([value, text]) => (
          <button
            key={value}
            type="button"
            aria-pressed={props.value === value}
            onClick={() => props.onChange(value)}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Changes the element the form is for. Changes with the same `coalesce` key are one undo step. */
export function useElementUpdate(id: string) {
  const updateScene = useStore((s) => s.updateScene);
  return <T extends Element>(recipe: (el: T) => void, coalesce?: string): void =>
    updateScene(
      (scene) => {
        const el = scene.elements.find((e) => e.id === id);
        if (el) recipe(el as T);
      },
      coalesce ? `${coalesce}-${id}` : undefined,
    );
}
