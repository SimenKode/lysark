// The form of a quiz in the side panel: what is asked, the answers and which
// of them are right, and the explanation. The quiz on the slide draws itself
// from it. Nothing is ever filled in by the program; what is missing is said.
import { useEffect, useRef, useState } from 'react';
import type { EditorState } from 'prosemirror-state';
import { isEmptyRichText, richText } from '../../shared/format/factory';
import type { QuizElement, Scene } from '../../shared/format/schema';
import {
  QUIZ_FONT_SIZE,
  QUIZ_OPTIONS,
  answerStepOf,
  canAnswer,
  choicesOf,
  hasSeveralRight,
  missingParts,
  type QuizPart,
} from '../../shared/layout/quiz';
import { quizFit, quizFontsReady, type QuizFit } from '../../shared/render/quiz';
import { Icon } from './Icon';
import { RichTextField } from './RichTextField';
import { renderContext } from './SceneView';
import { TextToolbar } from './TextToolbar';
import { NumberField, Segmented, useElementUpdate } from './fields';
import { addAnswerStep, newQuizOption } from './ops';
import type { TextEditor } from './richtext/editor';
import { useStore } from './store';

/** What is missing, in one sentence, and what it means for the students. */
function missingText(quiz: QuizElement, missing: QuizPart[]): string {
  const names: Record<QuizPart, string> = {
    question: 'spørsmålet',
    answers: 'minst to svar med tekst',
    right: quiz.form === 'trueFalse' ? 'om det er sant eller usant' : 'hvilket svar som er riktig',
  };
  const said = missing.map((part) => names[part]);
  const last = said.pop()!;
  const all = said.length > 0 ? `${said.join(', ')} og ${last}` : last;
  return `Quizen mangler ${all}.${canAnswer(quiz) ? '' : ' Studentene kan ikke svare før det er på plass.'}`;
}

