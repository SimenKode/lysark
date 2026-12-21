# Lysark

Lysark er et program for forelesere. En forelesning er **én HTML-fil**.
Du åpner den i Lysark, endrer den og lagrer, og studentene åpner den
samme fila i nettleseren. De kan bla selv, og trykke på «+» der du har
lagt inn mer stoff.

Har du forelesningen i PowerPoint eller PDF, gjør Lysark den om til HTML.
Det gjør du én gang. Vil du ha en **video** med stemmen din og teksting,
lager Lysark det også.

![Lysark med et lysark åpent for redigering](docs/bilder/rediger.png)

Programmet er gratis og på norsk, og virker på Windows 11 og på Linux
(Mint, Ubuntu). Du trenger ikke nett for å bruke det.

## Installer

### Windows

1. Åpne [siste utgivelse](https://github.com/SimenKode/lysark/releases/latest).
2. Last ned fila som slutter på `-windows-installasjon.exe`.
3. Dobbeltklikk på fila.

Det er alt. Lysark installeres, legger seg på skrivebordet og i
Start-menyen, og starter av seg selv. Du trenger ikke
administratorrettigheter, og det tar et minutt eller to.

Første gang kan Windows vise «Windows beskyttet PC-en din». Trykk «Mer
informasjon» og så «Kjør likevel». Advarselen kommer fordi programmet
ikke er signert, ikke fordi noe er galt med det.

Vil du ikke installere noe, kan du i stedet laste ned fila som slutter
på `-win.zip`, pakke den ut og dobbeltklikke på `Lysark.exe`.

### Linux

1. Åpne [siste utgivelse](https://github.com/SimenKode/lysark/releases/latest).
2. Last ned fila som slutter på `.AppImage`.
3. Høyreklikk på fila, velg «Egenskaper» og «Rettigheter», og kryss av
   for at fila kan kjøres som et program.
4. Dobbeltklikk på fila.

## Slik bruker du Lysark

### 1. Åpne eller lag en forelesning

![Startsiden](docs/bilder/start.png)

- **«Åpne HTML-fil»** åpner en forelesning som er laget i Lysark. De du har
  brukt sist, står på startsiden.
- **«Ny forelesning»** begynner med blanke lysark.
- **«Importer PowerPoint»** og **«Importer PDF»** gjør om en forelesning
  du har fra før.

Lysark spør hvor HTML-fila skal ligge. Fra da av er det den du arbeider
med, og **«Lagre»** lagrer rett i den.

**Ved import** velger du hvordan lysarkene skal se ut:

- **«Behold utseendet»**: lysarkene ser ut som i fila di.
- **«Gjør om til ny stil»**: innholdet settes inn i en av Lysarks egne
  stiler. Stående søylediagram og linjediagram fra PowerPoint tegnes da
  på nytt, med de samme tallene.

**Stilen** er «Lys», «Mørk», «USN» eller «Egen stil». Du kan bytte når som
helst under «Innstillinger», og ingenting på lysarkene flyttes.

**I «Egen stil»** velger du lys eller mørk bunn, en hovedfarge, en farge
til å framheve med, og skriften i overskriftene. Lysark regner ut resten
av fargene, slik at teksten alltid kan leses. Åpner du «Innstillinger» fra
startsiden, velger du stilen nye forelesninger begynner med.

![Innstillinger, med en egen stil i grønt](docs/bilder/stil.png)

**Formen** er «Liggende (16:9)» for skjerm, prosjektor og vanlige
videoer, eller «Stående (9:16)» for mobil og for videoer til TikTok,
Reels og Shorts. Lysark ser på sidene i fila og merker formen som passer,
med «Anbefalt».

![Valget ved import: utseende, stil og form](docs/bilder/import.png)

Uansett hva du velger, kan tekst og bilder flyttes og endres etterpå.
Seksjonene i PowerPoint og bokmerkene i en PDF blir kapitler. Lysark
sier fra om det som ikke kom med.

### 2. Rediger lysarkene

Klikk for å velge, dra for å flytte, dobbeltklikk for å skrive. Det du
flytter, fester seg til kantene og midten av de andre elementene og av
lysarket, og til like mellomrom. Hold Alt nede for å la være. Under
«Element» retter knappene inn og fordeler flere elementer jevnt.

**Nye lysark.** «Nytt lysark» gir et lysark med tittel og tekst. Pila ved
siden av viser flere oppsett: forside, kapittelside, to kolonner, tre
punkter, bilde og tekst, store tall, spørsmål til salen og flere. Boksene
har en grå hjelpetekst som bare vises i Lysark. Høyreklikk på et lysark og
velg «Lagre som mal» for å bruke det igjen, også i andre forelesninger.

![Oppsettene du kan velge når du lager et nytt lysark](docs/bilder/maler.png)

**Kapitler.** Stå på lysarket der kapittelet skal begynne, trykk «Nytt
kapittel» over lysarklista, og skriv navnet. Du får en kapittelside med
nummer og navn, og Lysark holder dem riktige når du flytter kapitler eller
gir dem nytt navn. Studentene ser kapitlene i
«Innhold». Høyreklikk på et lysark eller et kapittel for å flytte det, gi
det nytt navn eller slette det. Lysark og hele kapitler kan også dras dit
du vil ha dem, og pila foran et kapittel skjuler lysarkene i det.

![Lysarklista med kapitler, og menyen du får når du høyreklikker](docs/bilder/kapitler.png)

**Lister og figurer.** «Sett inn» og «Figur» gir deg en liste, en rad, et
rutenett, en prosess, en syklus, lag, en sammenligning, en tidsakse, et
søylediagram eller et linjediagram. I en liste skriver du rett i boksene:
Enter gir en ny boks, og resten ordner seg jevnt. Under «Oppsett» bytter du
mellom liste, rad, rutenett, prosess, syklus og lag uten at teksten blir
borte. Har du løse bokser fra før, merker du dem og velger «Gjør om til
liste». Tall til et diagram kan du lime rett inn fra et regneark.

![En syklus med tre bokser, mens det skrives i den ene](docs/bilder/liste.png)

![Et søylediagram, med tabellen for tallene til høyre](docs/bilder/figur.png)

**Nettverk og streker.** «Nettverk» er en figur med noder og koblinger.
I skjemaet skriver du hvilke noder og koblinger som finnes, og på
lysarket drar du nodene dit du vil. Koblingene følger med. Alle streker
og piler kan formes: dra i midten av en strek for å bøye den. En ende
fester seg til en boks, eller til en annen strek, og følger med når den
flyttes.

![Et nettverk med tre noder, og skjemaet til høyre](docs/bilder/nettverk.png)

**Steg.** Under «Steg» bestemmer du hva som skal skje, ett trykk om
gangen: noe kommer inn, noe markeres, noe tas bort, eller bildet zoomer
inn på et utsnitt. Lysark foreslår hvordan hver ting kommer inn: en pil
tegnes, søyler vokser, et stort tall teller opp. Du kan velge noe annet.

![Fanen «Steg» med stegene til et lysark](docs/bilder/steg.png)

**«Lær mer».** Høyreklikk på hva som helst og velg «Legg til «Lær mer»»
for å gi studentene mer stoff: tekst, bilder, video, tabeller,
nettsider og figurer du har laget på et lysark. Bilder kan du søke fram
i Wikimedia Commons og Openverse, og Lysark setter inn hvem som har
laget dem. Studenten trykker på «+», og en boks spretter ut ved siden
av.

**Quiz.** «Sett inn» og «Quiz» gir deg et spørsmål studentene svarer på i
forelesningen: flervalg med ett eller flere riktige svar, eller sant eller
usant. Studenten får vite med en gang om svaret er riktig, ser forklaringen
din hvis du har skrevet en, og kan prøve igjen. Svarene lagres ikke og
sendes ingen steder. I videoen kommer riktig svar når du går videre.

![En quiz på et lysark, med skjemaet til høyre](docs/bilder/quiz.png)

**Merker på et bilde.** Velg et bilde og trykk «Legg til merke» for å
peke ut det viktige i bildet, med tall og forklaring eller med
etiketter.

### 3. Les inn stemmen

Skriv manus under lysarket om du vil ha noe å lese etter, og trykk «Les
inn» i fanen «Lyd». Manuset står ved siden av lysarket mens du snakker.
Det er bare for deg, og vises ikke for studentene. Pil høyre går til neste steg eller neste lysark, pil venstre
går tilbake, og «Velg lysark» hopper dit du vil. Opptaket går hele
tiden, som et vanlig videoopptak: går du tilbake til et lysark, vises
det en gang til i videoen.

Vil du være med i bildet, krysser du av for «Kamera». Da vises ansiktet
ditt i en sirkel på lysarket, og blir med i videoen. Dra sirkelen dit
den ikke dekker noe, også mens du leser inn.

![Innlesing: lysarket til venstre, manuset til høyre](docs/bilder/les-inn.png)

Når du trykker «Ferdig», lagres opptaket i bakgrunnen, og du kan
arbeide videre med lysarkene imens.

Etterpå kan du klippe bort feil, legge inn pauser og ta om et stykke.
Opptaket ditt endres aldri, så alt kan angres. Et lysark uten lyd står
så lenge du sier i feltet «Tid uten lyd», og du kan velge at et lysark
ikke skal være med i videoen.

![Lyden til et lysark, med stegene som merker](docs/bilder/lyd.png)

### 4. Legg på musikk

I fanen «Tidslinje» står lysarkene på rad, med stemmen, musikken og
annen lyd under. Dra en lydfil på plass, og musikken dempes av seg selv
mens du snakker. Lysark følger ikke med musikk; bruk filer du har lov
til å bruke.

![Tidslinja med lysark, stemme og musikk](docs/bilder/tidslinje.png)

### 5. Del den

- **HTML-fila** er ferdig når du har lagret. Legg den ut til studentene.
  Har du lest inn stemmen, kan de trykke «Spill av». «Forhåndsvis» viser
  forelesningen slik de ser den.
- **«Eksporter video»** gir en MP4-fil med kapitler og med teksting
  ved siden av, eller en GIF av et kort klipp. Du kan også lage en
  video av bare noen få lysark. En stående forelesning gir en stående
  video.

### Dette får studentene

En forelesning de blar i selv, med piltaster, mus eller finger. De kan dra
i **tidslinja** nederst for å finne fram, «+» åpner det du har lagt i «Lær
mer», og «Innhold» viser kapitlene.

![Forelesningen i nettleseren, med en «Lær mer»-boks åpen](docs/bilder/student.png)

## Greit å vite

- **Stilen «USN»** har de samme fargene, formene og skrifttypene som den
  visuelle profilen til Universitetet i Sørøst-Norge (USN). USNs logo
  følger ikke med; har du logopakka fra USN, peker du på den under
  «Innstillinger».
- **Manuset ligger i HTML-fila,** selv om det ikke vises. Den som leter i
  fila, kan finne det. Vil du ikke ha det med, fjerner du haken for «Ta
  med manuset i HTML-fila» under «Innstillinger».
- **Svarene på en quiz ligger i HTML-fila.** Studentene ser dem ikke før de
  har svart, men den som leter i fila, kan finne dem. Bruk derfor quizen til
  å lære av, ikke til prøver som teller.
- **Vil du arbeide videre på en annen maskin,** holder det å ta med
  HTML-fila. Har du lest inn stemmen og vil rette på opptakene der, velger
  du «Lagre som én fil med opptakene» under «Fil» og tar med den.
- **Forelesninger fra eldre utgaver** ligger i en prosjektmappe. Åpne den
  med «Åpne prosjektmappe» under «Fil», og trykk «Lag HTML-fil».
- **Nett.** Programmet kontakter nettet bare når du selv søker etter et
  bilde i Wikimedia Commons eller Openverse, eller henter et
  forhåndsbilde fra YouTube. Da sendes bare søkeordene. Ingenting skjer
  i bakgrunnen.
- **Mikrofon og kamera.** Mikrofonen brukes bare mens du leser inn.
  Kameraet brukes bare der, og bare når du selv har slått det på.
  Opptakene lagres på maskinen din og sendes ingen steder.
- **Bilder du søker fram** får opphavsperson, lisens og kilde med seg,
  og Lysark viser det for studentene. Lysark bruker Openverse, men er
  ikke godkjent eller støttet av Openverse.
- **YouTube** spiller rett i lysarket hos studentene. I videofila står
  en YouTube-video som stillbilde.
- **Formen** (liggende eller stående) velger du når forelesningen lages,
  og den gjelder hele forelesningen.
- **Plass på disken.** Opptak du har tatt om, blir liggende på maskinen.
  «Fil» og «Rydd i arbeidsmappa» legger det som ikke brukes, i
  papirkurven.

## Om prosjektet

Lysark er et privat prosjekt. Det er ikke laget, eid eller godkjent av
USN.

Programmet er fri programvare under
[GNU General Public License](LICENSE), versjon 3 eller senere, og kommer
uten garanti. **Forelesningene du lager, er dine egne**, og kan
deles på de vilkårene du selv vil
([EXPORT-EXCEPTION.md](EXPORT-EXCEPTION.md)).

Vil du bygge programmet selv eller se hvordan det er laget, står det i
[docs/utvikling.md](docs/utvikling.md).
