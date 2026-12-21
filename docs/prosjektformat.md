# Prosjektformatet

Ett format leses av redigeringsprogrammet, HTML-spilleren og
videoeksporten. Den bindende beskrivelsen er koden i
`src/shared/format/schema.ts`, som også kontrollerer hver prosjektfil når
den åpnes og lagres. Denne fila forklarer tankegangen. Formatet har
versjonsnummer (nå 26), og eldre prosjekter løftes automatisk når de
åpnes (`src/shared/format/migrate.ts`).

## Tre prinsipper

1. **Innhold og stil er adskilt.** Et element sier «jeg er en tittel» og
   «jeg bruker serie 1», ikke «36 pt Times, #7800f0». Temaet oversetter
   roller til skrift, farge og strek. Å bytte stil endrer derfor
   ingenting i innholdet.
2. **Tidslinja består av steg.** Et steg er «nå kommer dette inn». I HTML
   går man til neste steg med tastetrykk. I video har hvert steg et
   tidspunkt, satt med tastetrykket under innspilling. Samme steg, to
   måter å gå gjennom dem på.
3. **Bildet er en ren funksjon av (prosjekt, tema, tid).** Ingenting i
   formatet er avhengig av klokka, tilfeldighet eller nett.

## På disk

Forelesningen er **én HTML-fil** (fra versjon 0.7.0). Den har spilleren,
skriftene og innholdet i seg. Bak hver HTML-fil har Lysark en
**arbeidsmappe** i programmets innstillinger, som foreleseren aldri blir
spurt om:

```
arbeid/MinForelesning-1a2b3c4d/
  prosjekt.json        innholdet (under)
  media/               bilder, lyd, video; filnavn etter innholdets sjekksum
  html-fil.json        hvilken HTML-fil mappa hører til, og merket i den
  lyd-til-html/        stemmen slik den er lagt i HTML-fila, så den ikke
                       må gjøres om på nytt hver gang
```

I HTML-fila ligger innholdet som tekst (`<script type="application/json"
id="lysark-data">`), og i hodet et merke (`<meta name="lysark-lagring">`)
som er nytt hver gang fila skrives. Er merket det samme som i
arbeidsmappa, brukes mappa. Er det et annet, er fila endret et annet
sted. Da gjelder fila, og den pakkes ut i en ny mappe
(`src/main/documents.ts`). Lyden i HTML-fila er AAC; opptakene slik de
ble gjort, ligger bare i arbeidsmappa.

En prosjektmappe fra før 0.7.0 virker som før, og kan få en HTML-fil.
«Lagre som én fil med opptakene» i Fil-menyen lager en zip av mappa, for
å flytte opptakene til en annen maskin.

## Oppbygging

Skissen under viser hovedtrekkene slik de ble tegnet før byggingen.
Noen detaljer ble enklere i den ferdige koden: formatet heter `lysark`,
tekst er avsnitt med nivå og listetype, farger på elementer er navn fra
profilpaletten, og hvert lysark har egne valg for profilformer og logo.
Importert tekst kan ha med seg det PowerPoint bestemte: størrelse per
listenivå (`levelScale`), linjeavstand (`lineHeight`), avstand før
avsnitt (`spaceBefore`) og innrykk (`indent`), alle målt i forhold til
tekstens skriftstørrelse. «Stilens størrelse» og «Rydd opp lysarket»
fjerner dem igjen. Avsnitt kan ha bokstav- eller romertallsnummerering
(`numberStyle`), og tekstbiter kan være senket eller hevet (`script`).
Former kan ha egne tekstmarger, justering og dreid tekst, tabeller egne
cellemarger, og bilder kan blandes med det som ligger under (`blend`,
brukt for håndskrift).
En video som er en lenke til en videoside, tegnes som et kort med
stillbildet sitt (`poster`) når det finnes.
Figurer med skjema kom i format 11; diagrammer er ikke i formatet ennå.
Lyd kom i format 4.

## Format 26: lister, og overskrift og tekst i hver boks

```ts
type FigureElement = ElementBase & {
  template: 'list' | 'process' | 'layers' | /* ... som før */;
  arrangement?: 'column' | 'row' | 'grid' | 'cycle';  // bare liste; uten: under hverandre
  fittedSize?: number;      // skriftstørrelsen boksene er tilpasset, når foreleseren ikke har valgt
  // ... som før
};
type ShapeElement = ElementBase & {
  // ... som før
  hint?: string;            // hjelpetekst i en tom boks, vises bare i Lysark
};
```

- Figuren «Liste» har fire oppsett: «Liste» (under hverandre), «Rad»,
  «Rutenett» og «Syklus». I «Oppsett» står også «Prosess» og «Lag», og en
  figur flyttes mellom de seks uten at en boks eller tekst går tapt; det er
  figurens `template` og `arrangement` som endres. Hvor boksene står, regnes
  ut i `src/shared/layout/lists.ts`: like store, med like mellomrom, inne i
  rammen. Et rutenett har to kolonner for to og fire bokser og ellers opptil
  tre, med en ufullstendig siste rad i midten. I en syklus står boksene rundt
  en ellipse, den første øverst, med en pil fra hver boks til den neste og
  fra den siste tilbake til den første.
- I hver boks i en liste, en prosess og lag er `text` overskriften og
  `detail` teksten under. Med tekst under er overskriften halvfet og teksten
  litt mindre. En boks som er skrevet på flere linjer før format 26, leses
  med den første linja som overskrift; ingenting skrives om ved løftingen.
- Alle boksene i en figur har samme skriftstørrelse: den største, ikke over
  malens egen (36 for en liste, 30 for en prosess og lag), der teksten i
  hver boks får plass uten at et ord deles. Den måles der lysarket
  redigeres, i faste steg, og lagres i `fittedSize`, så HTML-fila, videoen
  og papiret tegner nøyaktig det samme uten å måle. Uten `fittedSize` brukes
  malens egen. En størrelse foreleseren velger (`fontSize`), går foran.
- En tom boks i en liste har `hint` («Tekst»), som vises dempet der
  lysarket redigeres og ellers ikke, på samme måte som hjelpeteksten i en
  tekstboks i format 25.
- «Gjør om til liste» gjør løse bokser om til en liste: boksene blir
  figurens deler og beholder sin id, så stegene og «Lær mer» står som før.
  Streker og piler mellom dem tas bort, også fra stegene.

## Format 25: oppsett og maler, og kapittelsider som følger kapitlene

```ts
type TextElement = ElementBase & {
  // ... som før
  hint?: string;                              // hjelpetekst, vises bare i Lysark
  field?: 'chapterNumber' | 'chapterName';    // følger kapittelets nummer eller navn
};
type SlotElement = ElementBase & {
  type: 'slot';                               // sted for et bilde som ikke er valgt
  hint?: string;
};
```

