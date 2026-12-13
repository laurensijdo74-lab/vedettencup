> **Update .2:** 54 geslaagd, 0 mislukt, 1 overgeslagen; echte Firebase-emulatortest en fysieke tabletproef nog niet uitgevoerd voor .2. Chromium geblokkeerd door omgeving. Zie `UPDATE_V2.md`. Hieronder het historische testrapport v1.

# Testverslag — Vedettencup functionele versie 1

**Datum:** 13 december 2026  
**Build:** 2026.12.13-vedetten.1  
**Profiel:** 32 koppels, acht tafels, twee poulerondes en kwartfinale/halve finale/finale.

## Resultaat en praktische grens

De toernooiwerking en lokale browserbediening zijn daadwerkelijk uitgevoerd. De Node-suite bevat **49 tests: 48 geslaagd, één expliciet overgeslagen, nul mislukt**. De overgeslagen test betreft de echte Firebase-emulator. Daarbovenop zijn de HTML-apps met echte IndexedDB-opslag in WebKitGTK getest en zijn QR-codes met een onafhankelijke decoder teruggelezen.

**Er heeft nog geen test op een uitgerold Firebase-project of op acht fysieke tablets plaatsgevonden.** De code voor die aansluiting is aanwezig. De praktijkproef met aparte apparaten blijft een noodzakelijke vervolgstap vóór gebruik op 20 december.

## 1. Toernooimodule — 31 geslaagde tests

Bron: `tests/engine.test.cjs`.

- Startindeling: acht poules van vier, één vaste tafel per poule, 48 wedstrijden.
- Volledig doorgerekend toernooi: **48 + 48 + 4 + 2 + 1 = 103 reguliere wedstrijden**.
- Alle 32 koppels door; 16 in de bovenste en 16 in de overige groep.
- Geen automatische start van een nieuwe ronde.
- Verliezend koppel kan één bankpunt krijgen. Punten en gewonnen wedstrijden worden apart berekend.
- Open bankregistratie beïnvloedt het klassement pas na bevestiging van de wedstrijd.
- Eén actie opnieuw aanbieden telt niet dubbel. Een oude wedstrijdrevisie kan geen actuele uitslag vervangen.
- Tablets kunnen alleen hun eigen actieve tafelwedstrijd wijzigen. Beheer kan centrale invoer doen.
- Centrale invoermodus en pauze blokkeren de betreffende tabletacties.
- Voorrang voor een geplande partij behoudt de oorspronkelijke volgorde van de overige wedstrijden.
- Gelijke punten worden volgens de ingestelde criteria behandeld. Een relevante onbesliste grens blokkeert plaatsing.
- Beslissingswedstrijden voegen geen gewone poulepunten toe en hebben één frame, ook bij best-of-3 in de gewone poule.
- Een cyclische gelijke stand blijft een zichtbaar beslispunt.
- Handmatige indelingswijzigingen blijven in een voorstel bewaard; gewijzigde brongegevens maken het voorstel verouderd.
- Ontbrekende/dubbele koppels en dubbele tafeltoewijzing blokkeren het starten.
- Huidige en toekomstige regels worden onderscheiden. Een gestarte vervolgronde beschermt bronuitslagen tegen onbedoelde wijziging.
- Het vaste KO-schema gebruikt expliciet poulevolgorde 1–8, 2–7, 3–6, 4–5.
- Bij een gedeeltelijke handmatige KO-wissel blijven alle gekwalificeerde koppels beschikbaar om de wijziging af te maken.
- Afmelding, walkover en het behouden/laten vervallen van pouleresultaten zijn getest.
- Een afmelding na een echte KO-winst blijft traceerbaar; in de volgende ronde kan de tegenstander een walkover krijgen.
- Een heropende finale schakelt een eventuele winnaarsweergave terug naar live.
- Het vrijgeven van een tafel controleert toekomstige afhankelijkheden.
- Import weigert ongeldige koppels, wedstrijden en uitslagen.
- Een laatste pouleronde met zes, zeven, negen of tien poules wordt vooraf geblokkeerd bij de ingestelde acht poulewinnaars. Ronde 1 met zes tot tien tafels en ronde 2 met acht is afzonderlijk gevalideerd.

Het samenvattende simulatieresultaat staat in `data/simulatie-32-resultaat.json`. Het downloadbare startbestand bevat juist nog **geen gespeelde wedstrijden**.

## 2. Serverbeleid en noodinvoer — 15 geslaagde tests

Bronnen: `tests/backend-validation.test.cjs`, `tests/backend-functions.test.cjs` en `tests/cloud-queue.test.cjs`.

