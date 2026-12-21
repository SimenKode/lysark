// Creates a ProseMirror editor for RichText, with the keys and commands
// the text toolbar uses.
import { baseKeymap, chainCommands, splitBlockAs, toggleMark } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { Fragment, Slice, type MarkType, type Node as PMNode } from 'prosemirror-model';
import { EditorState, TextSelection, type Command, type Transaction } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import type { RichText } from '../../../shared/format/schema';
import { docToRichText, richTextToDoc, schema } from './schema';

export type ListKind = 'none' | 'bullet' | 'number';

/** Applies a change to the attributes of every paragraph in the selection. */
function updateParagraphs(
  change: (attrs: { level: number; list: ListKind }) => { level: number; list: ListKind } | null,
): Command {
  return (state, dispatch) => {
    const { from, to } = state.selection;
    let tr: Transaction | null = null;
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type !== schema.nodes.paragraph) return true;
      const next = change(node.attrs as { level: number; list: ListKind });
      if (next) {
        tr = (tr ?? state.tr).setNodeMarkup(pos, undefined, next);
      }
      return false;
    });
    if (!tr) return false;
    dispatch?.(tr);
    return true;
  };
}

export const indent = updateParagraphs((a) => (a.level < 4 ? { ...a, level: a.level + 1 } : null));
export const outdent = updateParagraphs((a) => (a.level > 0 ? { ...a, level: a.level - 1 } : null));

export function setList(kind: ListKind): Command {
  return (state, dispatch) => {
    const current = state.selection.$from.parent.attrs.list as ListKind;
    const target = current === kind ? 'none' : kind;
    return updateParagraphs((a) => ({ ...a, list: target }))(state, dispatch);
  };
}

/** Backspace at the start of a list paragraph first removes the list, then the level. */
const backspaceAtStart: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0) return false;
  const attrs = $from.parent.attrs as { level: number; list: ListKind };
  if (attrs.list !== 'none')
    return updateParagraphs((a) => ({ ...a, list: 'none' }))(state, dispatch);
  if (attrs.level > 0) return outdent(state, dispatch);
  return false;
};

const insertBreak: Command = (state, dispatch) => {
  dispatch?.(state.tr.replaceSelectionWith(schema.nodes.hard_break!.create()).scrollIntoView());
  return true;
};

export function setLink(href: string | null): Command {
  return (state, dispatch) => {
    const { from, to, empty } = state.selection;
    if (empty) return false;
    const type = schema.marks.link!;
    const tr = state.tr.removeMark(from, to, type);
    if (href) tr.addMark(from, to, type.create({ href }));
    dispatch?.(tr);
    return true;
  };
}

export function markActive(state: EditorState, type: MarkType): boolean {
  const { from, $from, to, empty } = state.selection;
  if (empty) return !!type.isInSet(state.storedMarks ?? $from.marks());
  return state.doc.rangeHasMark(from, to, type);
}

export function currentLink(state: EditorState): string | null {
  const { $from, from, to } = state.selection;
  let href: string | null = null;
  const pick = (marks: readonly { type: MarkType; attrs: Record<string, unknown> }[]): void => {
    const link = marks.find((m) => m.type === schema.marks.link);
    if (link) href = link.attrs.href as string;
  };
  pick($from.marks());
  state.doc.nodesBetween(from, to, (node) => pick(node.marks));
  return href;
}

/**
 * What the keys do while a box of a list, a process or layers is written in
 * on the slide. Each says whether it did anything; when it did not, the key
 * does what it always does.
 */
export interface BoxKeys {
  /** Enter: the box is split where the cursor is (what is chosen goes). */
  split(before: RichText, after: RichText): boolean;
  /** Backspace at the very start of the box. */
  joinBack(content: RichText): boolean;
  /** Delete at the very end of the box. */
  joinNext(content: RichText): boolean;
  /** Tab, and Shift+Tab with `back`. */
  go(content: RichText, back: boolean): boolean;
}

/**
 * The keys of a box. Shift+Enter begins a new line of the text under the
 * heading, one level in, so it is drawn as it will be; Backspace at the start
 * of such a line joins it to the line above rather than moving it out.
 */
function boxKeymap(box: BoxKeys): Record<string, Command> {
  const content = (state: EditorState): RichText => docToRichText(state.doc);
  return {
    Enter: (state) => {
      const { from, to } = state.selection;
      return box.split(docToRichText(state.doc.cut(0, from)), docToRichText(state.doc.cut(to)));
    },
    'Shift-Enter': splitBlockAs(() => ({
      type: schema.nodes.paragraph!,
      attrs: { level: 1, list: 'none', numberStyle: null },
    })),
    Backspace: chainCommands((state) => {
      const { $from, empty } = state.selection;
      if (!empty || $from.parentOffset !== 0 || $from.index(0) !== 0) return false;
      return box.joinBack(content(state));
    }, baseKeymap.Backspace!),
    Delete: chainCommands((state) => {
      const { $from, empty } = state.selection;
      const last = $from.index(0) === state.doc.childCount - 1;
      if (!empty || !last || $from.parentOffset !== $from.parent.content.size) return false;
      return box.joinNext(content(state));
    }, baseKeymap.Delete!),
    Tab: (state) => box.go(content(state), false),
    'Shift-Tab': (state) => box.go(content(state), true),
  };
}