- En tom tekstboks med hjelpetekst viser hjelpeteksten dempet der lysarket
  redigeres, og ingenting i HTML-fila, i videoen, på papir, i de små
  bildene i lista og i «Forhåndsvis». Skjermlesere leser den ikke.
  Hjelpeteksten blir liggende når det skrives i boksen, så den kommer
  tilbake når boksen tømmes.
- Et sted for et bilde tegnes som en stiplet ramme med «Velg bilde» der
  lysarket redigeres, og ellers ikke i det hele tatt. Bildet som velges,
  får stedets id, så stegene står som før, og legges helt inne i rammen,
  midt i, uten å kuttes.
- En boks med `field` viser nummeret eller navnet på kapittelet den står
  i, og skrives om etter hver endring (`followChapters` i
  `src/shared/layout/chapters.ts`). Nummeret er det kapittelet har blant
  kapitlene som har en kapittelside med nummer. Skrives det i navneboksen,
  får kapittelet det navnet. «Skriv selv» tar `field` bort, og boksen
  beholder det den viser.
- Oppsettene et nytt lysark kan lages fra, er i koden
  (`src/shared/layout/layouts.ts`), ikke i prosjektet: et lysark laget av et
  oppsett er vanlige elementer. Det samme gjelder egne maler. De ligger i
  programmets innstillinger (`maler/`, med bildene i `maler/media/`), ikke
  i prosjektet, og leses som filer foreleseren åpner: en mal som ikke kan
  leses, blir ikke vist.

## Format 24: quiz

```ts
type QuizElement = ElementBase & {
  type: 'quiz';
  form: 'choice' | 'trueFalse';           // flervalg, eller sant eller usant
  question: RichText;
  options: Array<{ id: string; content: RichText; correct: boolean }>;  // flervalg
  answer?: boolean;                        // sant eller usant: hva som er riktig
  explanation?: RichText;                  // vises når svaret er riktig eller vises
  fontSize?: number;                       // svarenes størrelse; spørsmålet er 1,25 ganger
};
interface Step { kind?: 'mark' | 'hide' | 'zoom' | 'answer'; /* ... */ }
```

- Er mer enn ett svar riktig, merker studenten alle og trykker «Svar».
  Ellers er et trykk på et svar nok. Det er ingenting foreleseren stiller
  inn.
- Et svar uten tekst vises ikke for studentene, og teller ikke som riktig.
  En quiz har fra to til seks svar.
- Et steg av typen `answer` viser riktig svar på quizene det nevner. Det
  kommer med når en quiz settes inn, og står etter steget quizen kommer inn
  i. Spilleren, «Spill av», innlesingsvinduet og videoen viser svaret på
  samme tidspunkt, etter samme klokke (`movesFrom`).
- Det studenten svarer, lagres ikke og sendes ingen steder. Siden sier
  ingenting om hva som er riktig før svaret vises, men svarene ligger i
  prosjektet inne i HTML-fila.
- En quiz kan ikke hentes inn i en «Lær mer»-boks.
- På papir står quizene ubesvart, og etter siste lysark kommer en side med
  svarene.

## Format 23: egen stil

```ts
interface Project {
  // ... som før
  theme: {
    style: 'lys' | 'mork' | 'ren' | 'egen';   // Lys, Mørk, USN, Egen stil
    own?: {
      ground: 'light' | 'dark';                // lys eller mørk bunn
      main: string;                            // hovedfargen, som '#1f5f8b'
      accent: string;                          // fargen til å framheve med
      type: 'sans' | 'serif';                  // skriften i titler og store tall
    };
  };
}
```

- `own` blir liggende når en annen stil velges, så man kan komme tilbake
  til den. Mangler den, brukes verdiene en egen stil begynner med: de
  samme som i «Lys».
- Bare de to fargene lagres. De andre regnes ut
  (`src/shared/theme/own.ts`): hver farge har tonen fra foreleserens
  farge, og er like lys som fargen med samme navn i «Lys» eller «Mørk».
  Hvor godt en farge kan leses på en annen, avhenger bare av hvor lyse de
  er, så all tekst kan leses uansett hva som velges.
- Foreleserens to farger brukes nøyaktig slik de er når det som står på
  dem, kan leses. Ellers gjøres de så lite lysere eller mørkere som mulig,
  og innstillingene sier fra.
- Titler og store tall kan ha seriffer. Annen tekst har det ikke, fordi
  programmet ikke har noen halvfet skrift med seriffer.
- Stilen nye forelesninger begynner med, ligger i programmets
  innstillinger, ikke i prosjektet.

## Format 22: manuset vises aldri i HTML-fila

```ts
interface Project {
  // ... som før
  export: { keepScript: boolean };   // om manuset ligger i HTML-fila
}
```

Før sa `export.showScript` om studentene kunne lese manuset. Nå vises det
aldri; valget er om det ligger i fila, så forelesningen kan leses inn på
en annen maskin. Den som hadde skjult manuset, får det holdt utenfor fila.

## Format 21: nøytrale stiler

```ts
interface Project {
  // ... som før
  theme: { style: 'lys' | 'mork' | 'ren' };   // Lys, Mørk, USN
}
```

- Stilen gjelder hele prosjektet. Den velges ved import og for et nytt
  prosjekt, og kan byttes når som helst under «Innstillinger». Ingenting
  annet i prosjektfila endres av det, og ingenting på lysarkene flyttes.
- «Lys» er valgt til foreleseren velger noe annet (`DEFAULT_STYLE` i
  `src/shared/format/schema.ts`). Eldre prosjekter har «USN», som før.
- Også lysark som beholder utseendet fra en fil, har en stil: den gir
  teksten farger og skrift. Teksten får den fargen i stilen som ligner mest
  på fargen i fila (`paletteTextColor` i `src/importer/pdf.ts`). Mørk stil
  kan ikke velges for dem ved import, fordi sidene deres er lyse.
- Fargene i formatet er fortsatt navn («lilla», «hvit»). Stilen sier hvordan
  hvert navn ser ut, for en flate, en strek og en tekst
  (`src/shared/theme/colors.ts`). I USN-stilen er de tre like. I den mørke
  stilen er alle flater mørke og all tekst lys, uansett hvilke navn
  innholdet bruker. I programmet heter fargene det de ser ut som.
- De nøytrale stilene viser ikke USNs logo og profilformer, og HTML-fila
  har dem ikke med. Valgene på lysarket (`showLogo`, `decoration`) blir
  stående, så de er der igjen i USN-stil. Avslutningsanimasjonen er et valg
  på ett lysark, og spilles i alle stilene til foreleseren slår den av;
  innstillingene sier fra om det.
