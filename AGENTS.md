# AGENTS.md

Rules for anyone (human or agent) working in this repository. They are the
owner's decisions; do not relax them without asking him.

## What this is

A standalone desktop program for lecturers at USN (University of
South-Eastern Norway). A lecture is **one HTML file** that the lecturer
opens, edits and saves in Lysark, and that students open in a browser.
Lysark also makes a video of it (MP4, or a GIF for short clips) with
recorded voice-over. A lecture the lecturer already has as PPTX or PDF is
turned into HTML once, and is edited as HTML after that. The slides have a
neutral style, light or dark, or USN's visual identity when the lecturer
chooses it. Targets: Windows 11 and Linux Mint / Ubuntu.

**The users are lecturers, not developers** (the owner, 22.11.2026). The
owner is one of them and speaks for them. Everything a lecturer meets
must be understandable without training: plain words, the same word for
the same thing everywhere, no jargon from the code. When a name or a
flow would make a lecturer hesitate, that is a defect.

The project is self-contained and lives in `lysark/`, with its own git
repository. Do not read, search or change anything outside this folder,
and never describe or add anything from outside it here. It is not part
of any other project the owner has.

It is the owner's private project (he said so on 23.11.2026): he
publishes it himself, as a private person, and uses it privately. It is
not made, owned or endorsed by USN, and nothing in the repository may
say or suggest that it is.

## Language

- Talk to the owner in Norwegian bokmål.
- The program's user interface, and the player UI in exported HTML, is in
  Norwegian bokmål.
- Owner-facing documents (`README.md`, everything in `docs/`) are in
  Norwegian bokmål.
- Code, identifiers, code comments, commit messages and this file are in
  English.
- What the code calls a scene is called **lysark** in everything the
  owner or a student reads: the interface, the player, the documents
  (decided by the owner 22.11.2026; "scene" confused people). Identifiers
  in code stay `scene`.

## Licences

- Lysark itself is licensed GPL-3.0-or-later (`LICENSE`), chosen by the
  owner 22.11.2026, with an additional permission that keeps exported
  presentations out of the GPL (`EXPORT-EXCEPTION.md`). Do not change
  either without asking him. The rules below about what may be linked in
  are the owner's and are stricter than the GPL requires; they stand.
- Only open-source software under a free licence. No paid or freemium
  frameworks, libraries, services or subscriptions, and nothing that is
  "free of charge" under a proprietary licence.
- Check the licence of every dependency before adding it, and record it in
  `docs/stakk.md` (name, version, licence, why it is needed). A dependency
  that is not in that table must not be in `package.json`.
- Code that is linked into the program must be permissively licensed (MIT,
  BSD, ISC, Apache-2.0, MPL-2.0, OFL for fonts). GPL/LGPL software is
  allowed only as a separate executable the program starts (FFmpeg).
- Already rejected, do not reintroduce: GSAP (proprietary "no charge"
  licence), Remotion (source-available, not free), `ffmpeg-static`
  (GPL npm package that would be linked in), Clearface and Maison Neue
  (licensed fonts).

## No licensed material in git

Never commit: licensed fonts, USN logo files, the owner's lectures or
recordings, photos or illustrations from USN or third parties, FFmpeg
binaries. `merkevare/`, `eksempler/` and `vendor/ffmpeg/` are git-ignored
for this reason.

- Fonts in the repository: Liberation Serif and Liberation Sans only
  (SIL OFL 1.1), unmodified, with their licence file.
- The USN logo is used only from the original files the owner supplies. It
  is never redrawn, traced, recoloured, cropped, boxed or given effects.
  If the files are missing, the program says so; it does not substitute
  anything.
- The same goes for USN's closing animation (the film where the logo is
  drawn). It is kept, unchanged, in the program's settings folder, never
  in a project folder, a test fixture or git, and never recreated in
  code. Tests use a test pattern made by FFmpeg.

## Finished work only

- Every delivery is a finished, usable product on its own. No stubs, no
  placeholder screens, no "coming soon", no demo or sample content shipped
  in the program, no commented-out half features.
- If something cannot be done properly yet, leave it out entirely and say
  so, rather than faking it.
- Report results truthfully: what was tested, on which system, and what
  was not.

## Never invent subject-matter values

The lectures are civil-engineering teaching material. Never make up
figures, formulas, standards references, material properties, dates or
chart data. Content comes only from the owner's files and input. Animation
templates start empty and are filled in by the owner through a form. Test
fixtures use obviously neutral content ("A", "B", 1, 2, 3), never
plausible-looking engineering data.

## USN's style follows USN's profile

