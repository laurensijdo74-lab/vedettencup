# Vedettencup - release 2026.12.13-vedetten.2

Bron: aangeleverde `vedettencup-actueel.zip`, GitHub-archiefcommit `03adadf08c0a7892da8a12e4d266658ce4aef3b2`, inclusief de later in Cloud Shell aangepaste `functions/package.json` en `functions/package-lock.json`. De actuele live remote is niet zelfstandig geverifieerd. Bestaande database en toernooi-ID's blijven behouden; geen datamigratie vereist.

## Wijzigingen en functieregister
- Beheer > Tafels & apparaten: afzonderlijke QR-koppeling/overname blijft; nieuwe algemene Tabletstart-link voor een vrije tafel; optionele centrale viercijferige koppel-PIN per toernooi. Geen standaard-PIN. Beheer stelt de PIN in of schakelt hem uit. PIN is uitsluitend voor koppelen, niet voor ontgrendelen.
- Gekoppelde fysieke apparaten: automatisch vergrendeld, geen Beheer-link of tafelwissel, ook na herladen en navigatie terug. Beheerpreview en lokale test blijven afsluitbaar via Voorbeeld sluiten. Een eerder gekoppeld apparaat met geldige serverbinding blijft gekoppeld. De binding is aan het browserprofiel gebonden, niet aan de fysieke hardware; dit is geen OS-kioskmodus.
- Beheer > Ontgrendelen / ontkoppelen: server trekt invoerrechten in; online tablet keert naar tafelkeuze terug. Vervangende QR neemt een tafel over. PIN kan geen bezette tafel overnemen. Uitgeschakeld apparaat kan pas na nieuwe koppeling weer invoeren. Bij offline tablet wordt de wijziging zichtbaar na herstel van verbinding; geen nieuwe tabletuitslag offline. Centrale noodinvoer blijft zoals voorheen.
- Verbindingsstatus: heartbeat circa iedere minuut wanneer tablet zichtbaar is; na 150 seconden zonder contact wordt status niet recent bereikbaar. Beheer ververst de status circa iedere 30 seconden wanneer het tafeloverzicht zichtbaar is. Geen garantie dat de tablet fysiek is uitgeschakeld. Vier nieuwe functies: vcSetPairingPin, vcTableOptions, vcClaimTablePin, vcHeartbeat. Tafelrechten worden server-side gecontroleerd. PIN-hash met salt/scrypt in private collectie; maximaal tien foute pogingen per vijf minuten per toernooi; beheer kan PIN wijzigen of QR gebruiken.
- Rondevoorstel: canonieke sortering van objectkeys, niet van arrays. Firestore-volgorde mag voorstel niet ongeldig maken; echte instellingen-/uitslagwijzigingen nog wel. Een al in versie 1 aangemaakt voorstel kan eenmalig Nieuw voorstel vereisen; controleer handmatige indeling vóór opnieuw genereren.
- FAQ / versie in beheer toegevoegd. Geen wijzigingen in toernooiformat, puntentelling, ontwerp, bestaande Pool-apps of Firebase-projectconfiguratie. Bestaande overrides en package-lock uit ZIP behouden.

## Teststatus
- Node.js 22: build, npm test: 54 geslaagd, 0 mislukt, 1 overgeslagen (echte Firebase-emulator); syntaxcontrole functions geslaagd. Tests bevatten onder meer mock-backend, PIN, overname, directe rechten, canonicalisatie en gemockte DOM/tablet UI.
- Chromium met Playwright geprobeerd; navigatie werd door de browseromgeving geblokkeerd (ERR_BLOCKED_BY_ADMINISTRATOR). Geen geslaagde echte browser- of fysieke-apparaatproef voor deze release claimen.
- Live Firebase en nieuwe emulatortest niet vanuit deze omgeving uitgevoerd. Verplicht uitvoeren in Cloud Shell vóór deployment. Eerdere live test v1 blijft bevestigd door gebruiker; geen nieuwe live versie gepubliceerd.

## Installatie in twee stappen
1. Download het updatepakket en upload de ZIP via Cloud Shell (menu met drie puntjes > Upload, naar home). Controleer eerst of niemand sinds de aangeleverde bron nog andere wijzigingen in GitHub heeft gezet. In Cloud Shell vanuit de bestaande projectmap:

```bash
cd ~/vedettencup
git fetch origin main
git rev-parse origin/main
```

Verwachte commit: `03adadf08c0a7892da8a12e4d266658ce4aef3b2`. Bij een andere commit eerst afstemmen. Dan:

```bash
unzip -o ~/VEDETTENCUP_Update_v2.zip -d ~/vedettencup
nvm use 22
npm run build
npm --prefix functions ci
npm --prefix functions run check
npm test
firebase emulators:exec --project demo-vedettencup --only auth,firestore,functions "node tests/cloud-emulator.test.cjs"
```

Controleer `PASS cloud emulator v2` en de overige testresultaten. Indien test blijft hangen na PASS, stop met Ctrl+C. Bij fouten niet deployen. Pas daarna:

```bash
firebase deploy --only functions --project vedettencup
```

2. Na geslaagde backend-publicatie: pak dezelfde ZIP lokaal uit en upload de inhoud naar de bestaande GitHub-repository (Add file > Upload files; hoofdmap en submappen behouden). Commit met omschrijving `Vedettencup v2 - tabletlock en PIN`. Dit slaat ook de aangepaste package.json en package-lock op. Geen nieuwe repository nodig. Firestore-regels zijn onveranderd en al gepubliceerd; de catch-all regel sluit de nieuwe PIN-collectie af. Geen bestaande gegevens verwijderen. Na geslaagde GitHub Pages-publicatie herlaad beheer en tablets.

## Praktijktest na publicatie
1. Open bestaand online testtoernooi, Tafels & apparaten, bevestig build .2. Stel een eigen viercijferige koppel-PIN in. Behoud PIN privé.
2. Koppel tafel 1 met QR, tafel 2 met algemene Tabletstart-link en PIN. Beheerknop ontbreekt; herlaad de tablet, controleer dezelfde tafel. Voer op beide een uitslag in, herstel vanuit beheer en controleer Kijken.
3. Ontgrendel tafel 1 centraal; controleer tafelkeuze, geen scoreknoppen en probeer opnieuw koppelen aan een vrije tafel. Test telefoonovername, oude tablet mag geen uitslagen invoeren. Controleer heartbeatstatus en centrale invoer.
4. Maak nieuw testtoernooi; Start 1e ronde moet zonder Nieuw voorstel werken. Test ook rondeovergang. Controleer bestaande testgegevens en back-up.