- Titler og store tall er i halvfet Liberation Sans, tegnet i 83 prosent av
  størrelsen som er oppgitt. Skriften er bredere enn USN-stilens, og slik
  tar en tittel like stor plass.
- Bilder er de samme i alle stiler. Tekst og former som står på et bilde,
  har derfor fargene fra den lyse stilen også i den mørke
  (`src/shared/layout/pictures.ts`). Et bilde som kan være gjennomsiktig
  (ikke JPEG), får den lyse bunnen det var laget for, og håndskrift som
  mørkner et lyst lysark (`blend`), lysner et mørkt.

## Format 20: streker som bøyes og festes, og figuren «Nettverk»

```ts
interface ShapeElement {
  // ... som før
  points?: [number, number][];            // for en strek eller pil: hele veien den går
  startSide?: 'top' | 'right' | 'bottom' | 'left';  // festepunktet starten er festet til
  endSide?: 'top' | 'right' | 'bottom' | 'left';
  startAlong?: number;                    // hvor langt langs en annen strek starten ligger (0–1)
  endAlong?: number;
}
```

- **Veien.** En strek eller pil (`geometry` er `line` eller `arrow`) kan gå
  gjennom punkter mellom de to endene. Hele veien lagres i `points`, slik en
  kurve gjør: punktene som brøkdeler av boksen, det første er starten og det
  siste slutten, uten brudd. Boksen er den minste (i hele punkter) som
  rommer veien. Uten `points` er streken diagonalen i boksen, som før
  (`flipH`, `flipV`), så alle prosjekter som fantes fra før, er uendret.
- Det som tegner lysarket, kjenner bare boksen og punktene. Spissen på en
  pil står i slutten og peker den veien den siste strekningen går. «Tegnes»
  tegner streken langs veien. Tykkelse og farge er som før.
- **Hvor en ende er festet.** `startAt` og `endAt` er fortsatt id-en til
  det enden er festet til, og nå også hvor på det:
  - på en boks (alt en strek kunne festes til før): ett av de fire
    festepunktene, midt på hver side (`startSide`, `endSide`), eller uten
    feltet «av seg selv» som før: på kanten, på den siden som vender mot
    strekens neste punkt (for en rett strek: den andre enden);
  - på en annen strek eller pil: hvor langt langs veien dens enden ligger,
    målt etter lengde fra 0 til 1 (`startAlong`, `endAlong`). Enden ligger da
    nøyaktig på den streken (et T-kryss), og følger med når den flyttes
    eller formes. En strek med en ende på en annen strek lagres med
    `points` også når den er rett, så enden ligger nøyaktig der.
- En strek kan ikke festes til seg selv, eller til en strek som er festet
  til den, direkte eller gjennom andre. En ende som ville lukket en slik
  ring, festes ikke (og en ring i en fil brytes der den lukkes).
- `followFigures` i `src/shared/layout/groups.ts` legger alt riktig etter
  hver endring, streker som andre er festet til først. Punktene mellom
  endene blir stående. Flyttes en boks, flyttes bare endene som er festet
  til den. En strek som flyttes alene, løsner; en som flyttes sammen med
  det den er festet til, sitter, med punktene sine. Endrer en gruppe
  størrelse, skaleres strekene i den med punktene.
- Kopier («Lag kopi», kopi av et lysark, en figur hentet inn i en «Lær
  mer»-boks) beholder veien og festene, med id-ene til kopiene.

**Nettverk** er en ny figur med skjema (`template: 'network'`):

```ts
interface FigureElement {
  // ... som før
  links?: { id: string; from: string; to: string; arrow?: boolean }[];  // koblingene
  nodeShape?: 'roundRect' | 'ellipse' | 'rect';  // formen på nodene; avrundet uten feltet
}
```

- `items` er nodene (`text`), og `links` koblingene mellom dem, med id-ene
  til nodene (`from`, `to`) og om koblingen er en pil. Et nytt nettverk har
  ingen noder og ingen koblinger.
- **Skjemaet sier hva som finnes; foreleseren sier hvor det er.** Hver node
  er en vanlig form med `of` (`node:<rad>`), og hver kobling en vanlig strek
  eller pil (`link:<kobling>`) som er festet i begge ender. `followTemplates`
  lager og fjerner dem og bestemmer tekst, form, farge og skriftstørrelse.
  Men boksen til en node, og veien og festepunktene til en kobling, er
  foreleserens og legges aldri ut på nytt av en endring i skjemaet. En ny
  node settes på en ledig plass i rammen, og en ny kobling går rett.
- En ende av en kobling som foreleseren har festet til en annen strek
  (et T-kryss), eller til en annen node i nettverket, blir der; den siste
  skrives da inn i skjemaet. En ende som er løs eller festet til noe annet,
  festes igjen til noden skjemaet sier.
- «Ordne nodene» er det eneste som flytter nodene: pent inni rammen, i
  ring, eller i lag etter pilene (bortover på et liggende lysark, nedover på
  et stående), med koblingene rettet ut.
- Den som ikke ser, får nodene lest i skjemaets rekkefølge (`rowOrder`), og
  koblingene som en liste som leses og ikke vises («A til B», «A og B»).
- «Gjør om til fri figur» fjerner figurelementet; nodene og koblingene står
  igjen som en gruppe, med veier og fester.

Et prosjekt i format 19 leses som det er.

## Format 19: stående lysark (9:16)

```ts
interface Project {
  // ... som før
  orientation?: 'portrait';   // stående lysark; uten feltet er lysarkene liggende
}
```

- Et prosjekt har én form på lysarkene, valgt når prosjektet lages, og den
  gjelder hele prosjektet. **Liggende** (16:9) er som før: en scene på
  1920 × 1080 punkter. **Stående** (9:16, som en mobilskjerm) er en scene på
  1080 × 1920. Uten feltet er prosjektet liggende, så alle prosjekter som
  fantes fra før, er uendret. Formen kan ikke endres etterpå.
- Én funksjon sier hvor stor scenen er: `stageOf(project)` i
  `src/shared/format/constants.ts`. Alle bokser i et stående prosjekt er i
  punkter på den stående scenen. Temaet legges ut for formen
  (`getTheme`, `THEME_REN_UPRIGHT` i `src/shared/theme/theme.ts`).
- Formen velges i spørsmålet ved import, under spørsmålet om utseendet:
  «Hvilken form skal lysarkene ha?», med «Liggende (16:9)» og
  «Stående (9:16)». Lysark ser på sidene i PDF-en eller på lysarkstørrelsen
  i PowerPoint-fila før det spør, og anbefaler formen de har: valget som
  passer er merket «Anbefalt» og er valgt til foreleseren velger noe annet
  (`recommendShape` i `src/importer/shape.ts`: stående når flere sider er
  høyere enn brede enn omvendt, ellers liggende). For «Nytt, tomt prosjekt»
  spørres det samme etter at mappa er valgt, med liggende valgt. En
  HTML-fil fra Lysark som åpnes som prosjekt, beholder formen den har.
