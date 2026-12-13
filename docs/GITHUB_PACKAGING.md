> **Release 2026.12.13-vedetten.2:** zie `UPDATE_V2.md` in de hoofdmap voor actuele installatie, PIN, tabletvergrendeling, teststatus en wijzigingen. Onderstaande basisdocumentatie beschrijft ook de oorspronkelijke versie.

# GitHub-startpakket — controle en wijzigingen

**Datum:** 13 december 2026  
**Pakket:** github-start.1  
**Appversie:** 2026.12.13-vedetten.1  
**Opgegeven repository:** https://github.com/laurensijdo74-lab/vedettencup

## Wijzigingen voor publicatie

De eerder opgeleverde v1 is klaargemaakt voor GitHub Pages met **main / (root)**. De publicatiekopieën staan nu als `index.html` in de hoofdmap en `kijken/index.html` in de kijkmap. De bouwstap maakt deze kopieën tegelijk met `dist/`, zodat beide locaties dezelfde versie krijgen.

De README en onlinehandleiding vermelden de gekozen repository en de verwachte Pages-adressen. `GITHUB_START.md` beschrijft uploaden via de browser, Pages inschakelen en de volgende Firebase-stap. De configuratie wordt in de hoofdmap geplaatst en bij bouwen ook naar `dist/` gekopieerd. Er is nog geen actieve Firebase-configuratie opgenomen.

## Functieregister voor deze wijziging

| Onderdeel | Status in dit pakket |
|---|---|
| Toernooiregels, wizard, tafelinvoer, correcties, doorstroming | Bytegelijk aan v1; geen nieuwe sportieve of bedieningskeuzes |
| Backend en toegangsregels | Bytegelijk aan v1; nog niet live gedeployd |
| Beheer op repositoryhoofdpad | Publicatiebestand toegevoegd |
| Kijkpagina onder `/kijken/` | Publicatiebestand toegevoegd |
| Build van root en `dist/` samen | Ingebouwd en uitgevoerd |
| Upload- en Pages-instructie, FAQ | Toegevoegd en afgestemd op dit pakket |
| Bestaande Pool-toeschouwersapps als ingang | Eis vastgelegd; koppeling nog te bouwen |

## Gerichte controle: acht geslaagd

- Alle bestaande appbronbestanden, backendbestanden en Firestore-regels zijn bytegelijk aan v1.
- De beheer-HTML is bytegelijk aan de eerder geteste uitvoer en aan de `dist/`-kopie.
- De kijk-HTML is bytegelijk aan de eerder geteste uitvoer en aan de `dist/`-kopie.
- De beheerpagina is lokaal via HTTP onder `/vedettencup/` opgehaald.
- De kijkpagina is lokaal via HTTP onder `/vedettencup/kijken/` opgehaald.
- Het configuratievoorbeeld is lokaal via het bedoelde repositorypad opgehaald.
- Vier URL-gevallen bevestigen behoud van het repositorypad bij kijk- en tafelroutes, ook bij een kijk-URL zonder `index.html`.
- Er is geen actieve of verzonnen Firebase-projectconfiguratie in het pakket opgenomen.

Het machineleesbare verslag staat in `validation/github-packaging.json`. De volledige v1-tests staan in `TESTRAPPORT.md`; die zijn voor deze publicatieverpakking niet opnieuw uitgevoerd omdat de app- en backendcode ongewijzigd zijn.

## Nog te verifiëren

De ontwikkelomgeving kon de actuele repository-inhoud niet ophalen en heeft geen ingelogde GitHub-verbinding. Er is niets gepusht of online gepubliceerd. De gerichte HTTP-controles zijn lokaal uitgevoerd; ze bewijzen geen geslaagde GitHub Pages-deployment.

Firebase-configuratie, deployment, toegangscontrole op een echte omgeving en de praktijktest met afzonderlijke fysieke apparaten blijven open. GitHub Pages alleen zorgt niet voor synchronisatie tussen tablets.