A new project is neutral; USN's style (`'ren'`) is a choice (the owner,
20.12.2026, see "Style is a theme" below). In USN's style the program has
the same colours, shapes and kinds of typeface as USN's visual profile, so
that what it makes fits in at USN. The program's own windows have them only
while a lecture in USN's style is open; otherwise they are neutral, in the
colours of the neutral light style (the owner, 20.12.2026: "Hovedstilen til
programmet skal være som KI forelesningen, og at USN stilen er noe man kan
aktivere"). `styles.css` holds both sets of colours, and `App.tsx` says
which on the root element (`data-look`). The program's icon is neutral. USN's own
manual is at <https://brandpad.io/usn/>; read it there when a design
decision needs it. **No copy, summary or digest of that manual is kept
in this repository** (the owner, 23.11.2026: a summary was removed).
Write down what Lysark does, not what the manual says. When a reference
video or a request conflicts with the profile, raise it with the owner
instead of choosing silently.

## Architecture invariants

- One project format (scenes -> elements -> timeline) is read by the
  editor, the HTML player and the video export. No output has its own
  private copy of the content.
- **The HTML file is the document** (the owner, 20.12.2026: "når man har
  konvertert pptx til HTML, så skal man bruke lysark til å redigere HTML").
  The start page has "Åpne HTML-fil" and "Ny forelesning" first; the
  import is below them. "Lagre" writes the same HTML file, and nothing
  else is asked for. There is no "Eksporter HTML".
  - An HTML file holds the media put together and the voice as AAC, so
    behind each file lies a **work folder** with the project, the
    recordings as they were made and the original media
    (`src/main/documents.ts`). It lies in the program's settings folder,
    and the lecturer is never asked where. A project folder from before
    0.7.0 still works, and can be given an HTML file ("Lag HTML-fil").
  - What ties the two together is a mark in the head of the file
    (`lysark-lagring`), random and new each time it is written. The same
    mark: the work folder holds what the file was made from. Another mark:
    the file has been changed elsewhere, and **the file is what counts**;
    it is unpacked into a new folder. A copy of a file gets a folder of
    its own, and a moved file is followed. A file that has been changed
    elsewhere while it is open is never written over without asking.
  - The work folder is written first, then the file, through a temporary
    file that is renamed. What cannot be written says so, and what the
    lecturer did is kept.
  - Nothing in a work folder is deleted by the program. "Rydd i gamle
    arbeidsmapper" under "Fil" moves folders no file needs to the waste
    bin, after a yes.
- **The manuscript is never shown in the HTML file** (the owner,
  20.12.2026: it is only of use while recording, which is done in Lysark):
  no panel, no key, not on paper. It lies in the file, so that the lecture
  can be read in on another machine, and "Ta med manuset i HTML-fila" in
  "Innstillinger" leaves it out (`Project.export.keepScript`). The
  interface says that whoever has the file can find it.
- The time line at the bottom of the HTML file can be dragged (the owner,
  20.12.2026). It has a gap where a chapter begins, and a box that says
  which slide one is at. While it is dragged, slides are only passed over:
  nothing is fetched from the web, no film starts and nothing glides
  (`passing` in `src/player/player.ts`). The help button there is a sign
  only, with its name for screen readers.
- A project is lying (16:9, a stage of 1920 x 1080) or upright (9:16,
  1080 x 1920; the owner asked for it on 26.11.2026, for videos to phones).
  The shape is chosen when the project is made, in the dialog at import
  and for a new, empty project, and stays for that project. At import
  Lysark recommends the shape the pages of the file have, and both
  choices are always there. The size of the stage is never a constant:
  it comes from the project (`stageOf` in
  `src/shared/format/constants.ts`), and everything follows it, the
  editor, the player, the recording window, the "Lær mer" box and the
  video. A page of another shape than the slide is put in whole,
  centred, never cut.
- Style is a theme. Switching theme never changes the content of a
  project; content refers to theme roles, not to raw colours or fonts.
- A project has one of four styles (`Project.theme.style`): neutral light
  (`lys`), neutral dark (`mork`), USN's (`ren`) and the lecturer's own
  (`egen`). In the interface they are called «Lys», «Mørk», «USN» and «Egen
  stil», and the word for them is always «stil», never «tema». The owner
  asked for the neutral ones on 20.12.2026 ("Lag både nøytralt mørkt og lyst
  tema"), and that they are what one gets: "USN tema er valgfritt, men
  lys/mørk er default"; and the same evening that the style can be chosen in
  «Innstillinger», an own one too ("lys, mørk, USN, custom"). A new project
  and an import begin with the style the lecturer has chosen for new
  lectures in «Innstillinger» (kept in the program's settings), and with
  neutral light until then (`DEFAULT_STYLE`); projects from before format 21
  keep USN's. What is USN's is shown in the interface only where the style
  is USN's. The neutral styles are USN's style without what is USN's: their
  own colours
  (`src/shared/theme/colors.ts`), one typeface, and no logo and no brand
  shapes. A slide keeps what it asks for (`showLogo`, `decoration`), so
  USN's style can be taken back. The style is chosen at import, for a new
  project and in «Innstillinger», and can be changed at any time; nothing on
  a slide is moved by it.
  - Colours are looked up in `theme.colors`, never in `PALETTE`, and by
    what they are used for: `area`, `line` or `text`. On the dark style
    every area is dark and all text is light, whatever names the content
    uses. `tests/styles.test.ts` checks every pair that can meet; a colour
    that is changed must pass it.
  - In an own style the lecturer chooses light or dark ground, a main
    colour, a colour to highlight with, and titles with or without serifs
    (the owner's choice, 20.12.2026). Everything else is worked out in
    `src/shared/theme/own.ts` and nowhere else: a colour gets its hue from
    the lecturer's, and is as light as the colour of the same name in the
    neutral style, so contrast is kept whatever is chosen. The lecturer's two
    colours are used exactly when everything on them can be read, and are
    otherwise moved as little as needed, and the dialog says so. A new pair
    of colours in render code must be added to `pairsOf` there, and to the
    tests. Body text has no serifs: the program has no bold Liberation Serif.
  - Pictures do not change with the style. On the dark style what stands on
    a picture is drawn in the light style's colours
    (`src/shared/layout/pictures.ts`), and a picture that can be seen
    through gets the light ground it was made for.
  - Style sheets hold the values of USN's style, and another style gives
    its own through `themeVars` (`src/shared/theme/theme.ts`).
  - Sizes of titles are given for USN's title font. The neutral title font
    is wider and is drawn at 83 per cent (`titleFit`), so a title takes the
    same room.
- Rendering is a pure function of (project, theme, time). Render code
  never reads the wall clock, uses unseeded randomness or depends on the
  network. This is what makes frame-by-frame video export exact.
- Exported HTML is a single file that works offline. It makes no request
  to any server on its own, with one exception the owner asked for
  (22.11.2026, after trying the two-stage version): a YouTube video he
  has put in is shown as YouTube's player, embedded in the slide, not as
  a still picture with a "play from YouTube" button. It is fetched when
  the slide it stands on is shown (or the "Lær mer" panel it stands in
  is opened), never before, and is taken away when the viewer moves on
  (`activateWebFrames` in `src/shared/render/scene.ts`). In a file
  opened straight from disk YouTube refuses to play, so there the still
  picture stays and its button opens YouTube. Other content from the
  web (links, other embedded pages) is still fetched only when the
  viewer activates it, until the owner says otherwise.
- The program collects nothing. It contacts the network only when the
  owner asks for it in the media dialog (decided 22.11.2026):
  - a search he types and sends to Wikimedia Commons, and the download of
    the picture he chooses (`commons.wikimedia.org`,
    `upload.wikimedia.org`, `thumb.wikimedia.org`);
  - a search he types and sends to Openverse, and the download of the
    picture he chooses (`api.openverse.org`, and that host only: the
    search, the gallery and the picture itself all come from it, so the
    collections Openverse searches are never contacted). Added
    25.11.2026 under the leave below. Openverse's terms ask that the
    program says it uses Openverse and is not endorsed by it, and they say
    Openverse does not check the licences itself; the tab says both
    (`src/main/openverse.ts`);
  - the still picture of a YouTube link, when he presses "Hent
    forhåndsbilde" (`i.ytimg.com`).

  These hosts are an allow-list enforced in the main process; nothing
  else may be contacted. Nothing happens in the background, at start-up
  or without a click. No information about the owner, the machine or the
  project is sent: only the search words and the program's name and
  version. Render code and the export are unchanged by this: no network.
  The preview window is the one place that can load what the owner has
  embedded, exactly as a student's browser would, and only on a click.
  The list in code is `ALLOWED_HOSTS` in `src/main/commons.ts`; it and
  this section must always say the same.
- The owner has said (22.11.2026) that other sources of pictures in the
  public domain are welcome too. That is leave to add such a source, not
  a blanket opening: each new host is named here and in `ALLOWED_HOSTS`,
  the same rules apply to it (only on his click, only the search words),
  its licences are filtered and credited as for Commons, and he is told
  which source was added.
- Tests never contact the network. Where a test needs Wikimedia or
  YouTube, the test answers for it. Every test that starts the program
  starts it with `OFFLINE` from `tests/fixtures/offline.ts`, which makes
  every host name outside the machine impossible to look up. The same
  goes for a throwaway script that starts the program to look at
  something: on 22.11.2026 such a script opened a "Lær mer" box in the
  preview, and the YouTube player in it was fetched for real.
- The program uses the microphone only while the owner records in the
  recording window. It uses the camera only there too, and only when the
  owner has switched "Kamera" on in that window (the owner asked for the
  camera on 25.11.2026; until then it was never used). It is off until he
  switches it on, and closed when the window closes. The main process
  grants "media" (sound and pictures) only to the program's own window
  (`allowRecordingDevicesOnly` in `src/main/index.ts`). Recordings and
  films are stored in the project folder and sent nowhere. Tests record
  from Chromium's built-in fake microphone and fake camera, never from
  real ones.
- A recording is a film of what the lecturer did (the owner, 25.11.2026:
  "som et vanlig videoopptak"). In the recording window the lecturer goes
  on, back and to any slide, and the recording never stops for it. Each
  stretch on a slide is a take with its own sound file
  (`src/shared/audio/session.ts`). A take on a slide further on than the
  recording has been is that slide's own sound. A take on a slide the
  recording has already passed becomes a **repeat**: a scene of its own in
  the list (`Scene.repeat`), standing where it happened, so video and
  "Spill av" show the slides in the order they were shown. A repeat has
  its own sound, step times, events, manuscript and camera place, but
  what it shows is always that of the slide it repeats: `followRepeats`
  (`src/shared/layout/repeats.ts`) is called from the store's `update`
  after every change, and the editor never lets a repeat's content be
  changed (`RepeatStage.tsx`). A repeat is not a slide to the lecturer or
  the student: slides are counted with `slideNumbers`
  (`src/shared/layout/slides.ts`), never by their index, and in the HTML
  player nobody turns to a repeat by hand; only "Spill av" shows it. The
  clock knows which steps were already on a slide when the lecturer came
  back to it, and never shows a step the lecturer did not come to
  (`stepClock` in `src/shared/render/clock.ts`).
- Chapters are a name on the slide a chapter begins on (`Scene.chapter`).
  They come from the sections of a PowerPoint file and the bookmarks of a
  PDF, and are shown in the list of slides, the slide menu of the
  recording window, the contents list of the HTML player and as chapters
  of the video file (`chapters` in `src/shared/layout/slides.ts`).
  They are made with a button beside «Nytt lysark» and from the menus of
  the list (the owner, 20.12.2026: it was not intuitive how). All moving of
  slides and chapters goes through `src/shared/layout/order.ts`: a heading
  stays where it is when slides pass it, a chapter never begins on a
  repeat, and one with nothing left in it is taken away, with a notice.
  That a chapter is folded in the list is the editor's own state, never
  stored. The kind of slide `section` is called «Kapittelside», never
  «Seksjon».
- A chapter page follows its chapter (the owner, 21.12.2026: «Siden følger
  kapittelet»). A text box can show the number or the name of the chapter
  it stands in (`TextElement.field`); one function writes them after every
  change (`followChapters` in `src/shared/layout/chapters.ts`, called from
  the store's `update`), and what is drawn knows only the text. Typing in
  the name box renames the chapter; the number box cannot be typed in, and
  says why. «Skriv selv» makes either an ordinary box. «Nytt kapittel» puts
  in such a page where the chapter begins; «Start kapittel her» puts in
  none. Pages made before are changed only on the lecturer's word («La
  nummer og navn følge kapitlene»), all of them in one step.
- A new slide is made from a layout or from one of the lecturer's own
  templates (the owner, 21.12.2026: «Med maler mener jeg som i PP»).
  «Nytt lysark» gives «Tittel og tekst» at once; the arrow beside it opens
  the gallery. The layouts are code (`src/shared/layout/layouts.ts`), take
  only types from the format, refer to roles and palette names only, and
  have no box across USN's brand shapes or the logo, lying or upright; a
  new layout must pass `tests/maler.test.ts`. The front, chapter and
  closing pages are chosen by the lecture's style when the slide is put in,
  and are never changed after: in USN's style they leave room for the brand
  shapes, in every other style they are laid out as in the owner's talk and
  ask for none (`layoutDecoration`). A slide made from one is ordinary
  elements. In the interface the words are «oppsett» (built in),
  «mal» and «Dine maler» (the lecturer's own), «hjelpetekst» and «Velg
  bilde»; never "template", "layout" or "placeholder".
  - What a box is for (`TextElement.hint`) and a place for a picture
    (`type: 'slot'`) are shown only where the slide is edited
    (`RenderContext.placeholders`, set by the editor's stage and the
    gallery, never by the HTML file, the video, paper, the list or
    «Forhåndsvis»). Students are shown nothing of them and nothing is read
    out. A picture chosen for a place takes its id and is put in whole.
  - Own templates lie in the program's settings folder (`maler/`, their
    pictures and films in `maler/media/` under names made from their
    content; `src/main/slideTemplates.ts`), never in a project or in git.
    They are files the lecturer has not checked: each is read like a
    project and left out quietly when it cannot be. A template is used only
    for slides of its own shape. «Slett malen» asks first, and says that it
    cannot be undone. The interface shows their pictures through the
    `lysark-media` scheme's host `maler`, which serves that folder only.
- The camera circle is the lecturer's face in a circle on the slide. One
  film runs through a whole recording, however the lecturer moves between
  the slides: it is made in a thread of its own
  (`src/renderer/src/audio/filmWorker.ts`), every picture is given the
  recording's own time, and it is handed to the main process a piece at a
  time. The sound of each take points into that film (`Asset.camera`,
  whose `offset` is negative for every take but the first), so
  whatever cuts the sound cuts the film with it; where the circle stands
  belongs to the slide (`Scene.camera`), and a move made while reading is
  an event with a time (`camera-move`). The clock says which picture of
  the face is shown and where (`cameraAt` in
  `src/shared/render/clock.ts`). The circle is in the video (MP4) only:
  not in the HTML file and not in a GIF (the owner's choice, 25.11.2026).
  The video export lays it on top of the picture of the slide itself
  (`src/shared/render/cameraDraw.ts`), and the interface draws the same
  circle with CSS; change the two together.
- A recording is saved in the background (the owner, 26.11.2026). The
  recording window closes at once, and the job lays its takes on the
  project as it is when the job is done, as one change
  (`src/renderer/src/actions.ts`). While it runs the lecturer can edit;
  a new recording, the exports, another project and closing the program
  wait, and say why. The selection is never changed under the
  lecturer's hands.
- Whatever stops the videos on a slide in the recording window must
  leave the camera circle alone (`videos()` in `Recorder.tsx`). On
  26.11.2026 the circle turned out to have stood still after every
  first change of slide for that reason; the film itself was never
  touched.
- FFmpeg is a separate program that Lysark starts (`src/main/ffmpeg.ts`),
  never linked in and never in git. One fixed build is fetched by
  `tools/fetch-ffmpeg.mjs` with its checksum checked, placed in
  `vendor/ffmpeg/`, and shipped next to the program with its licence text
  and a link to its source. To change the build, change it there and in
  `docs/stakk.md`, and tell the owner.
- Lysark hands FFmpeg on under the GPL, so every release carries
  FFmpeg's source as files of its own, not only as a link (the owner,
  23.11.2026): `npm run fetch:ffmpeg-source` fetches the FFmpeg source
  at the exact commit, the build scripts at the exact tag and a note,
  into `vendor/ffmpeg/source/`. Attach all three to the release. A
  release without them is not finished.
- The look of an imported file is the lecturer's free choice, made in a
  dialog at import (the owner, 25.11.2026): the slides **keep the look
  they have**, or are **made over into the theme** ("Gjør om til ny
  stil"), in the style the lecturer chooses in the same dialog. Keeping
  the look is what is chosen until the lecturer says otherwise. Slides that
  keep their look have a style too, for the colours and typeface of their
  text and for new slides; it cannot be dark (nor an own one with a dark
  ground) when they are imported, since their pages are light. Both
  choices must stay there for PowerPoint files and for PDFs. Either way
  the text is text that can be edited, in the program's own fonts (the
  owner chose that over an exact picture of the page).
  - A PDF that keeps its look: its text and pictures are elements, and
    the rest of the page lies behind them as a picture
    (`src/importer/pdf.ts`). Made over: the same elements on the theme's
    surface, in its fonts and colours, without the page's own background.
  - A PowerPoint file made over is the import there has always been
    (`src/importer/pptx.ts`). One that keeps its look is imported by way
    of a PDF of it, because Lysark cannot draw a PowerPoint slide as
    PowerPoint does: PowerPoint makes the PDF where it is installed
    (Windows); otherwise a PDF with the same name next to the file, not
    older than it, is used; otherwise LibreOffice makes it; otherwise the
    lecturer is asked for a PDF (`src/main/office.ts`). The lecturer is
    told where the look came from. Names, manuscript and chapters come
    from the PowerPoint file itself (`src/importer/pptxSlides.ts`).
  - PowerPoint and LibreOffice are programs the lecturer has installed.
    Like FFmpeg they are separate programs that Lysark starts; unlike
    FFmpeg they are never shipped, fetched or required. They work on a
    copy of the file, show no window, and nothing is sent anywhere.
    PowerPoint is not open source; the owner chose to let Lysark ask it,
    since it is the lecturer's own program and nothing of it is taken in.
    This is the one exception to the rule about open-source software, and
    it covers starting an installed office program for this, nothing else.
- Files the owner opens are untrusted input. An exported HTML file that
  is opened as a project is read as text and never run; its project is
  validated like any project file, and media land only in the new
  project's `media/` folder under names made from their own content
  (`src/importer/html.ts`).
- pdf.js is built in for PDF import, but the font and character-map
  folders of its package are never shipped (their licences have not been
  taken in; see `docs/stakk.md`). A test checks the build for them.
- All sound in a project is mono WAV, 48 kHz, 16 bit. A recording is never
  changed: editing changes the list of clips that point into it
  (`src/shared/audio/edit.ts`). Time is computed by one clock
  (`src/shared/render/clock.ts`) that the video export, "Spill av" in the
  HTML player and the editor's sound panel all use.
- What the lecturer opens and plays while reading a slide in (a "Lær mer"
  box, a video file) is kept as events on the slide, with times like the
  steps' (`Scene.events`). The clock says what is open and where each
  film stands at any time; the video export and "Spill av" follow it.
  Whatever cuts or stretches a slide's sound moves the events with the
  steps.
- A mark on a picture (a numbered point with a legend, or a label with
  a line) is an element of its own, so it can come in at a step and have
  "Lær mer" content, but it belongs to its picture. One function keeps
  them together after every change (`followMarks` in
  `src/shared/layout/marks.ts`, called from the store's `update`): the
  marks' places are always worked out from the picture, never moved
  along by whoever moves the picture. How a mark and a legend look
  depends on other elements than themselves (the number, the picture's
  choice of marks, the marks a legend lists), so the editor never
  reuses their drawn nodes (`canReuse` in `SceneView.tsx`).
- A free figure is not a kind of element. It is ordinary elements that
  are grouped (`Element.group`), and lines and arrows whose ends are
  fastened to other elements (`startAt`, `endAt` on a shape). The owner
  chose this on 25.11.2026: a figure is made on the slide itself, of the
  shapes that were there already, not in a window of its own. Each part
  is still an element, so it can come in at a step and have "Lær mer"
  content. A fastened line is still an ordinary line with a box; one
  function lays it right after every change (`followFigures` in
  `src/shared/layout/groups.ts`, called from the store's `update`), so
  the render code, the HTML player and the video export never look at
  groups or at what a line is fastened to. In the interface the word is
  "Grupper" and "Del opp gruppen" (the owner's choice, as in PowerPoint).
- A line or an arrow can run through points between its ends (the
  owner, 26.11.2026: "fritt kan plassere og forme streker mellom bokser
  med snapping", and "feste strek til strek for å bygge nettverk med
  t-kryss"). The whole path lies on the line as `points`, fractions of
  its box, the way a curve's do; without them a line is the diagonal it
  always was. An end is fastened to a box, by itself or at one of its
  four fastening points, or to a place along another line (a
  T-junction); a ring of lines fastened to each other is refused.
  `followFigures` still lays everything right, lines that others are
  fastened to first, and what is drawn still knows only the box and the
  points. In the interface the words are "strek", "pil", "punkt" (on a
  line) and "festepunkt" (on a box); never "node" for a point on a line.
- The figure "Nettverk" is a figure with a form where **the form says
  what there is, and the lecturer says where it is**: the form lists
  nodes and connections, `followTemplates` makes and takes away their
  shapes and lines, and never lays out anew where a node stands or how a
  connection runs. Only "Ordne nodene" does that. A row is a "node" or a
  "kobling".
- A figure with a form (list, process, layers, comparison, time axis, bar
  diagram, line diagram) is drawn by its form, not by hand (the owner's choice, 25.11.2026: "skjemaet
  styrer"). The figure element (`type: 'figure'`) holds the form and a
  frame and shows nothing; what is seen are ordinary shapes (and, for the
  text of an event on a time axis, ordinary text boxes) that carry `of`,
  made, laid out and taken away by one function after every change
  (`followTemplates` in `src/shared/layout/templates.ts`, called from the
  store's `update` before `followFigures`). What is drawn knows only the
  shapes and text boxes. The one thing in the render code that knows of
  forms is the order the parts are read in by assistive technology: one
  row of the form at a time (`rowOrder` in `src/shared/layout/rows.ts`,
  used by `readingOrder` in `src/shared/render/scene.ts`; that file is
  kept free of the format's checking code, so the exported HTML file
  does not grow by it). "Gjør om til fri figur" takes the form
  away for good and leaves the parts as a group. A row of a form is never
  called "steg" in the interface (that word is the steps of a slide): it
  is a "boks", a "lag", a "kolonne" or a "hendelse". The template for
  events in order is called "Tidsakse" (the owner's choice, 26.11.2026):
  "Tidslinje" is the tab under the slide.
- A list works as SmartArt does (21.12.2026): the figure «Liste»
  stands as «Liste», «Rad», «Rutenett» or «Syklus»
  (`FigureElement.arrangement`), and «Oppsett» moves a figure between
  those, «Prosess» and «Lag» without losing a box, its id or its text.
  Where the boxes stand is worked out in `src/shared/layout/lists.ts`, all
  of the same size. Every box of a list, a process and layers has a heading
  and text under it (`text`, `detail`). All boxes of a figure have one size
  of text, the largest that fits, measured where the slide is edited, in
  fixed steps, and stored (`fittedSize`, `src/renderer/src/figureFit.ts`),
  so the player, the video and paper never measure; a size the lecturer
  sets wins. The lecturer writes straight in the boxes: Enter splits a box,
  Backspace and Delete join two, Tab goes on, and each box made or taken
  away is one step of «Angre». An empty box says «Tekst» where the slide is
  edited only, through `RenderContext.placeholders`, like the hint of a
  text box. «Gjør om til liste» makes loose boxes the parts of a list and
  keeps their ids; lines between them go, from the steps too. The figures
  are chosen in a gallery of drawings («Figur»). In the interface the words
  are «Oppsett» and «boks», never "node" or "element".
- A diagram is such a figure whose form is a table of numbers (the
  owner's choices, 26.11.2026: a small table in the properties that takes
  what is pasted from a spreadsheet; standing bars and lines; a line
  diagram's points stand where their x says). Its parts are worked out in
  `src/shared/layout/charts.ts`: bars are rectangles, numbers and names
  are text boxes, and a line is one shape of the kind "curve". A new
  diagram has no numbers, and none are ever made up: axes follow the
  numbers the lecturer writes, bars always include zero, and a point
  that cannot be drawn truthfully is left out, never moved. Numbers are
  read and written the Norwegian way (`parseNumber`, `formatNumber`).
  For those who cannot see it, the numbers are in the HTML as a table
  that is read and not shown. `charts.ts` takes only types from the
  format, like `rows.ts`.
- A line diagram has numbers along its axis, with each point where its x
  says, or names, with the same distance between the points
  (`FigureElement.along`, `rowsByName` and `setAlong` in `charts.ts`). The
  owner first chose numbers only, and added names on 26.11.2026, when a
  file from PowerPoint showed that PowerPoint's ordinary line chart has
  names and was lost at import.
- A chart in a PowerPoint file becomes such a diagram when it is made
  over into the theme and Lysark can draw it truthfully (the owner's
  choice, 26.11.2026): standing bars side by side, and lines
  (`src/importer/chart.ts`). A line chart with numbers along its axis
  has its points placed by them; one with names keeps the names. Every
  other chart stays what it was, and PowerPoint stores no picture of a
  chart, so such a chart is gone from the slide, with a note. A line
  chart with dates along its axis is not made over: where its points
  stand would have to be made up. A presentation that keeps its look
  keeps its charts in the picture of the page; the owner chose that too
  (26.11.2026).
- A step does one of four things (the owner's choices, 26.11.2026): it
  brings elements in, marks them, takes them away, or zooms
  (`Step.kind`). An element that comes in has a movement (`StepAction
  .effect`: toned in, glided in, grown, drawn, counted up, or there at
  once). The program proposes the one that suits the element when a step
  is made, and the lecturer can choose another, and the speed
  (`src/shared/layout/steps.ts`). Steps that were there before keep what
  they had. One function says what the steps have done at any moment,
  by hand or by the clock (`movesFrom` in
  `src/shared/render/timeline.ts`), and one draws it
  (`applySceneMoves`); the HTML player, the video export and the
  recording window all use both, so they move alike. A step that zooms
  has no elements and is never taken away for being empty (`stepStands`;
  use it wherever empty steps are removed). Everything on a slide lies in
  one layer (`.ls-zoom`), which a zoom makes larger; the slide itself
  keeps its size and cuts what goes outside. What lies on top of the
  slide without being part of it (the "Lær mer" box, the camera circle)
  is outside that layer. Where the slide is edited it is never zoomed:
  a frame shows the part (`ZoomFrame.tsx`), so what is chosen stands
  where its handles are drawn.
- A quiz is an element (`type: 'quiz'`; the owner asked for it on
  20.12.2026 and chose the design the same evening): multiple choice with
  one or more right answers, or true or false. The student answers in the
  HTML file, learns at once whether it is right, can try again, and sees
  the explanation. **Nothing a student answers is stored or sent**, and
  nothing on the page says which answer is right before it is shown: the
  right answers are kept beside the page, never in its markup, and a test
  checks that the drawn HTML is the same whichever answer is right. That
  the answers lie in the file is known, and the README says so. A step of
  the kind `answer` shows the answer; `movesFrom` says how far it has come,
  so the player, «Spill av», the recording window and the video show it
  alike. Every quiz that is put in or copied gets its own answer step, and
  an answer step never comes before the step that brings its quiz in.
  Text that does not fit is made smaller by measuring a hidden copy in
  fixed steps (`src/shared/render/quiz.ts`), so it is the same everywhere
  it is drawn. On paper a quiz stands unanswered, with a page of answers
  at the end. The edges of its cards are among the pairs in `pairsOf`
  (`own.ts`). The quiz files in `src/shared/layout` and `src/player` take
  only types from the format. In the interface the words are «Quiz»,
  «Svar», «Forklaring» and «viser svaret».
- A figure in a "Lær mer" box is fetched from a slide (the owner's
  choice, 25.11.2026): it is made on a slide, with the tools that are
  there, and the builder puts a copy of it in the box (a block of the
  kind `figure`; `figuresOn` and `fetchFigure` in
  `src/shared/layout/fetch.ts`). What can be fetched is what the lecturer
  made as one thing: a group (a figure with a form is one) and a picture
  with marks. The copy is its own: the slide can change or go without it,
  and "Hent på nytt" replaces it. It is only drawn: it has no steps, and
  the format lets nothing in it carry "Lær mer" content, and no video or
  "+ Lær mer" button (`DrawnElement`). It is drawn by the code that draws
  a slide (`renderDrawing` in `src/shared/render/scene.ts`), in stage
  pixels, and made to fit the box (`fitDrawings` in
  `src/shared/render/more.ts`). A box that holds a figure is wider than
  other boxes, so the figure can be read (the owner's choice, 26.11.2026;
  `popoverWish`). The box drawn on the slide for the video
  fits it when the box is placed, never later, so the picture does not
  wait for the window. The text rules of a box stop at the box's own text
  and tables (`:is(.lm-text, .lm-table)` in `MORE_CSS`), so that a figure
  in it looks as on the slide; keep them from reaching into `.lm-stage`.
- Music and other sound that run under several slides lie on the
  lecture's own tracks (`Project.tracks`), each clip fastened to a slide.
  One piece of code mixes them into the sound, with the music lowered
  under the voice (`src/shared/audio/mix.ts`): the video export, the
  HTML export and the editor's playback all use it, so they sound the
  same. The program ships no music. In an exported HTML file the tracks
  are one sound file for the whole lecture, lowered under the voice but
  without it, and the slides' files carry only the voice: while it
  plays, the music is the clock of "Spill av", so it has no gap where
  the slide changes (the owner's known fault, fixed 26.11.2026).
- A slide without sound stands as long as its own number says
  (`Scene.seconds`, "Tid uten lyd" in the interface; the owner,
  26.11.2026, could not find how to change it when it was a pause in the
  sound panel). A slide can be left out of the video and "Spill av"
  (`Scene.skip`): it takes no time there, and a student who turns the
  pages by hand still sees it. A recording that jumps forward over
  slides without sound leaves those out and says so. The clock decides
  both (`sceneDuration`, `schedule` in `src/shared/render/clock.ts`).
- Files in a project's media folder that nothing uses are never deleted
  by the program. "Rydd i arbeidsmappa" under "Fil" moves them to the
  system's waste bin after a yes, and never one that the project, the
  saved project or anything "Angre" can bring back uses.
- The interface reads project media with `fetch` to draw and play sound.
  The `lysark-media` scheme must therefore stay CORS-enabled and answer
  with `Access-Control-Allow-Origin` (`src/main/index.ts`). Without it
  only recordings made in the same session (still in memory) are drawn
  and played, which is how the fault went unseen until 23.11.2026. A
  test reads a recording that was not made in the session.

## Commands

- `npm run dev` starts the program for development.
- `npm run typecheck` must be clean.
- `npm test` builds and runs every test, including the `e2e-*` files that
  start the whole program without showing a window (`LYSARK_HIDDEN=1`).
  Never show windows on the owner's screen from tests. A window that is
  not shown draws only about once a second, so anything in those tests
  that follows an animation needs a generous timeout.
- A test must never put anything on the owner's screen, an error box
  included. An error in the main process ends the program when it runs
  without windows, instead of showing Electron's box that waits for an
  answer (`HIDDEN` in `src/main/index.ts`; `tests/e2e-quiet.test.ts`
  checks it). On 26.11.2026 such a box stood on the owner's screen five
  times before this was in place: a test's clean-up closed the main
  window just as the preview was going. When a clean-up hangs, look for
  the process that is left (`pgrep -f 'user-data-dir=/tmp/[l]ysark-'`),
  see what it shows (`wmctrl -lp`), and stop it by its number.
- `npm run fetch:ffmpeg` fetches FFmpeg into `vendor/ffmpeg/` (about
  350 MB of downloads, once). `tests/e2e-sound.test.ts` needs it and is
  skipped without it; the `dist:*` scripts fetch it when it is missing.
- `npm run dist:linux` and `npm run dist:win` package the program into
  `release/`.
- `eksempler/` holds the owner's real lectures (never in git).
  `tests/real-files.test.ts` imports all of them, and
  `tests/real-screens.test.ts` saves a picture of every scene of one of
  them (see the comment at its top). Compare against the owner's own PDF
  exports before and after any change to the importer.
  `eksempler/fra-powerpoint/diagram.pptx` is not a lecture: PowerPoint
  made it in the Windows VM, with a chart of test numbers on each slide
  (`tools/vm/diagrammer.ps1`), and `tests/real-charts.test.ts` says what
  the importer is to make of each. Make it anew when the importer is to
  be tried on other charts.

- `tools/windows-vm.py` drives the owner's Windows 11 test VM; read its
  header before using it, and never press Enter on text you did not type.
  The VM has no way out but its screen, so a file is fetched from it by
  showing it there as pictures that `tools/windows-vm.py read` reads off
  screenshots (`tools/vm/ut.ps1`).
  A file copied from the CD image is marked read-only there, as it would
  be for a lecturer who copies a project from a CD; saving takes that
  mark off (`writeProjectFile` in `src/main/projectIo.ts`), since
  Windows will not replace such a file.
  The owner has said (22.11.2026) that you may set up a microphone in
  that VM yourself (the libvirt domain's sound input), so that recording
  can be tried on Windows. That leave covers the microphone and nothing
  else in the VM's configuration.
- **Canvas is not part of the plan** (the owner, 26.11.2026: "Canvas er
  irrelevant"). Nothing is tried there, by anyone, and it is not listed
  as untested or as something that remains. No agent, script or
  automation is ever used there.

## Working with the owner

- `HANDOFF.md` is the owner's page: what Lysark can do now, what he has
  decided, what is needed from him, what comes next, and the start
  message for the next chat. Read it at the start of a session and keep
  it true. **Keep it short and easy to read** (he asked for that,
  22.11.2026): no logs, no test details, no long tables. What was built
  and tried in detail, and his feedback word for word, goes into
  `docs/historikk.md`, which is the log.
- A box with round corners that scrolls uses the narrow scrollbar
  (`roundScrollCss` in `src/shared/render/css.ts`, and the same rules
  for the dialogs and the builder in `styles.css`). An ordinary
  scrollbar lies across the round corners; the owner saw that on the
  "Lær mer" box on 26.11.2026.
- Buttons never end in "…" (the owner, 22.11.2026). A button that opens
  a file dialog says what happens ("Velg fil og eksporter"). Icons are
  the program's own line drawings in `src/renderer/src/Icon.tsx`; no icon
  library is taken in. The header of that file says where an icon stands
  alone, where it stands with text, and where there is only text; follow
  it. The native menu bar keeps "…" where an entry opens a dialog.
- "Lær mer" is a box that pops out beside its element, on top of the
  slide. It never pushes the slide aside, in the player or in the
  builder's preview (`placePopover` in `src/shared/render/more.ts`).
- Motion is in how things answer, and in the steps the lecturer makes;
  the program never moves subject matter by itself. All of it is left
  out under `prefers-reduced-motion`. What is to be in the video is a
  pure function of time.
- In the interface, the same thing has one name. The owner chose these
  on 22.11.2026: "Lær mer" (never "utdyping"), "Innhold" for what a
  "Lær mer" panel holds (never "byggestein"), "Nettside" for an embedded
  page (never "innbygging"), and "Rydd opp lysarket". From 20.12.2026 a
  lecture is a "forelesning" and its file an "HTML-fil" (never "prosjekt"
  or "eksport", except for a "prosjektmappe" from before). The zip with
  everything, for moving the recordings to another machine, is "Lagre som
  én fil med opptakene".

- The one who leads a session designs; the building is done by
  subagents that run on Opus (the owner, 26.11.2026: "Bruk opus for
  utførelse av ditt design"). Give each a design that is decided, one
  at a time where they would touch the same files, and look at what
  comes back before it is pushed.
- Ask design questions together and early, each with one recommendation.
  Do not start building a delivery before its questions are answered.
  The answers so far are in `docs/sporsmal-leveranse-1.md` and
  `docs/sporsmal-videre.md`; the plan built on them is `docs/plan.md`.
- The owner has allowed commits on `main` as each tested step is done,
  and pushing them to the repository as you go, without asking each time
  (22.11.2026). Push `main` to `origin` only: no force push, no other
  branches or remotes. The repository is public now, so a push is a
  publication: look at what a commit holds before it goes. (The history was rewritten and force-pushed
  once, on his word, on 23.11.2026, before the repository was opened.
  That was that one time; the rule stands.)
- `SimenKode/lysark-gammel` is the repository as it was before the
  history was rewritten (23.11.2026). It is private and holds what was
  taken out. Never push to it, fetch from it or copy anything from it;
  the owner deletes it when he chooses.
- The repository is on GitHub as `SimenKode/lysark`, and it is **public**:
  the owner opened it on 23.11.2026, after the history had been gone
  through and rewritten. Do not change its visibility, create other
  remote repositories or publish anything (releases, packages) unless
  the owner asks. He asked for a release on 22.11.2026 (version 0.2.0),
  on 23.11.2026 (version 0.3.0), on 25.11.2026 (version 0.4.0) and
  twice on 26.11.2026 (versions 0.5.0 and 0.6.0), on 20.12.2026
  (version 0.7.0) and again the same evening (version 0.8.0), and on
  21.12.2026 (version 0.9.0): each is a release with the packaged
  program for Linux and Windows (from 0.4.0 the Windows installer too)
  and FFmpeg's source. Make a new
  release only when he asks for one.
- The README is the front page for lecturers (the owner, 25.11.2026):
  installation first, then how the program is used, with pictures, in
  plain words. Nothing about deliveries or development there; that
  belongs in `docs/utvikling.md`. It describes what the latest release
  holds, not what is only in the code: what it says about a new feature
  goes out with the release that has it. Its pictures (`docs/bilder/`)
  are taken by `tests/front-page.test.ts`, with test content, and never show USN's logo
  (a test that finds the owner's logo package on the machine draws the
  logo, so look at a picture before it is committed).
- Commits use the owner's GitHub no-reply address, set in this
  repository's git configuration. Never put his private e-mail address in
  a commit, a file or a request.
- Keep `docs/plan.md` and `docs/stakk.md` true when plans or dependencies
  change.