- En side eller et lysark med en annen form enn scenen (en stående A4-side
  på et stående lysark, en liggende side i et stående prosjekt, eller
  omvendt) settes inn hel, så stor den kan bli uten at noe skjæres bort,
  midt på, på temaets flate: med samme skala begge veier (`fitPage` i
  `src/importer/pdf.ts`, `stageMapFor` i `src/importer/geometry.ts`). Bildet
  av siden og det som er løftet ut av den, flyttes og skaleres sammen, så
  teksten står der den stod. Diagrammer som gjøres om til Lysark-diagrammer,
  beholder tallene sine.
- Slik ser et stående lysark ut i temaet: de samme fargene, skriftene,
  størrelsene, formene og margene som på et liggende. Bredden har fire
  kolonner i stedet for åtte («Rydd opp lysarket» rydder inn i dem). På
  tittel- og seksjonslysark står tittelen og undertittelen i den øvre
  halvdelen, over hele bredden mellom margene, og de to profilformene står
  i den nedre halvdelen, inntil høyre marg, over logoen. Logoen står nede
  til venstre, som på et liggende lysark.
- Alt følger scenen: redigeringsflaten, de små bildene i lista,
  «Forhåndsvis», innspillingsvinduet, HTML-spilleren (et stående lysark er
  så høyt vinduet tillater, midt i det), «Lær mer»-boksen (tegnet for et
  vindu på 720 × 1280 i stedet for 1280 × 720), zoomrammen (som har scenens
  form), merker og forklaringer, figurer og diagrammer (en ny figur er aldri
  bredere enn plassen mellom margene), nye elementer fra «Sett inn»,
  kamerasirkelen (de samme størrelsene, siden de følger scenens korteste
  side, som er 1080 for begge formene; den starter nede til høyre), og
  «Bildekilder» til slutt i videoen.
- USNs avslutningsanimasjon er liggende. På et stående lysark vises den
  hel, så bred som lysarket, midt på den hvite flaten den starter fra.
- Video og GIF fra et stående prosjekt har samme form: MP4 på 1080 × 1920
  (H.264, 30 bilder i sekundet), og en GIF der størrelsene som tilbys er
  høyden i stedet for bredden. Teksting og kapitler er som før.
- Eldre prosjekter løftes ved at versjonsnummeret økes.

## Format 18: tid uten lyd, og lysark som ikke er med i videoen

```ts
interface Scene {
  // ... som før
  seconds?: number;   // 0,5 til 600: så lenge står lysarket når det ikke har lyd
  skip?: boolean;     // lysarket er ikke med i videoen, GIF-en og «Spill av»
}
```

- **`seconds`** er hvor lenge et lysark uten lyd står i videoen, i GIF-en,
  i «Spill av» og på tidslinja. Uten feltet står det som før: 5 sekunder,
  pluss 2 for hvert steg. Steg uten eget tidspunkt fordeles jevnt over
  tiden, etter samme regel som før. Har lysarket lyd, er det lyden som
  bestemmer, og `seconds` brukes ikke.
- Foreleseren setter tallet i feltet «Tid uten lyd» i fanen «Lysark», i
  setningen i fanen «Lyd» («Bruk på alle lysark uten lyd» setter det på
  alle lysark uten lyd i én endring), eller ved å dra i kanten av lysarket
  på tidslinja.
- Et lysark der «lyden» bare er pauser (den gamle måten å bestemme
  lengden på), er et lysark uten lyd: feltet viser summen av pausene, og
  et nytt tall erstatter dem med `seconds`.
- Et lysark som vises igjen (`repeat`) og et lysark med
  avslutningsanimasjonen har sine egne regler; der brukes ikke feltet
  (`ownsSeconds` i `src/shared/render/clock.ts`).
- **`skip`** tar lysarket ut av videoen, GIF-en og «Spill av»: det tar
  ingen tid der, og klokka hopper over det (`schedule` gir det lengden 0,
  og `frameAt` viser det aldri). Den som blar i HTML-fila for hånd, ser
  det likevel. Foreleseren slår det av og på med «Ta med i videoen og i
  «Spill av»» i fanen «Lysark».
- Et opptak der foreleseren hopper framover over lysark uten lyd, setter
  `skip` på akkurat de lysarkene (`applyRecording` i
  `src/shared/audio/session.ts`), og meldingen etter opptaket sier det.
  Lysark før stedet opptaket startet, røres aldri, og et lysark som får
  lyd fra opptaket, tas med igjen.
- Et kapittel som begynner på et lysark som ikke er med, begynner i
  videoen og i «Spill av» på neste lysark som er med. Numrene på
  lysarkene (`slideNumbers`) endres ikke.
- Eldre prosjekter løftes ved at versjonsnummeret økes.

## Format 17: tabeller fra PowerPoint slik de var

En tabell kan ha med seg det PowerPoint visste om den, så den blir like
høy og bred som der. Alt er valgfritt; en tabell uten disse feltene
følger temaet som før.

- `rowHeights` på tabellen: den minste høyden på hver rad, i piksler på
  lysarket. En rad blir høyere når teksten trenger det.
- `lineHeight` på tabellen: linjehøyden, som et tall ganger
  skriftstørrelsen.
- `spaceBefore` på tabellen: luften over et avsnitt på hvert av de fem
  listenivåene, som et tall ganger skriftstørrelsen i cella. Det første
  avsnittet i en celle har aldri luft over seg.
- `scale` på en celle: skriftstørrelsen i cella, som et tall ganger
  tabellens. Feltet «Skriftstørrelse» endrer derfor fortsatt hele
  tabellen.
- `align` (`left`, `center`, `right`) og `valign` (`top`, `middle`,
  `bottom`) på en celle. Uten dem står teksten oppe til venstre.

Eldre prosjekter løftes uten endring.

## Format 16: bevegelser, og steg som markerer, tar bort og zoomer

```ts
interface StepAction {
  target: ElementId;
  effect: 'appear' | 'fade' | 'slide' | 'grow' | 'draw' | 'count';
  duration: number;                  // sekunder
  delay?: number;
}

interface Step {
  id: string;
  at?: number;                       // tidspunkt i lysarket, satt under innlesing
  actions: StepAction[];
  kind?: 'mark' | 'hide' | 'zoom';   // uten: steget viser elementene sine
  zoom?: { x; y; w; h };             // zoom-steg: utsnittet. Uten: hele lysarket
  seconds?: number;                  // zoom-steg: hvor lenge gliden varer
}
```

