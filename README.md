<p align="center"><img src="client/public/logo-1quiz.svg" width="320" alt="1QUIZ"></p>

# 1QUIZ: de pubquiz van 1CON

Pubquiz-software voor de 1CON LAN-party. Eén computer draait de quiz, de beamer toont de vragen en iedereen speelt mee op zijn telefoon of pc. Geen accounts, geen internet nodig.

## Wat zit erin

- **Beheer** (`/admin`): meerdere quizzen, rondes en vragen; afbeeldingen, muziek en video uploaden; eigen thema per quiz (kleuren, lettertype, logo, achtergrond); importeren en exporteren als zip.
- **Quizmaster** (`/host`): bepaal het tempo met één knop (of spatiebalk), timer verlengen, media afspelen/pauzeren op de beamer, open vragen goed/fout rekenen, spelers beheren, springen naar elke vraag.
- **Beamer** (`/screen`): lobby met QR-code, ronde-intro, vragen met timer, onthulling met verdeling van antwoorden, tussenstand en podium met confetti.
- **Spelers** (`/`): naam invullen en meedoen; komt na een herlaad of slaapstand automatisch terug met behoud van punten.

**Vraagtypen**: meerkeuze (2 tot 6 opties), waar/niet waar, open vraag (tolerant voor hoofdletters, accenten en kleine typfouten) schatvraag (dichtstbij wint), **volgorde** (items in de goede volgorde zetten, met optionele deelpunten) en **aanwijzen** (een plek op een afbeelding aantikken). Elke vraag kan een afbeelding, audio- of videofragment hebben (met start- en stoptijd), plus aparte media bij het antwoord.

**YouTube**: plak een YouTube-link bij een vraag, met start- en stoptijd. De video speelt op de beamer; voor muziekvragen kun je het beeld verbergen (alleen geluid) en het pas bij het antwoord tonen. Hiervoor heeft de beamer-pc internet nodig. Voor een LAN zonder internet geef je per YouTube-fragment een **reservebestand** op (je eigen audio- of videofragment); dat speelt automatisch als YouTube niet bereikbaar is. Het quizmaster-scherm en de quizkaart laten zien welke fragmenten nog geen reservebestand hebben.

**Spelregels per quiz**: individueel of in teams, joker (één ronde dubbele punten), snelheidsbonus, afbeeldingen wel of niet op telefoons, animaties aan of uit (schermovergangen, schuivend scorebord, podium dat één voor één onthuld wordt).

## Gebruikers

Er zijn twee rollen:

- **Beheerder**: ziet, bewerkt en host alle quizzen, kan quizzen aan een andere quizmaster toewijzen en beheert de gebruikers (`/admin/users`).
- **Quizmaster**: ziet, bewerkt en host alleen de eigen quizzen en de quizzen die met hem of haar gedeeld zijn.

**Logboek** (`/admin/log`, alleen beheerders): inloggen (ook mislukte pogingen), quizzen aanmaken, bewerken, delen, importeren, exporteren en verwijderen, live quizzen starten en beëindigen, spelers die meedoen en gebruikersbeheer. Opgeslagen in `data/activity.log` en ook zichtbaar in de containerlog.

**Delen**: de eigenaar (of een beheerder) deelt een quiz via het deel-icoon op de quizkaart of onder Instellingen. Per quizmaster kies je *Bewerken* (aanpassen en hosten) of *Alleen hosten* (starten en besturen, niet wijzigen). Alleen de eigenaar en beheerders kunnen een quiz verwijderen, het delen aanpassen of de quiz overdragen. Wie een quiz mag hosten, mag ook een lopend spel van die quiz overnemen.

Bij de eerste start wordt de beheerder `admin` aangemaakt met het wachtwoord uit `QUIZ_PASSWORD` (standaard `quizmaster`). Wijzig dat wachtwoord daarna via je naam rechtsboven. Quizzen van vóór de gebruikersaccounts worden automatisch van de beheerder. Meerdere quizzen kunnen tegelijk live lopen. Elke quiz krijgt een eigen spelcode van vier tekens, een eigen beamerscherm (`/screen/CODE`) en een eigen QR-code. Spelers doen mee via de QR-code of door de code in te vullen op de startpagina. De beheerder ziet en bestuurt alle lopende quizzen; een quiz die 12 uur niets doet, wordt automatisch opgeruimd.

**Geluidseffecten** op het beamerscherm (nieuwe speler, ronde-intro, aftellen, tijd om, onthulling, tromgeroffel en fanfare bij het podium), per quiz uit te zetten.

**Uitslagen en hall of fame** (`/admin/results`): elke quiz die tot de eindstand gespeeld wordt, wordt bewaard onder de huidige editie (bijv. *1CON 2026*). De hall of fame telt overwinningen, podiumplekken en punten op over edities heen; `/fame` toont hem op de beamer.

**Back-up** (`/admin/backup`, beheerders): één zip met alle quizzen, media, gebruikers, uitslagen en het logboek. Terugzetten voegt alleen toe wat ontbreekt en overschrijft niets.

