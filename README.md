<p align="center"><img src="client/public/logo-1quiz.svg" width="320" alt="1QUIZ"></p>

# 1QUIZ: de pubquiz van 1CON

Pubquiz-software voor de 1CON LAN-party. Eén computer draait de quiz, de beamer toont de vragen en iedereen speelt mee op zijn telefoon of pc. Geen accounts, geen internet nodig.

## Wat zit erin

- **Beheer** (`/admin`): meerdere quizzen, rondes en vragen; afbeeldingen, muziek en video uploaden; eigen thema per quiz (kleuren, lettertype, logo, achtergrond); importeren en exporteren als zip.
- **Quizmaster** (`/host`): bepaal het tempo met één knop (of spatiebalk), timer verlengen, media afspelen/pauzeren op de beamer, open vragen goed/fout rekenen, spelers beheren, springen naar elke vraag.
- **Beamer** (`/screen`): lobby met QR-code, ronde-intro, vragen met timer, onthulling met verdeling van antwoorden, tussenstand en podium met confetti.
- **Spelers** (`/`): naam invullen en meedoen; komt na een herlaad of slaapstand automatisch terug met behoud van punten.

**Vraagtypen**: meerkeuze (2 tot 6 opties), waar/niet waar, open vraag (tolerant voor hoofdletters, accenten en kleine typfouten) en schatvraag (dichtstbij wint). Elke vraag kan een afbeelding, audio- of videofragment hebben (met start- en stoptijd), plus aparte media bij het antwoord.

**Spelregels per quiz**: individueel of in teams, joker (één ronde dubbele punten), snelheidsbonus, afbeeldingen wel of niet op telefoons.

## Starten met Docker (aanbevolen, cloud-VM of eigen laptop)

```bash
git clone https://github.com/Bonzo261/1QUIZ.git
cd 1QUIZ
QUIZ_PASSWORD=geheim docker compose up -d --build
```

Open daarna `http://<adres-van-de-computer>:3000`. Quizzen en media worden bewaard in de map `data/`.

Optionele instellingen (omgevingsvariabelen):

| Variabele | Betekenis | Standaard |
|---|---|---|
| `QUIZ_PASSWORD` | Wachtwoord voor beheer en quizmaster | `quizmaster` |
| `PUBLIC_URL` | Vast adres voor de QR-code, bijv. `http://quiz.example.nl` | adres waarmee het beamerscherm geopend is |
| `PORT` | Poort | `3000` |

> **Tip voor de QR-code:** open het beamerscherm via het netwerkadres van de server (bijv. `http://192.168.1.20:3000/screen`), niet via `localhost`. Dan klopt de QR-code automatisch voor iedereen.

## Starten zonder Docker

Nodig: [Node.js](https://nodejs.org) 20 of nieuwer.

```bash
npm run setup   # installeren en bouwen (eenmalig)
npm start
```

De server toont bij het opstarten de adressen waarop spelers kunnen meedoen.

## Zo verloopt een quizavond

1. Ga naar `/admin`, log in en maak of bewerk een quiz.
2. Open `/host` op de laptop van de quizmaster en kies **Open de lobby**.
3. Open `/screen` op de beamer en klik één keer (voor geluid en volledig scherm).
4. Spelers scannen de QR-code en vullen hun naam in.
5. Druk op **spatie** om door de quiz te gaan: ronde-intro, vraag, sluiten, antwoord, tussenstand, eindstand.

## Ontwikkelen

```bash
npm install
npm run dev          # server op :3000
npm run dev:client   # Vite met hot reload op :5173 (proxyt naar :3000)
```

Techniek: Node.js, Express, Socket.IO, React en Vite. Opslag in gewone JSON-bestanden onder `data/`. Lettertypes zitten in de build, zodat alles offline werkt.