- **`effect`** er hvordan elementet kommer inn. Programmet foreslår den
  som passer (`proposedEffect` i `src/shared/layout/steps.ts`), og
  foreleseren kan velge en annen. Før format 16 fantes bare `appear` og
  `fade`, og de betyr det samme som før.
- **Et steg uten `kind`** viser elementene sine. Det første slike steget
  for et element bestemmer; elementer uten et slikt steg er der fra
  starten.
- **`mark`:** elementene er markert til neste steg kommer.
- **`hide`:** elementene toner bort. Et senere steg kan vise dem igjen.
- **`zoom`:** bildet glir inn på `zoom`, eller ut til hele lysarket når
  `zoom` mangler. Et slikt steg har ingen elementer, og tas derfor ikke
  bort når det er tomt (`stepStands`).
- **Én funksjon** sier hva stegene har gjort til enhver tid (`movesFrom`
  i `src/shared/render/timeline.ts`), og én tegner det
  (`applySceneMoves`). Spilleren, videoen og innlesingsvinduet bruker
  begge.
- Eldre prosjekter løftes ved at versjonsnummeret økes.

## Format 15: navn langs aksen i et linjediagram

```ts
interface FigureElement {
  // ... som før
  along?: 'names';   // linjediagram: navn langs den vannrette aksen
}
```

Uten `along` står hvert punkt i et linjediagram der radens `x` sier.
Med `along: 'names'` står radene i tabellens rekkefølge, med lik avstand,
hver over navnet sitt (`text`), slik PowerPoints vanlige linjediagram er.
Eieren valgte dette 26.11.2026. `x` beholdes når det byttes, så ingenting
går tapt ved å bytte fram og tilbake. Eldre prosjekter løftes ved at
versjonsnummeret økes.

## Format 14: figur i en «Lær mer»-boks

En «Lær mer»-boks kan holde en figur. Figuren lages på et lysark og
hentes inn i boksen (eierens valg 25.11.2026); det som legges i boksen,
er en kopi.

```ts
type MoreBlock =
  // ... som før, og
  | {
      id; kind: 'figure';
      elements: DrawnElement[];      // kopien: elementene, der de sto på lysarket
      frame: { x; y; w; h };         // den delen av lysarket figuren fylte
      alt: string;                   // hva figuren viser, for skjermleser
      caption?: string;              // figurtekst under figuren
    };
```

- **`DrawnElement`** er et element som bare viser noe: tekst, bilde,
  form, tabell, merke, forklaringsliste og figur med skjema. Det har ikke
  `more` selv (ingen boks i boksen), og video og «+ Lær mer»-knapper er
  ikke med. I koden er elementene derfor først beskrevet uten `more`, og
  får det lagt til etterpå.
- **Hva som kan hentes** (`figuresOn` i `src/shared/layout/fetch.ts`): en
  gruppe (en figur med skjema er en gruppe, med delene sine) og et bilde
  med merker. Merker og forklaringsliste følger bildet sitt.
- **Kopien** (`fetchFigure`) har egne id-er, står der figuren sto, og er
  bare tegnet: ingen gruppe, ingen festede ender, ingen steg. Lysarket
  kan endres eller slettes uten at boksen merker det. «Hent på nytt» i
  byggeren bytter kopien.
- **Tegningen:** de samme elementene, tegnet av den samme koden som
  tegner lysarket (`renderDrawing` i `src/shared/render/scene.ts`), på
  boksens hvite flate. Tegningen er i lysarkets egne piksler og krympes
  til bredden boksen har, men blir aldri større enn tre firedeler av
  størrelsen på lysarket (hele størrelsen når studenten har utvidet
  boksen). En boks med en figur er bredere enn andre bokser (760 mot
  560), så figuren kan leses; det valgte eieren 26.11.2026.
- Eldre prosjekter løftes ved at versjonsnummeret økes.

## Format 13: søyle- og linjediagram

En figur med skjema kan ha `template: "bars"` eller `"line"`. Skjemaet er
da en tabell med tall:

- `series` er seriene: `name`, og `color` når foreleseren har valgt en
  annen enn temaets.
- Radene ligger i `items`. I et søylediagram er `text` navnet under
  søylene. I et linjediagram er `x` tallet langs den vannrette aksen.
  `values` har ett tall for hver serie, og `null` der det ikke står noe.
- `xTitle` og `yTitle` er teksten ved aksene. `yMin`, `yMax`, `xMin` og
  `xMax` er endene på aksene når foreleseren har satt dem. `dots` setter
  en prikk i hvert punkt.

Delene er vanlige elementer, som i de andre malene: søylene
(`bar:<rad>:<serie>`) er rektangler, navnene under dem (`label:<rad>`),
tallene langs aksene (`tick:<n>`, `xtick:<n>`), tekstene ved aksene
(`title:x`, `title:y`) og navnene i forklaringen (`name:<serie>`) er
tekstbokser, og aksene og linjene på tvers (`axis:x`, `axis:y`,
`grid:<n>`) er linjer.

**Ny form: kurve.** En form kan ha `geometry: "curve"`: én strek gjennom
mange punkter. `points` er punktene som brøkdeler av boksen (x mot
høyre, y nedover), og `null` er et brudd. `dots` setter en prikk i hvert
punkt. En linje i et linjediagram er en slik form (`curve:<serie>`).

Et prosjekt i format 12 leses som det er.

## Format 12: tidsakse

En figur med skjema kan ha `template: "timeAxis"`: en strek med et punkt
for hver hendelse. Radene i skjemaet er hendelsene: `text` er når
hendelsen er, og `detail` er hva den er. `direction` snur aksen nedover,
som for en prosess.

- **Delene:** streken (`part` er `axis:line`), og for hver hendelse et
  punkt på streken (`dot:<rad>`), en boks med tidspunktet (`head:<rad>`)
  og teksten (`body:<rad>`).
- **Teksten er en vanlig tekstboks** (`type: "text"`) med `of`, ikke en
  form. Den finnes bare når det står noe i `detail`. Alle andre deler er
  former, som før.
- **En del som kommer til i en rad**, kommer inn i samme steg som resten
  av raden. Det gjelder alle figurer med skjema.

Et prosjekt i format 11 leses som det er.

## Format 11: figurer som tegner seg selv fra et skjema

En figur med skjema (`type: "figure"`) holder skjemaet og en ramme, og
viser ingenting selv. `template` er `process` (bokser med piler mellom),
`layers` (lag oppå hverandre) eller `comparison` (kolonner med overskrift
og punkter). `items` er radene i skjemaet: `text`, og for en
sammenligning `detail` (punktene, ett per linje). `direction` snur en
prosess nedover, og `color` og `fontSize` overstyrer malens egne.

