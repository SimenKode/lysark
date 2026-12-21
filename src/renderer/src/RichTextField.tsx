// A rich text field for the side panel and the builder (the body of a
// "Lær mer" box, and the texts of a quiz).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EditorState } from 'prosemirror-state';
import type { RichText } from '../../shared/format/schema';
import { TextToolbar } from './TextToolbar';
import { createTextEditor, type TextEditor } from './richtext/editor';
import { richTextToDoc } from './richtext/schema';

interface Props {
  value: RichText;
  onChange: (value: RichText) => void;
  label: string;
  /** The field is one line among others: Enter does this, and Tab goes on to the next field. */
  onEnter?: () => void;
  /**
   * The toolbar stands elsewhere and is shared with other fields: told each
   * time this field has the cursor, with how its text stands.
   */
  onActive?: (editor: TextEditor, state: EditorState) => void;
  /** Given the editor when it is made, and null when it is gone. */
  editorRef?: (editor: TextEditor | null) => void;
}

export function RichTextField({ value, onChange, label, onEnter, onActive, editorRef }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const editor = useRef<TextEditor | null>(null);
  const emitted = useRef<RichText>(value);
  const calls = useRef({ onChange, onEnter, onActive, editorRef });
  calls.current = { onChange, onEnter, onActive, editorRef };
  const [state, setState] = useState<EditorState | null>(null);
  const line = onEnter !== undefined;
  const shared = onActive !== undefined;

  useLayoutEffect(() => {
    if (!mount.current) return;
    const instance = createTextEditor({
      mount: mount.current,
      content: emitted.current,
      allowBold: true,
      onState: (next) => {
        setState(next);
        // Before the editor is made there is nothing to tell of.
        if (editor.current?.view.hasFocus()) calls.current.onActive?.(editor.current, next);
      },
      onChange: (next) => {
        emitted.current = next;
        calls.current.onChange(next);
      },
      ...(line ? { onEnter: () => calls.current.onEnter?.() } : {}),
    });
    instance.view.dom.setAttribute('role', 'textbox');
    const focused = (): void => calls.current.onActive?.(instance, instance.view.state);
    instance.view.dom.addEventListener('focus', focused);
    editor.current = instance;
    calls.current.editorRef?.(instance);
    return () => {
      calls.current.editorRef?.(null);
      instance.destroy();
      editor.current = null;
    };
  }, [line]);

  useLayoutEffect(() => {
    editor.current?.view.dom.setAttribute('aria-label', label);
  }, [label, line]);

  // Follow changes that did not come from typing here (undo, another element).
  useEffect(() => {
    const instance = editor.current;
    if (!instance || value === emitted.current) return;
    emitted.current = value;
    const next = EditorState.create({
      doc: richTextToDoc(value),
      plugins: instance.view.state.plugins,
    });
    instance.view.updateState(next);
    setState(next);
  }, [value]);

  return (
    <div className={`rich-field${line ? ' rich-field-line' : ''}`}>
      {!shared && <TextToolbar editor={editor} state={state} />}
      <div ref={mount} className="rich-field-text" />
    </div>
  );
}