De callable functies zijn getest met een transactionele Firestore-testvervanger. De noodinvoer gebruikt de echte adaptercode met een vervangende netwerktransportlaag. Dit bewijst de onderzochte logica, niet de werking van een reeds uitgerolde Firebase-dienst.

Gecontroleerd: gelijktijdige opdrachten voor acht tafels, herhaalde actie-ID’s, strijdige correcties, rolrechten, één actieve tafelkoppeling, telefoonovername, centrale invoer, een apparaat naar een andere tafel verplaatsen, importgrenzen en lokale noodinvoer. Een lokaal conflict blijft na opnieuw openen bestaan totdat het bewust wordt opgelost. Tablets presenteren onbevestigde offline invoer niet als opgeslagen.

## 3. Echte browserintegratie — 7 geslaagde controles

Verslag: `docs/validation/integration-webkit-report.json`.

WebKitGTK draaide acht onafhankelijke tafelcontexten met echte IndexedDB-opslag. Alle acht gelijktijdige resultaten bleven behouden. Getest zijn ook rolbeperkingen, bankpunt bij verlies, herhaalde acties, oude revisies, eenmalige QR-koppeling, telefoonovername, centrale invoer en het bijwerken van een afzonderlijke kijker via BroadcastChannel.

Dit betreft lokale browsercontexten. Het is geen vervanging van de proef met acht fysieke apparaten via internet/wifi.

## 4. Bediening van de HTML-app — 7 geslaagde controles

Verslag: `docs/validation/ui-webkit-report.json`.

In de echte interface zijn alle zeven beheerpagina’s geopend. Een testtoernooi is aangemaakt en gestart; een tabletuitslag met bankshot is bevestigd en vanuit beheer gecorrigeerd. De afzonderlijke Kijken-index toont alle tafels en tafelgegevens zonder invoerknoppen.

De winnaarsaankondiging verdween na circa vier seconden: gemeten **3.943 ms na het afronden van de klikhandler**. De volledige route met 103 reguliere wedstrijden is in de app doorlopen. De wizard bewaart aangepaste winstpunten, bankshot in de kwartfinale en een indeling op de aangeleverde lijstvolgorde.

Er was geen horizontale overflow in de geteste kijkervensters van 1024 × 768 en 390 × 844. Dit is geen volledige test op ieder telefoon- of tabletmodel.

## 5. Gerichte regressie — 5 geslaagde controles

Verslag: `docs/validation/final-regression-webkit-report.json`.

Een toekomstige datumwijziging gevolgd door herberekening van de huidige winstpunten werkte via de werkelijke formulieren. De rondedatum bleef vastgelegd; de punten werden herberekend. Verder zijn onbesliste kwalificatiemarkering, blokkeren van deelnemerswijzigingen na start, selectie van handmatige extra plaatsen, de achtpoulecontrole en een volledige handmatige KO-wissel gecontroleerd. Een afzonderlijke browserproef bevestigt dat Kijken live blijft bijwerken wanneer de beheerder daarvoor op de instellingenpagina stond.

## 6. Openen als lokaal bestand — 3 geslaagde controles

Verslag: `docs/validation/file-webkit-report.json`.

De distributie is geopend via `file://`. Een lokaal testtoernooi kon worden aangemaakt en gestart. Tafelbediening veranderde alleen de URL-hash van hetzelfde bestand. Terug naar beheer behield zowel toernooi als bestandspad. Hiermee is de eerdere navigatiefout in de onderzochte browser aangepakt; afzonderlijke telefoonbrowsers moeten nog praktisch worden gecontroleerd.

## 7. QR-code

Twee Node-tests slagen. Drie QR-codes zijn bovendien met de onafhankelijke systeemdecoder libzbar exact teruggelezen: een korte URL, een lange koppellink met token en UTF-8-tekst. De QR-code wordt geheel in de app gemaakt, zonder een geheime koppellink naar een externe QR-dienst te sturen.

## Nog uitvoeren

1. Firebase Authentication, Firestore, functies en toegangsregels in de eigen testomgeving installeren.
2. De meegeleverde echte Firebase-emulatortest uitvoeren.
3. Beheer op een laptop, tafel 1 op een tablet, tafel 2 op een telefoon en Kijken op een afzonderlijk apparaat controleren.
4. Gelijktijdige invoer, correctie, telefoonovername, centrale invoer en herstel na verbindingsverlies proberen.
5. Uitbreiden naar alle acht apparaten en een volledige rondeovergang uitvoeren.

De bestaande referentie-indexen zijn tijdens deze bouw niet gewijzigd. De hashcontrole staat in `docs/SOURCE_BASELINE.json`.