- **Det som synes, er vanlige former.** Hver del er et eget element av
  typen `shape` med `of`: hvilken figur den hører til (`figure`) og
  hvilken del den er (`part`, for eksempel `box:<rad>` eller
  `arrow:<rad>`). Delene er gruppert med figuren (`group`), og pilene i
  en prosess er festet til boksene (`startAt`, `endAt`).
- **Skjemaet styrer.** Etter hver endring lages, plasseres og fjernes
  delene slik skjemaet sier (`followTemplates` i
  `src/shared/layout/templates.ts`). En del som flyttes for hånd, legges
  tilbake. Id-en, steget og «Lær mer» er delens egne, og følger raden om
  den flyttes i skjemaet.
- **«Gjør om til fri figur»** fjerner figurelementet. Formene står igjen
  som en vanlig gruppe uten `of`.
- Det som tegner lysarket, kjenner bare formene. Figurelementet tegnes
  som en tom ramme, og sier bare fra i redigeringsprogrammet når
  skjemaet er tomt.

Et prosjekt i format 10 leses som det er.

## Format 10: grupper, og linjer som er festet

En fri figur er ikke en egen type element. Den er vanlige elementer
(former, tekst, bilder) som er gruppert, og linjer og piler som er
festet til dem.

- **En gruppe** er elementer på samme lysark med samme verdi i `group`.
  Gruppen velges, flyttes, kopieres og endrer størrelse samlet i
  redigeringsprogrammet, men hver del er fortsatt et eget element, så
  den kan komme inn i sitt eget steg og ha «Lær mer». En gruppe har minst
  to deler, og grupper ligger ikke inni grupper. Merker og
  forklaringslister er aldri deler av en gruppe; de følger bildet sitt.
- **En festet ende.** En linje eller pil (`geometry` er `line` eller
  `arrow`) kan ha `startAt` og `endAt`: id-en til elementet hver ende er
  festet til. Spissen på en pil er i slutten. En festet ende ligger på
  kanten av elementet (en ellipse har rund kant), på den siden som
  vender mot linjas andre ende. Er begge endene festet, går linja mellom
  de to elementene slik midtpunktene deres ligger.
- **Linja er fortsatt en vanlig linje med en boks.** Boksen regnes ut på
  nytt etter hver endring (`followFigures` i
  `src/shared/layout/groups.ts`). Det som tegner lysarket (i
  redigeringsprogrammet, i HTML-spilleren og i videoen), ser derfor aldri
  på `group`, `startAt` eller `endAt`, og er ikke endret.
- Slettes elementet en ende er festet til, løsner enden og linja blir
  liggende der den lå. En linje som flyttes alene, løsner; en som
  flyttes sammen med det den er festet til, sitter.

Et prosjekt i format 9 leses som det er.

## Format 9: kapitler, og lysark som vises igjen

Et lysark kan begynne et kapittel (`chapter` er navnet). Et lysark kan
også være et annet lysark vist en gang til (`repeat`), slik at video og
«Spill av» viser lysarkene i den rekkefølgen foreleseren viste dem under
opptaket. Det har sin egen lyd, sine egne tider og sitt eget manus, men
viser alltid det lysarket det gjentar viser (`followRepeats` i
`src/shared/layout/repeats.ts`).

## Format 8: merker på et bilde

Et bilde kan ha merker som peker ut det viktige i det. Bildet sier
hvordan merkene vises (`marks`): `numbers` (nummererte punkter med en
forklaringsliste; gjelder når feltet mangler) eller `labels` (etiketter
med strek inn til punktet).

- **Et merke er et eget element** (`type: "mark"`), så det kan komme inn
  i et steg og ha «Lær mer» som alt annet. `on` er bildet det hører til,
  `text` er forklaringen (i lista) eller teksten på etiketten, og
  `point` er det merket peker på, i scenepiksler. Med tall er `box` selve
  det runde merket, med midten i `point`. Med etiketter er `box`
  etiketten, og streken går fra kanten av den til `point`.
- **Forklaringslista** (`type: "legend"`, `on` er bildet) skriver seg
  selv fra merkene, i den rekkefølgen de står i lysarket. Den lagrer
  ingen tekst selv.
- **Merkene følger bildet.** `anchor` på et merke er bildets boks da
  merket sist ble plassert. Når bildet flyttes eller endrer størrelse,
  flyttes `point` likt, og merkets egen boks regnes ut på nytt
  (`followMarks` i `src/shared/layout/marks.ts`, som kjøres etter hver
  endring). Slettes bildet, slettes merkene og lista. Nummeret til et
  merke lagres ikke; det er plassen blant bildets merker.

Et prosjekt i format 7 leses som det er.

## Format 7: kamerasirkelen

Foreleseren kan filme ansiktet sitt mens et lysark leses inn. Det vises
i en sirkel på lysarket, i videoen (ikke i HTML-fila, ikke i en GIF).

- **Filmen hører til opptaket.** Et opptak (en lydfil i `assets`) kan ha
  `camera: { asset, offset }`: filmen som ble tatt sammen med det, og
  hvor mange sekunder ut i opptaket filmens første bilde hører hjemme.
  Filmen er selv en fil i `assets`, med `kind: "camera"`: kvadratisk
  (480 × 480), 30 bilder i sekundet, uten lyd. Fordi klippene i lyden
  peker inn i opptaket, følger filmen med når lyden klippes: et klipp
  viser den delen av filmen som ble tatt mens det ble sagt. I en pause
  står ansiktet stille.
- **Plassen hører til lysarket.** `camera: { x, y, size, hidden }` på et
  lysark sier hvor sirkelens midtpunkt står når lysarket begynner (i
  scenepiksler), hvor stor den er (`small`, `medium`, `large`), og om
  den er skjult der.
- **Flytting underveis er en hendelse.** `events` kan ha
  `{ kind: "camera-move", at, x, y }`: fra tidspunktet `at` glir
  sirkelen til en ny plass.

Klokka (`cameraAt` i `src/shared/render/clock.ts`) sier hvilket bilde
av ansiktet som vises og hvor sirkelen står til enhver tid. Et prosjekt
i format 6 leses som det er.

## Format 6: det som åpnes og spilles under innlesing, og lydspor

**Hendelser.** Et lysark kan ha en liste `events`: det foreleseren
gjorde på lysarket mens det ble lest inn, utenom å gå til neste steg.
Hver hendelse har en `id` og et tidspunkt `at` i sekunder fra lysarkets
start, akkurat som stegenes `at`. Det er fire slag:

- `more-open` med `element`: «Lær mer»-boksen til elementet spretter ut.
- `more-close`: boksen som er åpen, legges bort.
- `video-play` med `element` (og `block` når videoen ligger inne i
  elementets boks), `from` (hvor i filmen den starter) og `duration`
  (filmens lengde, så klokka vet når den er slutt).