export interface TextEditor {
  view: EditorView;
  getContent(): RichText;
  run(command: Command): void;
  /** Puts the cursor this far into the text, with a line break between paragraphs; at the end when it is past it. */
  setCaret(offset: number): void;
  /** Writes another text in its place, as one change that its own «Angre» can take back. */
  setContent(content: RichText): void;
  destroy(): void;
}

export interface TextEditorOptions {
  mount: HTMLElement;
  content: RichText;
  /** Bold is not offered for the serif title font (brand manual). */
  allowBold: boolean;
  onChange?: (content: RichText) => void;
  onState?: (state: EditorState) => void;
  onEscape?: () => void;
  /**
   * The text is one line among several fields: Enter does this instead of
   * beginning a new paragraph, and Tab goes on to the next field.
   */
  onEnter?: () => void;
  /** The text is that of a box of a list, a process or layers (`BoxKeys`). */
  box?: BoxKeys;
  /**
   * The text keeps no format (a part of a figure with a form, which keeps
   * plain lines): the keys for marks and levels do nothing, and what is
   * pasted comes in without marks or lists.
   */
  plain?: boolean;
}

/** Keys that would make a format a plain text does not keep: taken, so the browser does not make it either. */
const FORMAT_KEYS = ['Mod-b', 'Mod-i', 'Mod-u', 'Shift-Mod-h'];

/** What is pasted into a plain text: its words and lines, without marks or lists; levels only in a box. */
function plainSlice(slice: Slice, levels: boolean): Slice {
  const strip = (fragment: Fragment): Fragment => {
    const nodes: PMNode[] = [];
    fragment.forEach((node) => {
      if (node.isInline) nodes.push(node.mark([]));
      else if (node.type === schema.nodes.paragraph) {
        const level = levels && Number(node.attrs.level) > 0 ? 1 : 0;
        nodes.push(
          node.type.create(
            { ...node.attrs, level, list: 'none', numberStyle: null },
            strip(node.content),
          ),
        );
      } else nodes.push(node.copy(strip(node.content)));
    });
    return Fragment.from(nodes);
  };
  return new Slice(strip(slice.content), slice.openStart, slice.openEnd);
}

export function createTextEditor(options: TextEditorOptions): TextEditor {
  const keys: Record<string, Command> = {
    'Mod-z': undo,
    'Mod-y': redo,
    'Shift-Mod-z': redo,
    'Mod-i': toggleMark(schema.marks.em!),
    'Shift-Mod-h': toggleMark(schema.marks.highlight!),
    Enter: splitBlockAs((node) => ({ type: node.type, attrs: node.attrs })),
    'Shift-Enter': insertBreak,
    Tab: indent,
    'Shift-Tab': outdent,
    Backspace: chainCommands(backspaceAtStart, baseKeymap.Backspace!),
    Escape: () => {
      options.onEscape?.();
      return true;
    },
  };
  if (options.onEnter) {
    keys.Enter = () => {
      options.onEnter?.();
      return true;
    };
    delete keys.Tab;
    delete keys['Shift-Tab'];
  }
  if (options.box) Object.assign(keys, boxKeymap(options.box));
  if (options.allowBold) keys['Mod-b'] = toggleMark(schema.marks.strong!);
  if (options.plain) {
    for (const key of FORMAT_KEYS) keys[key] = () => true;
    if (!options.box) {
      keys.Tab = () => true;
      keys['Shift-Tab'] = () => true;
    }
  }

  const state = EditorState.create({
    doc: richTextToDoc(options.content),
    plugins: [history(), keymap(keys), keymap(baseKeymap)],
  });
  const view = new EditorView(options.mount, {
    state,
    ...(options.plain
      ? { transformPasted: (slice: Slice) => plainSlice(slice, !!options.box) }
      : {}),
    dispatchTransaction(tr) {
      const next = view.state.apply(tr);
      view.updateState(next);
      if (tr.docChanged) options.onChange?.(docToRichText(next.doc));
      options.onState?.(next);
    },
  });
  options.onState?.(state);

  return {
    view,
    getContent: () => docToRichText(view.state.doc),
    run: (command) => {
      command(view.state, view.dispatch);
      view.focus();
    },
    setContent: (content) => {
      const doc = richTextToDoc(content);
      view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content));
    },
    setCaret: (offset) => {
      const doc = view.state.doc;
      let rest = Math.max(0, offset);
      let start = 0;
      let pos = doc.content.size - 1;
      for (let i = 0; i < doc.childCount; i++) {
        const paragraph = doc.child(i);
        if (rest <= paragraph.content.size) {
          pos = start + 1 + rest;
          break;
        }
        rest -= paragraph.content.size + 1;
        start += paragraph.nodeSize;
      }
      view.dispatch(view.state.tr.setSelection(TextSelection.create(doc, pos)));
    },
    destroy: () => view.destroy(),
  };
}

export { schema, toggleMark, undo, redo };