**Testquiz**: bij de start wordt eenmalig de quiz *1CON Testquiz: alles erin* toegevoegd, met vier rondes (muziek, film, games, nieuws) en alle vraagtypen en mediasoorten, inclusief YouTube. Bestaande quizzen blijven ongemoeid; verwijder je de testquiz, dan komt hij niet terug. Alle media in de testquiz is zelf gemaakt (melodieën uit het publieke domein, eigen video's en afbeeldingen).

## Starten met Docker (aanbevolen, cloud-VM of eigen laptop)

De image staat op Docker Hub als [`bonzo261/1quiz`](https://hub.docker.com/r/bonzo261/1quiz) (voor gewone pc's en voor ARM, zoals een Raspberry Pi of Apple Silicon).

**Snel, met één commando:**

```bash
docker run -d --name 1quiz -p 3000:3000 \
  -e QUIZ_PASSWORD=geheim \
  -v ./data:/data \
  --restart unless-stopped \
  bonzo261/1quiz:latest
```

**Of met Docker Compose** (download alleen [`docker-compose.yml`](docker-compose.yml)):

```bash
QUIZ_PASSWORD=geheim docker compose up -d
```

Bijwerken naar de nieuwste versie: `docker compose pull && docker compose up -d`.

Zelf bouwen vanuit de broncode kan ook: clone de repository, vervang in `docker-compose.yml` de regel `image:` door `build: .` en start met `docker compose up -d --build`.

Open daarna `http://<adres-van-de-computer>:3000`. Quizzen en media worden bewaard in de map `data/`.

Optionele instellingen (omgevingsvariabelen):

| Variabele | Betekenis | Standaard |
|---|---|---|
| `QUIZ_PASSWORD` | Wachtwoord van de eerste beheerder (`admin`), alleen gebruikt bij de eerste start | `quizmaster` |
| `PUBLIC_URL` | Vast adres voor de QR-code, bijv. `http://quiz.example.nl` | adres waarmee het beamerscherm geopend is |
| `PORT` | Poort | `3000` |
| `CAST_APP_ID` | App ID van je Cast-ontvanger; zet de castknop in het quizmaster-scherm aan | uit |

> **Tip voor de QR-code:** open het beamerscherm via het netwerkadres van de server (bijv. `http://192.168.1.20:3000/screen`), niet via `localhost`. Dan klopt de QR-code automatisch voor iedereen.

### Casten naar een Chromecast

Met `CAST_APP_ID` verschijnt in Chrome op het quizmaster-scherm een knop **Casten**. Het beamerscherm draait dan op de Chromecast zelf, met geluid, en je laptop is vrij.

1. Registreer in de [Google Cast SDK Developer Console](https://cast.google.com/publish) (eenmalig 5 dollar) een **Custom Receiver** met als URL `https://<jouw-domein>/cast`.
2. Voeg onder *Devices* je Chromecast toe (serienummer). Ongepubliceerde apps werken alleen op geregistreerde apparaten.
3. Zet het App ID als `CAST_APP_ID` in je container en herstart.

Zonder Chromecast kun je ook in Chrome het tabblad casten, of op Apple-apparaten AirPlay gebruiken.

## Starten zonder Docker

Nodig: [Node.js](https://nodejs.org) 20 of nieuwer.

```bash
npm run setup   # installeren en bouwen (eenmalig)
npm start
```

De server toont bij het opstarten de adressen waarop spelers kunnen meedoen.

## Zo verloopt een quizavond

1. Ga naar `/admin`, log in met je account en maak of bewerk een quiz.
2. Open `/host` op de laptop van de quizmaster en kies **Open de lobby**.
3. Klik op **Beamerscherm openen** (of open `/screen/CODE` op de beamer) en klik één keer voor geluid en volledig scherm.
4. Spelers scannen de QR-code (of vullen de spelcode in) en vullen hun naam in.
5. Druk op **spatie** om door de quiz te gaan: ronde-intro, vraag, sluiten, antwoord, tussenstand, eindstand.

## Nieuwe versie op Docker Hub zetten

Elke push naar `main` bouwt automatisch een nieuwe `latest` via GitHub Actions. Een versie vastleggen doe je met een tag:

```bash
git tag v1.0.0 && git push origin v1.0.0   # levert bonzo261/1quiz:1.0.0 en :1.0
```

De workflow heeft twee repository secrets nodig: `DOCKERHUB_USERNAME` (`bonzo261`) en `DOCKERHUB_TOKEN` (een access token van Docker Hub).

## Ontwikkelen

```bash
npm install
npm run dev          # server op :3000
npm run dev:client   # Vite met hot reload op :5173 (proxyt naar :3000)
```

Techniek: Node.js, Express, Socket.IO, React en Vite. Opslag in gewone JSON-bestanden onder `data/`. Lettertypes zitten in de build, zodat alles offline werkt.