- `video-pause` med `element` (og `block`).

Ut fra lista sier klokka hvilken boks som er åpen og hvor hver video
står på et hvilket som helst tidspunkt. En video stopper når den blir
stoppet, når filmen er slutt, når boksen den ligger i legges bort, og
når lysarket er slutt. Videoeksporten og «Spill av» i HTML-fila gjør det
samme på samme tid. Når lyden klippes eller får en pause, flytter
hendelsene seg sammen med stegene; fjernes lyden, fjernes de.

**Lydspor.** Prosjektet kan ha `tracks: { music, sound }`: lyd som hører
til hele forelesningen, ikke til ett lysark. Stemmen er ikke her; den
ligger på hvert lysark som før. Et klipp på et spor har en lydfil
(`asset`, i prosjektets lydformat), et feste (`scene` og `offset`:
hvilket lysark det starter på, og hvor mange sekunder ut i det), et
utsnitt av fila (`from`, `to`) og valgfritt `gain`, `fadeIn` og
`fadeOut`. Festet gjør at klippet følger med når lysark flyttes eller
endrer lengde. `video.duckMusic` sier om musikken skal dempes mens det
snakkes (på når det ikke står noe).

I en eksportert HTML-fil ligger sporene som én lydfil for hele
forelesningen, fra starten og til det siste klippet slutter, med
musikken dempet under stemmen slik som i videoen. Den ligger på et klipp
på sporet `sound` (`k_tracks`), og spilleren får vite hvilken fil det er
(`under`). «Spill av» spiller den ved siden av stemmen og lar den gå
videre over byttet av lysark; stemmen på hvert lysark holder seg til den.
Åpnes HTML-fila som prosjekt igjen, ligger musikken og lyden som ett
klipp under hele forelesningen. (Tidligere lå musikken i lyden på
hvert lysark, og fikk et lite opphold ved hvert bytte.)

## Format 5: skiltformen og avslutningsanimasjonen

**Skilt** er en ny form (`geometry: 'sign'`): et rektangel med spiss,
som et skilt som peker. Spissen står til høyre, eller til venstre når
`flipH` er satt, og er halve den korte siden dyp. Formen kan ha fyll,
omriss og tekst som andre former; teksten holder seg unna spissen.

**Avslutningsanimasjonen** er et valg på et lysark:
`closingAnimation: { seconds }`. Lysarket spiller da merkevarens
avslutningsfilm av seg selv når det vises. Filmen ligger **ikke** i
prosjektet: den er din egen fil, tatt vare på i programmets
innstillinger slik som logoen. I prosjektet står bare lengden, fordi
klokka må vite hvor lenge lysarket står (filmens lengde pluss to
sekunder), og at hvert bilde av filmen er et nytt bilde i videoen. I en
eksportert HTML-fil legges filmen ved én gang, slik logoen gjør.

## Format 4: lyd, tid og valg for video

**Opptakene** er lydfiler i `media/` og står i `assets` med
`kind: 'audio'`. All lyd i et prosjekt er WAV i mono, 48 kHz og 16 bit.
Da er et tidspunkt i et opptak et bestemt sted i fila, og ingenting må
dekodes for å klippe. Lydfiler du importerer (MP3, M4A og andre), gjøres
om til dette formatet når de legges inn.

**Lyden på et lysark** er `audio` på lysarket: en liste med klipp som
spilles etter hverandre, og en valgfri endring av lydstyrken (`gain`, i
desibel, fra -18 til 18).

```ts
type AudioClip =
  | { id: string; kind: 'sound'; asset: string; from: number; to: number } // sekunder i opptaket
  | { id: string; kind: 'pause'; duration: number };                      // stillhet
```

Et opptak endres aldri. Å klippe bort et stykke gjør ett klipp om til to
som peker på hver sin del av det samme opptaket. Derfor kan alt angres,
og «originalen beholdes» er sant bokstavelig. En pause er et eget klipp.

**Lengden på et lysark** i video og i «Spill av» er lengden på lyden.
Et lysark uten lyd står i 5 sekunder, pluss 2 for hvert steg. Fra
format 18 bestemmer du lengden selv med «Tid uten lyd» (`seconds`, se
over); før det ble det gjort med en pause.

**Tidspunktet for et steg** er `at` på steget, i sekunder fra lysarket
starter. Det settes når du trykker pil høyre under innlesing, og kan
flyttes på tidslinja. Steg uten tidspunkt fordeles jevnt. Når lyd
klippes bort eller en pause legges inn, flytter stegene etterpå seg
tilsvarende, så det som vises, fortsatt følger det som sies.

**Valgene for video** står i `video` på prosjektet: overgang mellom
lysark (`transition`: rent klipp eller kort toning), jevn lydstyrke
(`evenLoudness`) og «Bildekilder» som avslutning (`credits`).

**Klokka** (`src/shared/render/clock.ts`) regner ut hva som står på
skjermen ved et hvilket som helst tidspunkt. Videoeksporten, «Spill av»
i HTML-fila og lydpanelet i programmet bruker den samme klokka, og den
leser aldri veggklokka.

**I en eksportert HTML-fil** ligger ikke opptakene. Lyden på hvert
lysark settes sammen (klipp, pauser, lydstyrke) og kodes som én liten
AAC-fil, og lysarket peker på den. Åpner du HTML-fila som prosjekt
igjen, er klippene derfor slått sammen.

## Format 3: tykkelse på strek

En form kan ha sin egen tykkelse på streken (`strokeWidth`, i
lysarkpiksler, fra 1 til 60). Den gjelder linjer, piler og omrisset på
former uten fyll. Pilspissen vokser med tykkelsen (lengden er tre ganger
tykkelsen pluss 6), så en tynn pil fortsatt har en spiss som syns. Uten
feltet brukes temaets tykkelse (6 i ren stil), slik som før. Prosjekter
i format 2 løftes ved at versjonsnummeret økes; ingenting annet endres.

Importen fra PowerPoint setter ikke feltet: importerte linjer og piler
får temaets tykkelse, som før, og kan endres i Element-fanen.

## Format 2: utdyping («Lær mer») og kreditering

Fra leveranse 2 kan **alle elementer** ha utdyping. Skissen lenger ned
viser fordypningsboksen slik den var i format 1 (`body` og `media`);
slik er det nå:

```ts
interface ElementBase {
  id: ElementId;
  box: Box;
  name?: string;
  more?: More;                       // utdyping; alle elementtyper kan ha det
}

interface More {
  title: string;                     // overskrift i panelet, og navnet på «+»-merket
  blocks: MoreBlock[];               // byggesteinene, i rekkefølge
  corner?: 'tr' | 'tl' | 'br' | 'bl'; // hjørnet merket står i
}

type MoreBlock =
  | { id; kind: 'heading'; text: string }
  | { id; kind: 'text'; content: RichText }
  | { id; kind: 'image'; asset: AssetId; alt: string; caption?: string }
  | { id; kind: 'video'; source: VideoSource; title: string; poster?: AssetId }
  | { id; kind: 'table'; columns: number[]; headerRow: boolean; rows: TableCell[][] }
  | { id; kind: 'embed'; url: string; title: string };

interface DeepDiveElement extends ElementBase {
  type: 'deepdive';                  // knappen «+ Lær mer»
  label: string;                     // teksten på knappen
}                                    // innholdet ligger i `more`, som for alle andre

interface Asset {
  // ... som før
  credit?: {                         // hvem som har laget bildet, og vilkårene
    title?: string; author?: string;
    license?: string; licenseUrl?: string;
    sourceUrl?: string;
    required?: boolean;              // lisensen krever at dette vises
  };
}
```

- Et element uten byggesteiner har ingen utdyping og får ikke merke.
  Knappen «+ Lær mer» har alltid et panel.
- Uten valgt hjørne står merket oppe til høyre. På tekst følger det
  teksten: til den siden og kanten teksten er justert mot.
- «Beskåret» lagres ikke i krediteringen; det leses av at bildeelementet
  har beskjæring.
- En video med YouTube-adresse tegnes i to trinn: stillbilde og knapp
  først, spilleren først når seeren trykker. Det er tegnekoden som
  kjenner igjen adressen; formatet lagrer bare adressen.
- **Løft fra format 1:** fordypningsboksens tekst blir en tekstblokk,
  bildene bildeblokker, videoene videoblokker, og lenkene tekstblokker
  med lenke. Knappeteksten beholdes og blir også overskrift i panelet.

```ts
interface Project {
  format: 'forelesning';
  version: 1;
  meta: { title: string; course?: string; author?: string; language: 'nb' | 'en' };
  stage: { width: 1920; height: 1080 };         // logical pixels, 16:9
  theme: { style: 'ren' | 'handlaget'; variant?: 'papir' | 'tavle' };
  assets: Record<AssetId, Asset>;
  scenes: Scene[];
}

interface Asset {
  kind: 'image' | 'audio' | 'video';
  file: string;                                  // path inside media/
  mime: string;
  width?: number; height?: number; duration?: number;
  origin?: { pptxPart: string };                 // where it came from on import
}

interface Scene {
  id: SceneId;
  title: string;                                 // shown in overview and table of contents
  kind: 'title' | 'section' | 'content' | 'closing';
  background: SurfaceRole;                       // theme role, never a raw colour
  elements: Element[];                           // back to front
  timeline: Step[];
  script: string;                                // voice-over manuscript, from PPTX notes
  audio?: { clips: AudioClip[]; gain?: number }; // the slide's sound: see "Format 4" above
  imported?: { slide: number; warnings: ImportWarning[] };
}

type Element =
  | TextElement | ImageElement | ShapeElement | TableElement | VideoElement
  | DeepDiveElement | DiagramElement | GroupElement;

interface ElementBase {
  id: ElementId;
  box: { x: number; y: number; w: number; h: number; rotation: number };
  name?: string;                                 // shown in the element list
}

interface TextElement extends ElementBase {
  type: 'text';
  role: 'title' | 'subtitle' | 'heading' | 'body' | 'caption' | 'number';
  content: RichText;                             // paragraphs, lists, runs
  color?: PaletteColor;                          // optional override, palette only
}
// Runs carry marks: bold, italic, highlight (the brand's text marking), link.

interface ImageElement extends ElementBase {
  type: 'image';
  asset: AssetId;
  alt: string;                                   // from PPTX alt text; required for export
  crop?: { l: number; t: number; r: number; b: number };
}

interface ShapeElement extends ElementBase {
  type: 'shape';
  geometry: 'rect' | 'ellipse' | 'line' | 'arrow' | { points: Point[] };
  fill?: FillRole; stroke?: StrokeRole;
  text?: RichText;
}

interface TableElement extends ElementBase {
  type: 'table';
  columns: number[];                             // relative widths
  rows: Array<{ header: boolean; cells: RichText[] }>;
}

interface VideoElement extends ElementBase {
  type: 'video';
  source: { asset: AssetId } | { url: string };  // local file or link
  poster?: AssetId;
  captionText?: string;
}

interface DeepDiveElement extends ElementBase {
  type: 'deepdive';                              // the "Lær mer" box
  label: string;
  body: RichText;
  media?: Array<{ asset: AssetId } | { url: string }>;
}

interface DiagramElement extends ElementBase {   // delivery 2
  type: 'diagram';
  template: 'timeline' | 'process' | 'cause-effect' | 'venn'
          | 'bar' | 'line' | 'layers' | 'comparison';
  data: unknown;                                 // what the owner typed into the form
  adjust: Record<PartId, Partial<Box>>;          // manual nudges on top of the layout
}

interface Step {
  id: StepId;
  at?: number;                                   // seconds from scene start; set while recording
  actions: Array<{
    target: ElementId | `${ElementId}#${PartId}`;// whole element or one part of a diagram
    effect: 'appear' | 'fade' | 'slide' | 'draw' | 'grow' | 'mark' | 'count' | 'leave';
    duration: number;
    delay?: number;
  }>;
}
```

## Tema

Et tema er data og tegneregler, ikke innhold:

- palett (USNs farger) og kontrasttabell
- roller: flater, tekstfarger, serieforløp for infografikk
- skriftskala for tittel, undertittel, overskrift, brødtekst, bildetekst
  og tall
- rutenett: 8 kolonner, marger, logoens plass og luft
- tegnemåte: `ren` tegner flate former; `handlaget` tegner de samme
  formene og legger kullstrek over, med fast frø per element slik at
  streken er lik fra bilde til bilde

## Hva de tre leserne gjør med formatet

| | Redigering | HTML | Video |
| --- | --- | --- | --- |
| Steg | Ordnes i en liste | Tastetrykk går til neste | Går på tidspunktet `at` |
| Tid | Kan dras fram og tilbake | Løper mens et steg spilles | Regnes ut per bilde |
| Utdyping («Lær mer») | Bygges i byggeren | Åpnes av seeren fra merket | Vises ikke |
| Manus | Redigeres | Vises aldri | Grunnlag for innlest stemme og teksting |
| Lyd | Spilles inn | Kan følge med | Lydspor |

## Det som bevisst ikke er i formatet

- Rå farger og skrifter i innholdet (bare roller og profilfarger).
- PowerPoints egne animasjoner, SmartArt og diagrammer. De lages på nytt
  som steg og maler.
- Logoen. Den hører til temaet og hentes fra `merkevare/`.