/** How the text fits its box, as it is drawn on the slide. */
function useFit(el: QuizElement): QuizFit {
  const project = useStore((s) => s.project)!;
  const logo = useStore((s) => s.logo);
  const [fit, setFit] = useState<QuizFit>({ scale: 1, fits: true });
  const { theme, meta } = project;
  useEffect(() => {
    const ctx = renderContext(project, logo);
    let alive = true;
    const tell = (): void => {
      if (alive) setFit(quizFit(ctx, el));
    };
    tell();
    void quizFontsReady(ctx).then(tell);
    return () => {
      alive = false;
    };
    // Only what decides how the text is drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el, theme, meta.language]);
  return fit;
}

export function QuizFields({ el, scene }: { el: QuizElement; scene: Scene }) {
  const update = useElementUpdate(el.id);
  const updateScene = useStore((s) => s.updateScene);
  const asked = useStore((s) => s.askedField);
  const askForField = useStore((s) => s.askForField);
  const fit = useFit(el);
  /** The fields that are there, by what they are asked for with. */
  const fields = useRef(new Map<string, TextEditor>());
  const keep =
    (name: string) =>
    (editor: TextEditor | null): void => {
      if (editor) fields.current.set(name, editor);
      else fields.current.delete(name);
    };
  // The answers share one toolbar, which works on the one that was written in last.
  const answerEditor = useRef<TextEditor | null>(null);
  const [answerState, setAnswerState] = useState<{ id: string; state: EditorState } | null>(null);

  useEffect(() => {
    if (asked?.elementId !== el.id) return;
    const editor = fields.current.get(asked.field) ?? fields.current.get('question');
    editor?.view.focus();
    editor?.view.dom.scrollIntoView({ block: 'nearest' });
    askForField(null);
  }, [asked, el.id, askForField]);

  const missing = missingParts(el);
  const several = hasSeveralRight(el);
  const step = answerStepOf(scene, el.id);
  const full = el.options.length >= QUIZ_OPTIONS.max;
  const letter = (index: number): string => String.fromCharCode(65 + index);

  const addOption = (): void => {
    const option = newQuizOption();
    update<QuizElement>((quiz) => {
      quiz.options.push(option);
    });
    askForField({ elementId: el.id, field: option.id });
  };
  /** Enter in an answer: on to the next, and after the last one a new one, when there is something in it. */
  const onFrom = (index: number): void => {
    const next = el.options[index + 1];
    if (next) askForField({ elementId: el.id, field: next.id });
    else if (!full && !isEmptyRichText(el.options[index]!.content)) addOption();
  };
  const moveOption = (from: number, to: number): void =>
    update<QuizElement>((quiz) => {
      const [option] = quiz.options.splice(from, 1);
      quiz.options.splice(to, 0, option!);
    });

  return (
    <>
      {missing.length > 0 && <p className="warning">{missingText(el, missing)}</p>}
      <Segmented
        label="Type"
        value={el.form}
        options={[
          ['choice', 'Flervalg'],
          ['trueFalse', 'Sant eller usant'],
        ]}
        onChange={(form) =>
          update<QuizElement>((quiz) => {
            quiz.form = form;
          })
        }
      />
      <div className="field quiz-text">
        <span className="field-label">Spørsmål</span>
        <RichTextField
          label="Spørsmål"
          value={el.question}
          editorRef={keep('question')}
          onChange={(question) =>
            update<QuizElement>((quiz) => {
              quiz.question = question;
            }, 'quiz-question')
          }
        />
      </div>
      {el.form === 'trueFalse' ? (
        <Segmented
          label="Riktig svar"
          value={el.answer === undefined ? '' : el.answer ? 'true' : 'false'}
          options={[
            ['true', 'Sant'],
            ['false', 'Usant'],
          ]}
          onChange={(answer) =>
            update<QuizElement>((quiz) => {
              quiz.answer = answer === 'true';
            })
          }
        />
      ) : (
        <div className="field">
          <span className="field-label">Svar</span>
          <div className="quiz-answers">
            <TextToolbar
              editor={answerEditor}
              state={answerState?.state ?? null}
              simple
              idle="Klikk i et svar for å skrive i det"
            />
            <ol className="quiz-form">
              {el.options.map((option, index) => {
                const name = `Svar ${letter(index)}`;
                return (
                  <li key={option.id}>
                    <span className="quiz-form-letter" aria-hidden="true">
                      {letter(index)}
                    </span>
                    <RichTextField
                      label={name}
                      value={option.content}
                      editorRef={(editor) => {
                        keep(option.id)(editor);
                        if (editor) return;
                        // The toolbar lets go of a field that is gone.
                        setAnswerState((now) => (now?.id === option.id ? null : now));
                      }}
                      onActive={(editor, state) => {
                        answerEditor.current = editor;
                        setAnswerState({ id: option.id, state });
                      }}
                      onEnter={() => onFrom(index)}
                      onChange={(content) =>
                        update<QuizElement>((quiz) => {
                          const target = quiz.options.find((one) => one.id === option.id);
                          if (target) target.content = content;
                        }, `quiz-answer-${option.id}`)
                      }
                    />
                    <div className="quiz-form-row">
                      <label className="check">
                        <input
                          type="checkbox"
                          aria-label={`${name} er riktig`}
                          checked={option.correct}
                          onChange={(e) =>
                            update<QuizElement>((quiz) => {
                              const target = quiz.options.find((one) => one.id === option.id);
                              if (target) target.correct = e.target.checked;
                            })
                          }
                        />
                        Riktig
                      </label>
                      <button
                        type="button"
                        className="icon-only"
                        disabled={index === 0}
                        aria-label={`Flytt svar ${letter(index)} opp`}
                        title="Flytt opp"
                        onClick={() => moveOption(index, index - 1)}
                      >
                        <Icon name="up" />
                      </button>
                      <button
                        type="button"
                        className="icon-only"
                        disabled={index === el.options.length - 1}
                        aria-label={`Flytt svar ${letter(index)} ned`}
                        title="Flytt ned"
                        onClick={() => moveOption(index, index + 1)}
                      >
                        <Icon name="down" />
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={el.options.length <= QUIZ_OPTIONS.min}
                        aria-label={`Fjern svar ${letter(index)}`}
                        onClick={() =>
                          update<QuizElement>((quiz) => {
                            quiz.options = quiz.options.filter((one) => one.id !== option.id);
                          })
                        }
                      >
                        Fjern
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="button-row">
            <button type="button" disabled={full} onClick={addOption}>
              Legg til svar
            </button>
          </div>
          <span className="field-hint">
            {full && `En quiz har høyst ${QUIZ_OPTIONS.max} svar. `}
            {canAnswer(el) &&
              (several
                ? 'Flere svar er riktige: Studenten velger alle og trykker «Svar».'
                : 'Ett svar er riktig: Studenten trykker på det.')}
            {canAnswer(el) &&
              choicesOf(el).length < el.options.length &&
              ' Et svar uten tekst vises ikke for studentene.'}
          </span>
        </div>
      )}
      <div className="field quiz-text">
        <span className="field-label">Forklaring</span>
        <RichTextField
          label="Forklaring"
          value={el.explanation ?? NO_TEXT}
          editorRef={keep('explanation')}
          onChange={(explanation) =>
            update<QuizElement>((quiz) => {
              if (isEmptyRichText(explanation)) delete quiz.explanation;
              else quiz.explanation = explanation;
            }, 'quiz-explanation')
          }
        />
        <span className="field-hint">
          Vises når studenten har svart riktig, eller når svaret vises.
        </span>
      </div>
      <NumberField
        label="Skriftstørrelse"
        value={el.fontSize ?? QUIZ_FONT_SIZE}
        min={14}
        max={120}
        onChange={(value) =>
          update<QuizElement>((quiz) => {
            quiz.fontSize = value;
          }, 'size')
        }
      />
      {!fit.fits ? (
        <p className="warning">
          Teksten får ikke plass, selv om den er gjort mindre. Dra quizen større på lysarket, eller
          skriv kortere.
        </p>
      ) : (
        fit.scale < 1 && (
          <p className="hint">
            Teksten er gjort mindre for å få plass. Dra quizen større på lysarket for å få større
            tekst.
          </p>
        )
      )}
      <div className="group">
        {step >= 0 ? (
          <p className="hint">
            Svaret vises i steg {step + 1}: i videoen, og når du går videre med piltasten.
          </p>
        ) : (
          <>
            <p className="warning">Svaret vises ikke i videoen.</p>
            <div className="button-row">
              <button type="button" onClick={() => updateScene((s) => addAnswerStep(s, el.id))}>
                Legg til steget som viser svaret
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

/** One and the same each time, so that an empty field is not seen as changed. */
const NO_TEXT = richText();
