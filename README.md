> **Release 2026.12.13-vedetten.2:** zie `UPDATE_V2.md` in de hoofdmap voor actuele installatie, PIN, tabletvergrendeling, teststatus en wijzigingen. Onderstaande basisdocumentatie beschrijft ook de oorspronkelijke versie.

# Vedettencup — functionele versie 1

**Build: 2026.12.13-vedetten.1 · 13 december 2026**

Een zelfstandige beheerapp, tafelbediening en bezoekersweergave voor de Vedettencup. Het startprofiel is **32 koppels op acht tafels**. De kerstvormgeving volgt later; deze versie richt zich op indeling, uitslagen, doorstroming en gedeelde tafelbediening.

De lokale versie is bruikbaar om een volledig toernooi te oefenen. De online adapter, serverfuncties en toegangsregels zijn meegeleverd. Laurens heeft op 13 december 2026 de repository [laurensijdo74-lab/vedettencup](https://github.com/laurensijdo74-lab/vedettencup) opgegeven. Dit pakket staat klaar om daar te uploaden; upload, Pages-publicatie en Firebase-aansluiting zijn vanuit de ontwikkelomgeving niet bevestigd. De echte online praktijktest is nog nodig voordat deze versie voor het evenement wordt vrijgegeven.

## Publiceren op de gekozen GitHub-locatie

Volg eerst [GITHUB_START.md](GITHUB_START.md). Upload de inhoud van dit pakket naar de hoofdmap van de repository en kies bij **Settings → Pages** de bron **Deploy from a branch**, branch **main**, map **/(root)**. De werkende `index.html` staat in deze uitgave direct in de hoofdmap; de kijkpagina staat in `kijken/index.html`.

Beoogde adressen na publicatie:

- Beheer: https://laurensijdo74-lab.github.io/vedettencup/
- Kijken: https://laurensijdo74-lab.github.io/vedettencup/kijken/

Deze URL's zijn de verwachte standaardadressen; hun online werking is nog niet geverifieerd. GitHub Pages verzorgt de pagina's. Gedeelde gegevens op verschillende apparaten werken pas na het aansluiten en deployen van de meegeleverde Firebase-backend. Maak het echte configuratiebestand pas met de webgegevens van dat project.

## Direct beginnen

1. Open `index.html` op je laptop in een browser, of open de gepubliceerde beheerpagina.
2. Kies **Test met 32 koppels**.
3. Controleer het voorstel met acht poules van vier.
4. Kies **Start 1e ronde**.
5. Open **Overzicht → Tafelscherm** bij tafel 1.
6. Tik eventueel een bankshot aan, kies het winnende koppel en bevestig de uitslag. Na vier seconden verschijnt de volgende partij.
7. Via **Beheer → Uitslagen** kun je centraal invoeren of een uitslag met reden corrigeren.
8. Kies **Kijken** om het overzicht van alle tafels te bekijken. Deze weergave heeft geen scoreknoppen.

Tafelbediening gebruikt binnen een lokaal bestand dezelfde pagina met een URL-hash. Er wordt geen ander lokaal tabletbestand gezocht. Op afzonderlijke apparaten is een gehoste HTTPS-versie met Firebase nodig; lokale bestanden wisselen geen gegevens tussen apparaten uit.

### Zelf gegevens invoeren

Kies **Nieuw toernooi**. De wizard heeft vijf stappen:

| Stap | Wat stel je in? |
|---|---|
| Toernooi | Naam, datum, aanwezig/starttijd, fysieke tafels en testmarkering |
| Koppels | Samengestelde koppels, losse A/B-spelers met vaste koppels, of een bestaande poule- en tafelindeling |
| Spelregels | Winstpunten, bankbonus per fase, best-of, heen/terug, gelijke standen, afmeldingen en extra plaatsen |
| Tafels & indeling | Tafels per ronde; lijstvolgorde, loting of handmatige aanpassing; spreiding in de tussenronde; KO-indeling |
| Controleren | Aantallen koppels, poules, tafels en wedstrijden; daarna aanmaken als voorstel |

De eerste ronde wordt pas actief als de wedstrijdleiding het voorstel start. De instellingen blijven daarna bereikbaar. Instellingen voor toekomstige rondes en herberekening van de huidige puntentelling worden afzonderlijk behandeld.

## Vooringestelde toernooiopzet

| Fase | Indeling | Reguliere wedstrijden |
|---|---|---:|
| 1e ronde | 8 poules van 4; één vaste tafel per poule; eenmaal tegen elkaar | 48 |
| Tussenronde | 16 bovenste koppels in 4 poules; 16 overige koppels in 4 poules; iedereen doet mee | 48 |
| Kwartfinale | 8 poulewinnaars uit de tussenronde | 4 |
| Halve finale | 4 winnaars | 2 |
| Finale | 2 winnaars | 1 |
| **Totaal** | Zonder extra beslissingswedstrijden | **103** |

Ieder koppel heeft in het startprofiel zes reguliere poulewedstrijden: drie in ronde 1 en drie in de tussenronde. Iedere fase begint met een nieuw klassement.

Het scherm telt **aangemaakte** wedstrijden. Na het starten van ronde 1 zie je dus 48 geplande wedstrijden. De 48 wedstrijden van de tussenronde verschijnen nadat het voorstel daarvan is gestart. De latere knock-outpartijen worden op dezelfde manier toegevoegd.

### Regels in deze versie

- Standaard **2 punten voor winst**, 0 voor verlies. Het aantal winstpunten is instelbaar.
- Maximaal één gecallde, gelukte bankshot per koppel per wedstrijd. Standaard 1 bonuspunt, ook voor de verliezer.
- Bankbonus staat standaard aan in beide poulerondes en uit in de knock-outfase. Je kunt dit per fase aanpassen.
- In knock-out bepalen de frames de winnaar; een eventuele bankshot wordt apart geregistreerd en verandert niet wie de wedstrijd heeft gewonnen.
- Best-of en één of twee ontmoetingen per pouletegenstander zijn instelbaar. Standaard één frame en eenmaal tegen elkaar.
- Gelijke punten worden nooit stilzwijgend op alfabet beslist. Je kunt gewonnen wedstrijden, onderling resultaat, beslissingswedstrijd, loting of een handmatige beslissing instellen.
- Een relevante onbesliste gelijkestand blokkeert doorstroming. Een gelijke stand volledig binnen de bovenste twee hoeft de splitsing niet tegen te houden.
- Een beslissingswedstrijd heeft één frame, geen bankbonus en voegt geen gewone poulepunten toe. Bij meer dan twee koppels wordt een beslissingspoule gemaakt; een nieuwe gelijke stand blijft een zichtbaar beslispunt.
- Uitval of niet spelen kan als walkover worden ingevoerd. Bij het afmelden van een koppel kies je of eerdere pouleresultaten blijven staan of vervallen.
- Er is geen automatische vrijgave van tafels. Beheer geeft een tafel bewust vrij nadat de resterende en toekomstige planning is gecontroleerd.

### Instelling die vooraf wordt gecontroleerd

Met de regel **acht kwartfinalisten via één winnaar per poule** heeft de laatste pouleronde altijd acht poules en acht ingeplande tafels. De wizard en instellingen weigeren een afwijking die later tot een onmogelijke kwartfinale leidt. Ronde 1 kan bijvoorbeeld zes of tien tafels gebruiken als ronde 2 acht tafels gebruikt en die fysiek beschikbaar zijn. Bij rechtstreeks naar de kwartfinale heeft ronde 1 acht poules.

Andere aantallen kwalificatieplaatsen per poule zijn nog geen aparte speelvorm in deze versie. Maak zo’n andere opzet niet door alleen het aantal tafels te veranderen.

## Rol van de wedstrijdleiding

Tijdens een gewone ronde verwerken tafelverantwoordelijken de uitslagen. Beheer hoeft de invoer niet nogmaals goed te keuren. Het overzicht toont per tafel de actieve wedstrijd en de resterende partijen.

Na afronding maakt de app een voorstel voor de volgende ronde, zolang de noodzakelijke standen vaststaan. De wedstrijdleiding controleert koppels en tafels, kan ze aanpassen en klikt **Start volgende ronde**. Bij een onopgeloste gelijkestand, afmelding of ongeldige indeling vraagt de app om een concrete beslissing.

Uitslagen corrigeren mag vanuit beheer. Is een vervolg al gestart, dan moet dat vervolg eerst bewust worden teruggezet; de app verplaatst geen al spelende koppels achteraf zonder ingreep. Een gewijzigde bronuitslag maakt een bestaand voorstel verouderd, terwijl de handmatige conceptwijzigingen zichtbaar blijven.

Het logboek registreert handelingen en, bij een uitslagwijziging, de oude en nieuwe score. Het schermlogboek is begrensd; maak regelmatig een JSON-back-up.

## Eén apparaat per tafel

De online versie bevat eenmalige QR-koppeling per tafel. De vaste tablet blijft aan dezelfde tafel gekoppeld, ook wanneer een nieuwe ronde andere koppels aan die tafel toewijst. Een vervangende telefoon gebruikt een nieuwe QR-code; na overname weigert de server verdere invoer van het oude apparaat.

Beheer houdt altijd invoerrechten. Bij een kapotte tablet kan een tafel worden omgezet naar **Alleen de wedstrijdtafel**. Deelnemers geven daar hun uitslag door. Andere tafels blijven via hun tablets werken.

Een koppeling is een verleend invoerrecht. De aanduiding “gekoppeld” is geen permanente controle of het fysieke apparaat nog online is.

## Import en testbestanden

| Bestand | Gebruik |
|---|---|
| `data/testtoernooi-32-start.json` | Importeren via **Back-up importeren**; ronde 1 is gestart, 0 van 48 wedstrijden gespeeld |
| `data/koppels-32.txt` | 32 fictieve samengestelde koppels, één per regel |
| `data/spelers-64-A-B.txt` | 64 fictieve spelers; 32 A en 32 B; willekeurige lijstvolgorde |
| `data/indeling-32.csv` | Voorbeeld met kolommen `koppel;poule;tafel`, zonder nieuwe loting |
| `data/simulatie-32-resultaat.json` | Controleverslag van een volledig doorgerekend toernooi; geen startbestand |

De nieuwe JSON-structuur heet schema 1. Een back-up van een oudere Pool- of Vedettencup-index wordt niet automatisch geconverteerd. Importeer daarvan de koppels als tekst of maak een gecontroleerde omzetting; de app weigert een onverenigbare back-up. Importeren maakt een afzonderlijke kopie en overschrijft niet stilzwijgend het geopende toernooi.

## Online aansluiten en testen

Volg `docs/ONLINE_SETUP.md`. Die beschrijft het eigen Firebase-project, een beheeraccount, de regels/functies, GitHub Pages of Firebase Hosting en de eerste praktijktest.

De eerste proef is bewust klein: beheer op de laptop, tablet op tafel 1, telefoon op tafel 2 en een afzonderlijke kijker. Test tegelijk invoeren, correcties, telefoonovername en centrale invoer. Breid daarna uit naar alle acht apparaten en een volledige rondeovergang.

Bij volledige verbindingsuitval kan de reeds geopende beheerapp noodinvoer lokaal bewaren. De app meldt dat de server die wijzigingen nog niet heeft bevestigd. Na herstel wordt bewust gesynchroniseerd; conflicten vragen een beslissing. De app moet daarvoor al geladen zijn en de browser moet blijvende opslag toestaan. Deze versie is nog geen volledig offline geïnstalleerde PWA.

## Relatie met de bestaande Pool-apps

De aangeleverde beheerindex `2026.12.12.9` en kijkindex `2026.12.13-mobile.9` waren de functionele referenties voor beheer, wizard, best-of-invoer, uitslagcorrecties, back-up, publieksweergave en mobiele bediening. De bronbestanden zijn ongewijzigd gebleven.

De toernooimodule en opslag zijn voor Vedettencup opnieuw opgebouwd. Het bestaande weekend-/Carrousel-format, de oude eenpuntentelling, finale als eindpoule en Break & Run zijn niet hetzelfde als deze Vedettencupregels. In deze versie is bankshot daarom een afzonderlijk gegeven en zijn tafelopdrachten gescheiden van beheer.

Dit is een zelfstandige functionele eerste versie. Het is geen volledige migratie van alle historische Pool-instellingen, prognoses en tv-animaties. De rijke kerstthema’s, verdere tv-regie en definitieve vormgeving volgen na de online functionele proef.

## Ontwikkeling

```sh
npm run build
npm test
npm run serve
```

`npm run build` heeft geen te downloaden frontendbibliotheken nodig. Het maakt de twee zelfstandige HTML-bestanden zowel in de hoofdmap en `kijken/` voor GitHub Pages als in `dist/` voor Firebase Hosting. Het kopieert dezelfde toernooi-engine naar de backend. De publicatiekopieën blijven daardoor gelijk. Open na `npm run serve` `http://localhost:8080/`.

Gebruik de bronbestanden in `src/` voor latere wijzigingen en bouw daarna opnieuw. `index.html`, `kijken/index.html` en de HTML-bestanden in `dist/` zijn gegenereerde bestanden.

Serverdependencies worden afzonderlijk geïnstalleerd volgens de onlinehandleiding. De Firebase-configuratie staat bewust niet op een bestaand productieproject ingesteld.

Zie `docs/TESTRAPPORT.md` voor wat werkelijk is getest en wat nog moet worden uitgevoerd.
