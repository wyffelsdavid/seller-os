# SELLER OS — Bol Business Manager

Een volledig lokale financiële cockpit voor je bol.com-verkoopactiviteiten: producten, voorraad (FIFO of gewogen gemiddelde), verkopen, kosten, advertenties, btw, cashflow, winst & verlies, herinvesteringsadvies, scenarioanalyse en rapporten.

- **Geen backend, geen abonnement, geen betaalde API.** Alles draait in je browser.
- **Gratis te hosten via GitHub Pages.**
- **Elk cijfer is controleerbaar**: klik op een KPI of resultaatlijn om de berekening te zien.
- **Werkelijk / geschat / geprojecteerd** wordt overal apart aangeduid.

> Geen koppeling met de bol.com-API. Verkopen voer je manueel in of importeer je via CSV. De app geeft geen fiscaal, juridisch of financieel advies.

---

## Snel starten (lokaal)

Vereist: [Node.js](https://nodejs.org) 20 of hoger.

```bash
npm install
npm run dev        # ontwikkelserver op http://localhost:5173
npm test           # financiële unit tests
npm run build      # productiebuild in ./dist
npm run preview    # build lokaal bekijken
```

## Publiceren op GitHub Pages

1. Maak een nieuwe repository op GitHub (bv. `seller-os`).
2. Push deze map:
   ```bash
   git init
   git add .
   git commit -m "SELLER OS"
   git branch -M main
   git remote add origin https://github.com/<jouw-gebruikersnaam>/seller-os.git
   git push -u origin main
   ```
3. Ga op GitHub naar **Settings › Pages** en kies bij **Source**: **GitHub Actions**.
4. De workflow `.github/workflows/deploy.yml` draait de tests, bouwt de app en publiceert ze. Na ±1 minuut staat je app op `https://<jouw-gebruikersnaam>.github.io/seller-os/`.

Technische details:
- `vite.config.ts` gebruikt `base: './'` (relatieve paden), zodat de app werkt ongeacht de naam van je repository.
- De app gebruikt **hash-routing** (`#/dashboard`), dus er is geen 404-omleiding nodig op GitHub Pages.

## Mobiele web-app: installeren op het beginscherm

SELLER OS is bedoeld als **mobiele web-app**. Open het adres op je smartphone en zet de app op je beginscherm:

- **iPhone (Safari):** deelicoon (of ••• › Deel) › **Zet op beginscherm** › Voeg toe.
- **Android (Chrome):** menu › **App installeren** / Toevoegen aan startscherm.

Waarom: een app op het beginscherm heeft op iOS een **eigen, afgeschermde opslag**. Browsergeschiedenis en websitedata wissen in Safari raakt die normaal niet, en de 7-dagenregel van Safari (automatisch wissen van websitedata) geldt niet voor beginscherm-apps. In een gewone browser kunnen je gegevens wel verdwijnen door "Wis geschiedenis en websitedata", privévensters, opruim-apps of 7 dagen niet gebruiken.

Let op:
- Het **app-icoon verwijderen** verwijdert ook de gegevens van de app.
- Gegevens in Safari en in de beginscherm-app zijn **gescheiden**. Begonnen in Safari? Maak daar een JSON-back-up en zet die terug in de geïnstalleerde app.
- Gegevens gaan **niet automatisch mee** naar een nieuwe telefoon: gebruik JSON-back-ups (bv. in iCloud Drive).

De app toont in de browser automatisch een waarschuwing met installatie-instructies (onboarding, banner en Instellingen › Installatie & opslag). `public/manifest.webmanifest` en de iconen zorgen dat de app schermvullend opent.

## Gegevensopslag

- Alle gegevens worden automatisch opgeslagen in **IndexedDB** van je browser (sleutel `seller-os:data:v1`). Elke wijziging wordt binnen ±0,25 s bewaard; het opslagicoon onderaan de zijbalk toont de status.
- Valt IndexedDB weg (bv. bepaalde privévensters), dan gebruikt de app tijdelijk `localStorage` en toont ze een waarschuwing.
- De app vraagt de browser om **blijvende opslag** (`navigator.storage.persist`). In Instellingen zie je of dat gelukt is.
- Gegevens zijn **per browser en per toestel**. Een andere browser, een privévenster of het wissen van sitegegevens = lege app.
- Sluit je de pagina terwijl er nog een wijziging wordt opgeslagen, dan waarschuwt de browser je.

## Back-ups

- **Instellingen › Volledige back-up (JSON)** downloadt al je gegevens in één bestand. Bewaar het in iCloud, OneDrive of Dropbox.
- **Back-up terugzetten** controleert het bestand, toont een samenvatting (aantal producten, orders, …) en vraagt bevestiging voordat de huidige gegevens vervangen worden.
- **Financiële gegevens (CSV)** exporteert verkopen, kosten, aankopen en cashflow (standaard `;` en decimale komma voor Excel BE/NL — instelbaar).
- De app herinnert je aan een back-up als de laatste ouder is dan het ingestelde aantal dagen (standaard 7).
- Je kan een back-up ook terugzetten tijdens de onboarding (bv. op een nieuw toestel).

## Financiële regels die de app afdwingt

1. Omzet is geen winst; btw is geen omzet of winst (btw op verkopen wordt apart gehouden).
2. Voorraadaankopen zijn een **actief**. Ze worden pas kost (kostprijs verkochte goederen) bij verkoop, via FIFO of gewogen gemiddelde — consequent toegepast.
3. Transport, douanerechten en andere aankoopkosten worden in de kostprijs van de batch opgenomen (gedeelde kosten naar rato van de goederenwaarde). Niet-aftrekbare btw wordt deel van de kostprijs.
4. Retouren verminderen omzet en btw (terugbetaling), zetten verkoopbare stuks terug in voorraad tegen hun oorspronkelijke kostprijs en verwerken retourkosten.
5. Bundels verbruiken de voorraad van al hun onderdelen; bundelkostprijs = som van de onderdelen + eventuele bundelverpakking.
6. Advertentiekosten komen **uitsluitend** uit de advertentiemodule. Advertentieomzet is een deel van de totale omzet en wordt nooit extra opgeteld.
7. Kostencategorieën die al in een andere module zitten (productaankopen, bol-commissie/logistiek, Sponsored Products) kunnen niet nogmaals in Kosten worden ingevoerd.
8. Bol-commissies en logistieke tarieven zijn per product instelbaar; de app bevat geen (fictieve) officiële bol-tarieven. Ontbreken werkelijke orderkosten, dan wordt een schatting uit de productfiche gebruikt en zo gemarkeerd.
9. Herinvesteringen en opnames door de eigenaar zijn cashbewegingen, geen kosten.
10. Het btw-regime wordt nooit automatisch toegepast: de gebruiker kiest en bevestigt.

### Belangrijkste formules

| Grootheid | Formule |
|---|---|
| Omzet excl. btw | (verkoop incl. − korting − terugbetaling) ÷ (1 + btw%) |
| Brutomarge | omzet excl. − (kostprijs verkochte goederen + voorraadverliezen + rechtstreekse productkosten) |
| Bijdrage | brutomarge − commissie − logistiek − retourkosten − overige orderkosten − advertenties − andere verkoopkosten |
| Bedrijfsresultaat | bijdrage − algemene bedrijfskosten |
| Break-even prijs (incl.) | (kostprijs + vaste commissie + logistiek + verwachte retourkost [+ advertentie/st.]) ÷ (1/(1+btw) − commissie%) |
| ROAS | advertentieomzet ÷ advertentiekosten |
| ACoS | advertentiekosten ÷ advertentieomzet × 100 |
| TACoS | advertentiekosten ÷ totale omzet × 100 |
| Break-even ACoS | bijdrage vóór advertenties ÷ verkoopprijs incl. btw × 100 |
| Max. CPC | max. advertentiekost per verkoop × conversieratio (min. 50 klikken) |
| Herbestelpunt | verkoop/dag × levertermijn + veiligheidsvoorraad |
| Aanbevolen bestelling | verkoop/dag × (levertermijn + dekkingsdagen) + veiligheidsvoorraad − voorraad − onderweg |
| Veilig herinvesteerbaar | cash − openstaande facturen − btw-saldo − belastingreserve − sociale bijdragen − cashbuffer |

## Mappenstructuur

```
seller-os/
├─ .github/workflows/deploy.yml   GitHub Pages deployment (test + build + publish)
├─ public/favicon.svg
├─ src/
│  ├─ engine/                     Rekenmotor (los van de UI, volledig getest)
│  │  ├─ core.ts                  btw, orderlijn-, batch-, kost- en advertentieberekeningen
│  │  ├─ inventory.ts             voorraadmotor FIFO / gewogen gemiddelde, bundels, retouren, afschrijvingen
│  │  ├─ finance.ts               winst & verlies, cashledger, btw-positie, reserves, traces
│  │  ├─ products.ts              eenheidseconomie, break-even, max. CPC
│  │  ├─ ads.ts                   campagnemetrics, waarschuwingen, advies
│  │  ├─ advisor.ts               verkoopsnelheid, herbesteladvies, ranking, herinvesteringsplan, cashprognose
│  │  └─ insights.ts              automatische inzichten, gegevenscontrole, terugkerende kosten, scenario's
│  ├─ lib/                        types, standaardwaarden, opslag (IndexedDB), CSV, demo, hulpfuncties
│  ├─ components/                 UI-bouwstenen, layout, formulieren, CSV-import, grafieken
│  ├─ pages/                      Dashboard, Producten, Voorraad, Verkopen, Kosten, Advertenties,
│  │                              Financieel, Herinvesteren, Rapporten, Instellingen, Onboarding
│  └─ tests/engine.test.ts        financiële unit tests
├─ index.html, vite.config.ts, tailwind.config.js, tsconfig.json, package.json
└─ README.md, TESTRESULTATEN.md
```

## CSV-import van verkopen

Verkopen › **CSV-import**: kies een bestand → koppel kolommen (automatische suggestie op basis van kolomnamen) → controleer de preview → bevestig.

- Eén rij = één orderlijn; rijen met hetzelfde ordernummer worden één bestelling met meerdere producten.
- Producten worden herkend op EAN, SKU of exacte naam; onbekende producten kan je manueel koppelen of overslaan.
- Bestaande ordernummers worden als dubbel overgeslagen; rijen met fouten worden niet geïmporteerd.
- Datums `dd-mm-jjjj`, `dd/mm/jjjj` en `jjjj-mm-dd`; bedragen `1.234,56` of `1234.56`.

## PDF

Rapporten › **PDF / afdrukken** opent het afdrukvenster van je browser met een printvriendelijke opmaak (navigatie wordt verborgen). Kies daar "Bewaren als PDF". Er wordt geen externe PDF-dienst gebruikt.

## Gekende beperkingen (bewust en transparant)

- Geen bol.com-API: geen automatische order-, tarief- of uitbetalingssynchronisatie.
- Resultaten op transactiebasis (verkoop-, kost- en advertentiedatum). Retouren worden aan de oorspronkelijke verkoopdatum toegerekend.
- Btw op bol-facturen wordt berekend aan één instelbaar tarief. OSS, intracommunautaire verwerving en grensoverschrijdende verkopen worden niet automatisch aangegeven — controleer met je boekhouder.
- Belasting- en sociale reserves zijn instelbare percentages, geen berekening van je werkelijke aanslag.
- Gegevens worden niet automatisch tussen toestellen gesynchroniseerd (gebruik JSON-back-ups).

## Branding aanpassen

Naam: Instellingen › "Naam van de app". Kleuren: `tailwind.config.js` (`brand`, `accent`, `pos`, `neg`, `warn`). Favicon: `public/favicon.svg`.
