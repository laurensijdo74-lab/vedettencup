> **Release 2026.12.13-vedetten.2:** zie `UPDATE_V2.md` in de hoofdmap voor actuele installatie, PIN, tabletvergrendeling, teststatus en wijzigingen. Onderstaande basisdocumentatie beschrijft ook de oorspronkelijke versie.

# Vedettencup: gedeelde testomgeving

Deze functionele build werkt direct lokaal. Voor afzonderlijke telefoons en tablets zijn een gehoste app, Firebase Authentication, Firestore en de meegeleverde callable functies nodig. GitHub bewaart en publiceert de statische bestanden; Firebase verwerkt de gedeelde uitslagen en controleert de bevoegdheden.

De opgegeven GitHub-repository is `laurensijdo74-lab/vedettencup`. Dit pakket is daarop voorbereid; de daadwerkelijke upload en Pages-instellingen zijn vanuit de ontwikkelomgeving nog niet geverifieerd. Er is nog geen Firebase-project geconfigureerd of gedeployd. De bestaande Pooltoernooi-productieomgeving wordt nergens als standaard gebruikt.

## 1. Maak een aparte omgeving

1. Maak in de Firebase-console een **nieuw Vedettencup-testproject** en registreer een web-app.
2. Maak Firestore aan. Kies een Europese regio en gebruik de meegeleverde `firestore.rules` bij het deployen.
3. Schakel in Authentication **E-mail/wachtwoord** en **Anoniem** in.
4. Voeg je beheeraccount toe via Authentication. Maak in Firestore een document `admins/JOUW_AUTH_UID` met het booleaanse veld `enabled: true`. Dit document wordt alleen via de vertrouwde Firebase-console/CLI aangemaakt; de app kan zichzelf geen beheerrechten geven.
5. Voor het deployen van Cloud Functions is het Blaze-abonnement van Firebase nodig. Lokale emulatortests kunnen zonder een productieproject. Zie de [officiële Cloud Functions-handleiding](https://firebase.google.com/docs/functions/get-started).

## 2. Configuratie

Kopieer `vedetten-config.example.json` naar `vedetten-config.json` in de hoofdmap en vul de **webconfiguratie** van de nieuwe Firebase-app in. Bij `npm run build` wordt deze ook naar `dist/` gekopieerd. De beheerapp kan deze configuratie ook via **Verbinding** krijgen. Voor een nieuw tablet of een nieuwe kijker hoort de gedeelde configuratie op de website beschikbaar te zijn.

```json
{
  "firebase": {
    "apiKey": "WEB_API_KEY",
    "authDomain": "jouw-vedettenproject.firebaseapp.com",
    "projectId": "jouw-vedettenproject",
    "appId": "WEB_APP_ID"
  },
  "region": "europe-west1",
  "sdkVersion": "13.4.0"
}
```

Dit zijn de publieke identificatiegegevens van de web-app. Er hoort **geen service-accountbestand, privésleutel of beheerderswachtwoord** in deze configuratie of in GitHub. Alle schrijfrechten worden op de server gecontroleerd.

Beheer, Kijken en de tabletlinks moeten dezelfde Firebase-configuratie gebruiken. Een `file://`-bestand op een telefoon is alleen geschikt voor de lokale test; gebruik voor het gedeelde toernooi de gehoste HTTPS-link.

## 3. Bouw en deploy

Gebruik Node.js 22. Vanuit de map van dit pakket:

```sh
npm run build
npm --prefix functions install
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules,functions,hosting
```

Selecteer bij `firebase use --add` het nieuwe Vedettencup-project. `firebase.json` bevat al de hosting- en function-instellingen; opnieuw `firebase init` uitvoeren is niet nodig en kan de voorbereide bestanden overschrijven. De build kopieert de gedeelde toernooimodule naar `functions/engine.cjs`.

Firebase Hosting gebruikt de map `dist`. De ingang is `index.html`; de bezoekersweergave staat in `kijken/index.html`.

### Als de app via GitHub Pages wordt gehost

Upload de inhoud van dit pakket naar de hoofdmap van [de opgegeven repository](https://github.com/laurensijdo74-lab/vedettencup). Kies **Settings → Pages → Deploy from a branch → main → /(root)**. De build levert `index.html` en `kijken/index.html` direct op de juiste plek; `dist/` is de bijbehorende Firebase Hosting-uitvoer. De verwachte beheer-URL is `https://laurensijdo74-lab.github.io/vedettencup/`. Publiceer de backend en regels afzonderlijk via Firebase:

```sh
firebase deploy --only firestore:rules,functions
```

Voeg `laurensijdo74-lab.github.io`, indien nodig, toe aan Authentication → Settings → Authorized domains. De app gebruikt relatieve links en werkt onder het repositorypad. De kijkpagina is `https://laurensijdo74-lab.github.io/vedettencup/kijken/`; die leest hetzelfde configuratiebestand uit de hoofdmap.

**Eerder lokaal getest?** Ga op dat apparaat naar **Verbinding → Gedeeld via het eigen Firebase-project → Verbinding toepassen**. Een opgeslagen keuze voor lokale tests wordt bewust niet door een nieuw configuratiebestand vervangen. Een nieuw apparaat zonder opgeslagen verbindingskeuze schakelt bij een geldige webconfiguratie automatisch naar de online verbinding.

## 4. Eerste praktijktest met drie apparaten

1. Open op de laptop de gehoste beheerapp, kies de online verbinding en log in als beheerder.
2. Maak **Test met 32 koppels**, controleer het voorstel van acht poules en start de eerste ronde.
3. Ga naar **Tafels & apparaten → Tafel 1 → Koppelen / overnemen**. Scan de QR-code met de tablet.
4. Koppel tafel 2 aan een telefoon. Iedere tafel heeft één actieve koppeling. Een code is vijftien minuten geldig en eenmaal te gebruiken. Het maken van een nieuwe code maakt een oudere ongebruikte code ongeldig. Een bestaande tablet blijft werken totdat de nieuwe code daadwerkelijk wordt gebruikt.
5. Voer op beide tafels tegelijk een uitslag in. Controleer in beheer dat beide resultaten blijven staan. Test ook een bankshotpunt bij het verliezende koppel.
6. Publiceer Kijken expliciet vanuit beheer. Open `kijken/index.html` op een ander apparaat; alle tafels zijn daar zichtbaar, zonder invoerrechten.
7. Corrigeer vanuit beheer een uitslag. Controleer beide tafelweergaven en Kijken.
8. Maak een nieuwe QR-code voor tafel 1 en koppel een vervangende telefoon. Het oude apparaat moet bij een nieuwe invoerpoging de melding krijgen dat de tafel is overgenomen.
9. Zet tafel 2 op **Alleen de wedstrijdtafel**. De tablet blijft meekijken; de uitslag kan alleen vanuit beheer worden aangepast.
10. Herhaal daarna met alle acht tablets en voer een volledige ronde en overgang naar de tussenronde uit.

Een tablet bewaart de anonieme koppeling in de browser, ook bij opnieuw openen. Verwijderde websitegegevens of een andere browser vereisen een nieuwe QR-koppeling. Beheer gebruikt een apart aanmeldkanaal, zodat het koppelen van een tafelscherm de beheerderssessie niet overneemt.

## 5. Bij verbindingproblemen

**Tablet zonder verbinding:** er wordt geen onbevestigde uitslag als online opgeslagen gepresenteerd. De verantwoordelijke geeft de uitslag door aan de wedstrijdtafel. Andere tafels kunnen blijven spelen zolang zij verbinding hebben.

**Beheer zonder verbinding:** als het toernooi vooraf is geladen en de browser IndexedDB toestaat, kan de ingelogde beheerder lokaal doorgaan. De status vermeldt hoeveel wijzigingen nog niet online bevestigd zijn. Maak ook een JSON-back-up van deze lokale stand. Deze wijzigingen zijn tot synchronisatie niet op andere apparaten zichtbaar.

**Verbinding terug:** gebruik **Controleer synchronisatie** en synchroniseer bewust. De server verwerkt iedere actie tegen de actuele stand. Een gelijktijdige wijziging aan dezelfde wedstrijd levert een conflict op; deze wordt niet automatisch overschreven. Beoordeel de lokale wijziging en de actuele serverstand, bewaar indien nodig eerst een back-up, en voer daarna de juiste correctie in. Overgangen en andere algemene wijzigingen controleren ook de bronversie van het toernooi.

Tijdens een volledige uitval kan een lokale wijziging op de laptop andere apparaten niet meteen blokkeren. Spreek daarom aan de tafels af dat de centrale wedstrijdtafel tijdelijk de registratie doet. Als een oude tablet toch een uitslag verstuurt zodra zij weer verbinding heeft, wordt een strijdige lokale correctie bij het synchroniseren als conflict behandeld.

Noodinvoer staat lokaal in de browser. Zonder blijvende browseropslag weigert de online adapter noodinvoer; dan blijven papieren registratie en een geëxporteerde back-up de uitweg. Opnieuw openen zonder internet vereist dat de app zelf nog beschikbaar is; deze versie is nog geen volledig offline geïnstalleerde PWA.

## 6. Servermodel

- `vcTournaments/{id}`: gedeelde toernooistand. Clients kunnen dit document niet rechtstreeks wijzigen.
- `vcTournaments/{id}/receipts/{actionId}`: serverontvangst per opdracht; opnieuw versturen van dezelfde opdracht telt niet dubbel.
- `admins/{uid}`: vertrouwd toegekende beheerrechten.
- `vcTableSessions/{toernooi_tafel}` en `vcBindings/{uid}`: huidige tafelbinding en oplopend sessienummer. Alleen de actieve binding mag invoeren.
- `vcPairings/{tokenHash}`: eenmalige, aflopende koppeling. Alleen een hash staat op de server; de geheime code verschijnt in de QR-link, niet in de publieke toernooistand.

De server leest bij iedere opdracht de laatste toernooiversie, controleert rol en tafelsessie, voert één domeinactie uit en schrijft het resultaat in een Firestore-transactie. Scores op verschillende tafels kunnen daardoor niet elkaars oudere kopie terugschrijven. Een wedstrijd heeft bovendien een eigen revisienummer voor conflicten op dezelfde uitslag.

Het toernooi wordt begrensd op 850 kB, zodat het onder de Firestore-documentgrens blijft. Het directe schermlogboek bewaart de laatste 250 handelingen; ontvangstbewijzen voor opdrachten blijven afzonderlijk staan. Een grotere toernooiopzet vraagt later een verdere opsplitsing van het datamodel.

## 7. Geautomatiseerde emulatortest

De cloudtest staat in `tests/cloud-emulator.test.cjs`. Deze weigert productieprojecten en gebruikt uitsluitend een project-ID die met `demo-` begint.

```sh
npm run build
npm --prefix functions install
firebase emulators:exec --project demo-vedettencup --only auth,firestore,functions "node tests/cloud-emulator.test.cjs"
```

De test maakt tijdelijke emulatoraccounts en controleert twee gelijktijdige tafeluitslagen, een herhaalde opdracht, concurrerende correcties, toegang tot de verkeerde tafel, telefoonovername, centrale invoer, directe Firestore-schrijfpogingen en publiceren van Kijken.

**Validatiestatus bij oplevering:** de domein- en lokale integratietests worden in het pakket uitgevoerd en apart gerapporteerd. De daadwerkelijke Firebase-emulator en live cloudomgeving konden in deze ontwikkelomgeving niet worden gestart: de Firebase-pakketten/CLI zijn niet aanwezig en de pakketdownload werd door de netwerktoegang geblokkeerd. Deze cloudtest is daarom een uitvoerbare verplichte vervolgstap, geen reeds geslaagde live test. De praktijktest met echte tablets blijft eveneens nodig.

## Bronnen voor de aansluiting

- [Firebase Web SDK installeren](https://firebase.google.com/docs/web/setup)
- [Callable Functions](https://firebase.google.com/docs/functions/callable)
- [Firestore-transacties](https://firebase.google.com/docs/firestore/manage-data/transactions)
- [Anonieme authenticatie](https://firebase.google.com/docs/auth/web/anonymous-auth)
- [Aanmeldstatus bewaren](https://firebase.google.com/docs/auth/web/auth-state-persistence)
- [Cloud Functions starten en deployen](https://firebase.google.com/docs/functions/get-started)

De Firebase-documentatie is geraadpleegd op 13 december 2026. De webadapter gebruikt de op die pagina's vermelde modulaire SDK 13.4.0; de functies zijn op Node.js 22 ingesteld.
