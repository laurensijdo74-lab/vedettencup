> **Release 2026.12.13-vedetten.2:** zie `UPDATE_V2.md` in de hoofdmap voor actuele installatie, PIN, tabletvergrendeling, teststatus en wijzigingen. Onderstaande basisdocumentatie beschrijft ook de oorspronkelijke versie.

# Vedettencup op GitHub zetten

**Voor:** https://github.com/laurensijdo74-lab/vedettencup  
**Datum:** 13 december 2026  
**Appversie:** 2026.12.13-vedetten.1  
**Pakket:** github-start.1

Dit pakket bevat de eerder geteste functionele app, broncode, testbestanden en Firebase-bestanden. De app-logica is gelijk aan functionele versie 1. De publicatiebestanden staan nu direct op de juiste plek voor GitHub Pages. De daadwerkelijke repository-inhoud, publicatie en cloudverbinding zijn nog niet geverifieerd.

## 1. Bestanden uploaden

1. Pak de ZIP uit op je computer.
2. Open de uitgepakte map `vedettencup`.
3. Open de GitHub-repository en kies **Add file → Upload files**. Bij een nog lege repository kun je **uploading an existing file** gebruiken.
4. Sleep de **inhoud** van de uitgepakte map naar het uploadvenster: alle bestanden en submappen samen. Upload de ZIP niet als één bestand en sleep niet alleen de buitenste map `vedettencup` naar GitHub.
5. Geef bijvoorbeeld als committekst **Eerste functionele Vedettencup-versie** en klik **Commit changes**.

In de hoofdmap moet nu `index.html` staan, naast de map `kijken`, waarin ook een `index.html` staat. Als GitHub al inhoud toont die je zelf hebt toegevoegd, controleer die voordat je een bestand met dezelfde naam vervangt.

## 2. GitHub Pages inschakelen

1. Open **Settings → Pages** in deze repository.
2. Kies bij **Source**: **Deploy from a branch**.
3. Kies branch **main** en map **/(root)**.
4. Klik **Save**.
5. Wacht tot GitHub de publicatie als geslaagd toont. Dat kan enkele minuten duren.

GitHub ondersteunt voor deze manier van publiceren de hoofdmap of `/docs`. Dit pakket gebruikt de hoofdmap. Zie de [officiële Pages-handleiding](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## 3. De pagina's openen

| Onderdeel | Adres na succesvolle publicatie |
|---|---|
| Beheer | https://laurensijdo74-lab.github.io/vedettencup/ |
| Toeschouwers | https://laurensijdo74-lab.github.io/vedettencup/kijken/ |
| Tafelapparaat | De eigen QR-link uit beheer, met tafel- en toernooi-identiteit |

Begin met beheer. Kies **Test met 32 koppels**, controleer het voorstel en start ronde 1. Er horen acht poules van vier en 48 geplande wedstrijden voor de eerste ronde te verschijnen. Een lokaal testtoernooi wordt nog niet tussen apparaten gedeeld.

## 4. Daarna Firebase aansluiten

GitHub Pages publiceert de pagina's. Voor uitslagen op meerdere tablets en telefoons zijn het eigen Firebase-project, Authentication, Firestore, de toegangsregels en de serverfuncties nodig. Volg hiervoor [docs/ONLINE_SETUP.md](docs/ONLINE_SETUP.md).

De eerstvolgende Firebase-stap is een nieuw project maken, daarin een web-app registreren en de publieke webconfiguratie beschikbaar maken. Daarna kunnen we `vedetten-config.json` voor deze installatie invullen. Gebruik hiervoor de **web-appconfiguratie**, geen service-accountbestand, privésleutel of beheerderswachtwoord. De configuratie staat niet in dit pakket omdat het nieuwe Firebase-project nog niet bekend is.

De meegeleverde Cloud Functions vereisen voor publicatie het Blaze-abonnement; dat staat ook in de onlinehandleiding. De backend is nog niet naar een echte Firebase-omgeving gedeployd of met fysieke tablets getest.

## Bestaande toeschouwersapps

De wens is vastgelegd om Vedettencup vanuit de bestaande Pool-toeschouwersapps bereikbaar te maken. Het voorstel is een extra toernooikeuze die de nieuwe kijkpagina opent. Die koppeling is nog niet aan de bestaande apps toegevoegd; controleer daarvoor eerst hun actuele gepubliceerde bronversie.

## Veelgestelde vragen

**Ik krijg op de hoofd-URL een 404.**  
Controleer of `index.html` direct in de repositoryhoofdmap staat, of Pages `main / (root)` gebruikt en of de publicatie is geslaagd. Alleen HTML onder `dist/` is voor deze Pages-instelling niet voldoende.

**Beheer en tablet tonen ieder een ander toernooi.**  
Controleer of Firebase al is ingericht. In de lokale test heeft elke browser eigen gegevens. Na het aansluiten van Firebase moet een eerder lokaal gebruikt apparaat via **Verbinding** bewust naar de gedeelde omgeving overschakelen.

**Kijken toont niets.**  
Configureer eerst dezelfde online omgeving voor beheer en kijken. Publiceer vervolgens het toernooi expliciet vanuit beheer. Alleen een geüploade kijkpagina maakt lokale toernooigegevens niet openbaar.

**Hoe werk ik later de app bij?**  
Wijzig de bronnen in `src/` en voer `npm run build` uit. Die stap bouwt de HTML in de hoofdmap, in `kijken/` en onder `dist/` samen. Upload de bijbehorende nieuwe versie, inclusief actuele documentatie en controleverslag.

## Wat voor dit pakket is gecontroleerd

Zie [docs/GITHUB_PACKAGING.md](docs/GITHUB_PACKAGING.md). De eerder uitgevoerde functionele tests staan in [docs/TESTRAPPORT.md](docs/TESTRAPPORT.md). De GitHub- en Firebase-publicatie mogen pas als geslaagd worden beschouwd na controle van de echte online omgeving.
