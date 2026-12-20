// Dialogs: the import report, and project and logo settings.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ImportReport } from '../../shared/api';
import {
  cancelPdfImport,
  chooseClosingAnimation,
  chooseLogoFolder,
  chooseStartTheme,
  clearClosingAnimation,
  clearLogos,
  keepStartTheme,
  nameOf,
} from './actions';
import type { Orientation } from '../../shared/format/constants';
import { DEFAULT_STYLE, type ThemeStyle } from '../../shared/format/schema';
import { slideNumbers } from '../../shared/layout/slides';
import { OWN_START } from '../../shared/theme/own';
import { getTheme } from '../../shared/theme/theme';
import { OwnStyleEditor, StyleOptions, sameLook } from './StyleChoice';
import { useStore, type ImportLook, type LookChoice, type LookRequest } from './store';

function Dialog(props: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog${props.wide ? ' dialog-wide' : ''}`}
      onClose={props.onClose}
      onCancel={props.onClose}
    >
      <h2>{props.title}</h2>
      {props.children}
      <div className="dialog-actions">
        <button type="button" className="strong" onClick={props.onClose}>
          Lukk
        </button>
      </div>
    </dialog>
  );
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function ImportReportDialog(props: {
  report: ImportReport;
  sourceName: string;
  /** Slides that now play USN's closing animation by themselves. */
  closingSlides?: number[];
  onClose: () => void;
}) {
  const { report } = props;
  const setScene = useStore((s) => s.setScene);
  const project = useStore((s) => s.project);
  const html = useStore((s) => s.html);
  const bySlide = new Map<number, string[]>();
  for (const w of report.warnings) {
    bySlide.set(w.slide, [...(bySlide.get(w.slide) ?? []), w.message]);
  }
  const go = (slide: number): void => {
    const scene = project?.scenes.find((s) => s.imported?.slide === slide);
    if (scene) setScene(scene.id);
    props.onClose();
  };
  return (
    <Dialog title="Importen er ferdig" onClose={props.onClose} wide>
      <p>
        <strong>{props.sourceName}</strong> er importert som et utkast:{' '}
        {count(report.slides, 'lysark', 'lysark')}, {count(report.texts, 'tekst', 'tekster')},{' '}
        {count(report.images, 'bilde', 'bilder')}, {count(report.tables, 'tabell', 'tabeller')},{' '}
        {count(report.shapes, 'form', 'former')} og {count(report.videos, 'video', 'videoer')}.
        Notatene ble manus på {count(report.notes, 'lysark', 'lysark')}.
      </p>
      {html && (
        <p>
          Forelesningen er lagret som <strong>{nameOf(html)}</strong>. Det er den fila du redigerer
          fra nå av.
        </p>
      )}
      <p>
        Plasseringen er beholdt fra PowerPoint. Skrift og farger følger stilen du valgte. Se gjennom
        lysarkene, og bruk «Rydd opp lysarket» der noe står skjevt.
      </p>
      {props.closingSlides && props.closingSlides.length > 0 && (
        <p>
          USNs avslutningsanimasjon lå som video på lysark {props.closingSlides.join(' og ')}.
          Lysark har tatt vare på filmen, og lysarket spiller den nå av seg selv når det vises, uten
          knapper og uten lyd.
          {project &&
            !getTheme(project).brand &&
            ' Vil du ikke ha den med, slår du den av i fanen «Lysark».'}
        </p>
      )}
      {bySlide.size === 0 ? (
        <p>Alt innholdet kom med.</p>
      ) : (
        <>
          <h3>Dette må du se på</h3>
          <ul className="report-list">
            {[...bySlide.entries()]
              .sort((a, b) => a[0] - b[0])
              .map(([slide, messages]) => (
                <li key={slide}>
                  <button type="button" className="link-button" onClick={() => go(slide)}>
                    Lysark {slide}
                  </button>
                  <ul>
                    {messages.map((message, i) => (
                      <li key={i}>{message}</li>
                    ))}
                  </ul>
                </li>
              ))}
          </ul>
          <p className="hint">Merknadene står også på hvert lysark, under fanen «Lysark».</p>
        </>
      )}
    </Dialog>
  );
}

/** What each look means for each kind of file, in the lecturer's words. */
const LOOKS: Record<'pptx' | 'pdf', Record<ImportLook, { name: string; text: string }>> = {
  pptx: {
    keep: {
      name: 'Behold utseendet',
      text:
        'Lysarkene ser ut som i PowerPoint. Tekst og bilder kan flyttes og endres, men skriften blir ' +
        'Lysarks egen. Manus og kapitler følger med. Animasjoner og video i lysarkene følger ikke med. ' +
        'Utseendet hentes fra en PDF av presentasjonen: PowerPoint lager den i bakgrunnen, eller ' +
        'Lysark bruker en PDF med samme navn som ligger ved siden av, eller LibreOffice lager den.',
    },
    theme: {
      name: 'Gjør om til ny stil',
      text:
        'Innholdet settes inn i stilen du velger under. Manus, kapitler, tabeller og video følger med. ' +
        'Det som må lages på nytt, står i en rapport etterpå.',
    },
  },
  pdf: {
    keep: {
      name: 'Behold utseendet',
      text:
        'Lysarkene ser ut som sidene i PDF-en. Tekst og bilder kan flyttes og endres, men skriften blir ' +
        'Lysarks egen.',
    },
    theme: {
      name: 'Gjør om til ny stil',
      text:
        'Teksten og bildene settes inn i stilen du velger under. Streker, former og bakgrunn fra ' +
        'PDF-en følger ikke med.',
    },
  },
};

/** The two shapes a slide can have, in the lecturer's words. */
const SHAPES: Record<Orientation, { name: string; text: string; why: string }> = {
  landscape: {
    name: 'Liggende (16:9)',
    text: 'For skjerm, prosjektor og vanlige videoer.',
    why: 'Sidene i fila er liggende.',
  },
  portrait: {
    name: 'Stående (9:16)',
    text: 'For mobil, og for videoer til TikTok, Reels og Shorts.',
    why: 'Sidene i fila er stående.',
  },
};

/**
 * Asks how the slides of a file that is being imported are to look, and
 * which style and shape they are to have; for a new, empty project only the
 * style and the shape. All the choices are free. The style is the one new
 * lectures begin with (in «Innstillinger»), until the lecturer says
 * otherwise. The shape the pages of the file have is recommended, and chosen
 * until the lecturer says otherwise; a new project is lying until then.
 */
export function LookDialog({ request }: { request: LookRequest }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [look, setLook] = useState<ImportLook>('keep');
  const start = useStore((s) => s.startTheme);
  const own = start.own ?? OWN_START;
  const [wanted, setStyle] = useState<ThemeStyle>(start.style);
  const [shape, setShape] = useState<Orientation>(request.recommended ?? 'landscape');
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  const answer = (choice: LookChoice | undefined): void => {
    useStore.getState().setLookRequest(null);
    request.resolve(choice);
  };
  const kind = request.kind;
  // Pages that keep their look are light where they are light: text on them cannot be.
  const keeps = kind !== 'new' && look === 'keep';
  const dark = getTheme({ theme: { style: wanted, own } }).onPicture !== undefined;
  const style = keeps && dark ? DEFAULT_STYLE : wanted;
  const styles = (
    <fieldset className="look-choice">
      <legend className="look-question">Hvilken stil skal de ha?</legend>
      {keeps && (
        <p className="look-why">
          Stilen gir teksten og nye lysark skrift og farger. Er fila laget i USNs mal, passer stilen
          «USN» best.
        </p>
      )}
      <StyleOptions
        group="import-style"
        value={style}
        own={own}
        onChange={setStyle}
        aboutOwn="Farger og skrift velger du under «Innstillinger»."
        {...(keeps ? { notDark: 'Kan ikke velges når lysarkene beholder utseendet.' } : {})}
      />
    </fieldset>
  );
  const shapes = (
    <fieldset className="look-choice">
      <legend className="look-question">Hvilken form skal de ha?</legend>
      {request.recommended && <p className="look-why">{SHAPES[request.recommended].why}</p>}
      <div className="look-row">
        {(['landscape', 'portrait'] as const).map((choice) => (
          <label key={choice} className="look-option">
            <input
              type="radio"
              name="import-shape"
              checked={shape === choice}
              onChange={() => setShape(choice)}
            />
            <span>
              <strong>
                {SHAPES[choice].name}
                {request.recommended === choice && (
                  <span className="look-recommended">Anbefalt</span>
                )}
              </strong>
              <span>{SHAPES[choice].text}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
  return (
    <dialog
      ref={ref}
      className="dialog look-dialog"
      onCancel={(event) => {
        event.preventDefault();
        answer(undefined);
      }}
    >
      <h2>Hvordan skal lysarkene se ut?</h2>
      <p>
        <strong>{request.name}</strong>
      </p>
      {kind !== 'new' && (
        <fieldset className="look-choice">
          <legend className="field-label">Velg fritt. Innholdet er det samme.</legend>
          <div className="look-row">
            {(['keep', 'theme'] as const).map((choice) => (
              <label key={choice} className="look-option">
                <input
                  type="radio"
                  name="import-look"
                  checked={look === choice}
                  onChange={() => setLook(choice)}
                />
                <span>
                  <strong>{LOOKS[kind][choice].name}</strong>
                  <span>{LOOKS[kind][choice].text}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {styles}
      {shapes}
      <p className="hint">
        Stilen kan du bytte når som helst, under «Innstillinger». Formen gjelder hele forelesningen
        og kan ikke endres etterpå.
      </p>
      <div className="dialog-actions">
        <button type="button" onClick={() => answer(undefined)}>
          Avbryt
        </button>
        <button
          type="button"
          className="strong"
          onClick={() =>
            answer({
              look,
              theme: style === 'egen' ? { style, own } : { style },
              orientation: shape,
            })
          }
        >
          {kind === 'new' ? 'Lag forelesningen' : 'Importer'}
        </button>
      </div>
    </dialog>
  );
}

/** Shown while a PDF is imported. It cannot be closed, only stopped. */
export function PdfImportDialog() {
  const progress = useStore((s) => s.pdfProgress);
  const [stopping, setStopping] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  if (!progress) return null;
  const stop = (): void => {
    setStopping(true);
    cancelPdfImport();
  };
  return (
    <dialog
      ref={ref}
      className="dialog pdf-import"
      onCancel={(event) => {
        // Escape stops the import; the dialog goes away when the import has let go.
        event.preventDefault();
        stop();
      }}
    >
      <h2>{/\.pptx$/i.test(progress.name) ? 'Importerer PowerPoint' : 'Importerer PDF'}</h2>
      <p>
        <strong>{progress.name}</strong>
      </p>
      <p role="status">
        {stopping
          ? 'Avbryter …'
          : progress.preparing
            ? 'Lager en kopi av presentasjonen som PDF, så lysarkene kan beholde utseendet sitt. Det kan ta et minutt …'
            : progress.pages > 0
              ? `Importerer side ${progress.page} av ${progress.pages} …`
              : 'Leser PDF-fila …'}
      </p>
      {progress.pages > 0 ? (
        <progress max={progress.pages} value={progress.page - 1} />
      ) : (
        <progress />
      )}
      <div className="dialog-actions">
        <button type="button" onClick={stop} disabled={stopping}>
          Avbryt
        </button>
      </div>
    </dialog>
  );
}

/** "3", "3 og 7", "3, 5 og 7". */
function listed(numbers: number[]): string {
  const last = numbers[numbers.length - 1];
  return numbers.length < 2 ? `${last ?? ''}` : `${numbers.slice(0, -1).join(', ')} og ${last}`;
}

/** The style of the whole project. It can be changed at any time: nothing on the slides is moved. */
function StyleChoice() {
  const project = useStore((s) => s.project)!;
  const update = useStore((s) => s.update);
  const start = useStore((s) => s.startTheme);
  const { style } = project.theme;
  // Chosen for the first time, an own style is the one the lecturer has made for new lectures.
  const own = project.theme.own ?? (style === 'egen' ? OWN_START : (start.own ?? OWN_START));
  const theme = style === 'egen' ? { style, own } : { style };
  const starts = sameLook(theme, start);
  const [told, setTold] = useState(false);
  const numbers = slideNumbers(project.scenes);
  const playsClosing = project.scenes.flatMap((scene, i) =>
    scene.closingAnimation && !scene.repeat ? [numbers[i]!] : [],
  );
  return (
    <fieldset className="look-choice style-choice">
      <legend className="field-label">Stil på lysarkene</legend>
      <StyleOptions
        group="project-style"
        value={style}
        own={own}
        onChange={(choice) => {
          setTold(false);
          update((d) => {
            d.theme.style = choice;
            if (choice === 'egen') d.theme.own = own;
          });
        }}
      />
      {style === 'egen' && (
        <OwnStyleEditor
          own={own}
          onChange={(next, hold) => {
            setTold(false);
            update(
              (d) => {
                d.theme.own = next;
              },
              hold,
              hold !== undefined,
            );
          }}
        />
      )}
      <div className="style-start">
        {!starts && (
          <button
            type="button"
            onClick={() => {
              // An own style that is not the one in use here is left as it is for new lectures.
              chooseStartTheme({ ...start, ...theme });
              setTold(true);
            }}
          >
            Bruk denne stilen på nye forelesninger
          </button>
        )}
        <span className="ok" role="status">
          {starts && told && 'Nye forelesninger begynner med denne stilen fra nå av.'}
        </span>
      </div>
      <p className="hint">
        Du kan bytte når du vil. Innholdet og plasseringen blir som før. Bilder endrer seg ikke.
        Lysark som har beholdt utseendet fra en fil, har som regel bakgrunnen som bilde, og den blir
        også som før.
      </p>
      {style !== 'ren' && playsClosing.length > 0 && (
        <p className="warning">
          Lysark {listed(playsClosing)} spiller fortsatt USNs avslutningsanimasjon. Du slår den av i
          fanen «Lysark».
        </p>
      )}
    </fieldset>
  );
}

/** The style new lectures and imports begin with. */
function StartStyle() {
  const start = useStore((s) => s.startTheme);
  const own = start.own ?? OWN_START;
  // What was chosen last is written down also when the dialog is closed at once.
  useEffect(() => keepStartTheme, []);
  return (
    <section>
      <h3>Nye forelesninger</h3>
      <fieldset className="look-choice style-choice">
        <legend className="field-label">Stil på lysarkene</legend>
        <StyleOptions
          group="start-style"
          value={start.style}
          own={own}
          onChange={(style) =>
            chooseStartTheme(style === 'egen' ? { style, own } : { ...start, style })
          }
        />
        {start.style === 'egen' && (
          <OwnStyleEditor
            own={own}
            onChange={(next) => chooseStartTheme({ style: 'egen', own: next })}
          />
        )}
        <p className="hint">
          Nye forelesninger begynner med denne stilen, også de du importerer fra PowerPoint og PDF.
          Du kan velge en annen når du lager dem, og bytte når som helst.
        </p>
      </fieldset>
    </section>
  );
}

export function SettingsDialog(props: { onClose: () => void }) {
  const project = useStore((s) => s.project);
  const logo = useStore((s) => s.logo);
  const update = useStore((s) => s.update);
  // USN's logo and closing animation belong to USN's style, and to a slide that plays the animation.
  const usesUsn =
    !project || getTheme(project).brand || project.scenes.some((scene) => scene.closingAnimation);
  const anyLogo = logo.nb.light || logo.nb.dark || logo.en.light || logo.en.dark;
  const found = (set: { light: boolean; dark: boolean }): string =>
    set.light && set.dark
      ? 'funnet (lilla og hvit)'
      : set.light
        ? 'bare lilla funnet'
        : set.dark
          ? 'bare hvit funnet'
          : 'ikke valgt';
  return (
    <Dialog title="Innstillinger" onClose={props.onClose} wide>
      {project && (
        <section>
          <h3>Denne forelesningen</h3>
          <label className="field">
            <span className="field-label">Tittel</span>
            <input
              type="text"
              value={project.meta.title}
              onChange={(e) =>
                update((d) => {
                  d.meta.title = e.target.value;
                }, 'meta-title')
              }
            />
          </label>
          <StyleChoice />
          <label className="field">
            <span className="field-label">Språk på knapper og hjelpetekster i HTML-fila</span>
            <select
              value={project.meta.language}
              onChange={(e) =>
                update((d) => {
                  d.meta.language = e.target.value as 'nb' | 'en';
                })
              }
            >
              <option value="nb">Bokmål</option>
              <option value="en">Engelsk</option>
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={project.export.keepScript}
              onChange={(e) =>
                update((d) => {
                  d.export.keepScript = e.target.checked;
                })
              }
            />
            Ta med manuset i HTML-fila
          </label>
          <p className="hint">
            Manuset vises aldri når fila åpnes i nettleseren. Det ligger i fila for at du skal kunne
            redigere den på en annen maskin også, og den som leter i koden til fila, kan finne det.
            Uten haken blir manuset bare på denne maskinen.
          </p>
        </section>
      )}
      {!project && <StartStyle />}
      {usesUsn && (
        <>
          <section>
            <h3>USNs logo</h3>
            <p>
              Velg mappa der USNs logopakke er pakket ut. Lysark finner hovedlogoen i lilla og hvit,
              på norsk og engelsk, kopierer filene uendret og plasserer logoen nede til venstre
              etter designmanualen. Logoen kan ikke endres i programmet.
            </p>
            <ul className="logo-status">
              <li className={logo.nb.light && logo.nb.dark ? 'ok' : 'hint'}>
                Norsk logo: {found(logo.nb)}
              </li>
              <li className={logo.en.light && logo.en.dark ? 'ok' : 'hint'}>
                Engelsk logo: {found(logo.en)}
              </li>
            </ul>
            <div className="button-row">
              <button type="button" onClick={() => void chooseLogoFolder()}>
                Velg mappa med logopakka
              </button>
              {anyLogo && (
                <button type="button" onClick={() => void clearLogos()}>
                  Fjern logoen
                </button>
              )}
            </div>
          </section>
          <section>
            <h3>USNs avslutningsanimasjon</h3>
            <p>
              Filmen der USNs logo tegnes opp, slik den ligger på siste lysark i USNs
              PowerPoint-mal. Lysark tar vare på en kopi, helt uendret, og avslutningslysark kan
              spille den av seg selv: én gang, uten knapper og uten lyd. Importerer du en
              forelesning som har den, plukkes den opp automatisk.
            </p>
            <ul className="logo-status">
              <li className={logo.closing ? 'ok' : 'hint'}>
                {logo.closing
                  ? `Avslutningsanimasjon: funnet (${Math.round(logo.closing.seconds)} sekunder)`
                  : 'Avslutningsanimasjon: ikke valgt'}
              </li>
            </ul>
            <div className="button-row">
              <button type="button" onClick={() => void chooseClosingAnimation()}>
                Velg videofila
              </button>
              {logo.closing && (
                <button type="button" onClick={() => void clearClosingAnimation()}>
                  Fjern animasjonen
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </Dialog>
  );
}
