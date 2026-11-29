# Testresultaten — SELLER OS

Uitgevoerd op 29/11/2026 met `npm test` (Vitest 2) en `tsc` (TypeScript strict).

## Financiële unit tests — 22/22 geslaagd

```
 ✓ src/tests/engine.test.ts > 1. Voorraad aankopen zonder verkopen > aankoop verhoogt voorraadwaarde, niet de kosten; cash daalt incl. btw; btw is vordering
 ✓ src/tests/engine.test.ts > 2. Eén product verkopen > omzet excl. btw, btw apart, kostprijs via FIFO, winst correct
 ✓ src/tests/engine.test.ts > 3. Meerdere producten in één bestelling > per product én als totaal correct
 ✓ src/tests/engine.test.ts > 4. Een product retourneren > omzet, voorraad, terugbetaling en retourkost correct verwerkt
 ✓ src/tests/engine.test.ts > 4. Een product retourneren > niet-verkoopbare retour komt niet terug in voorraad
 ✓ src/tests/engine.test.ts > 5. Advertentiecampagne zonder verkopen > kost wordt verwerkt, waarschuwing + advies pauzeren
 ✓ src/tests/engine.test.ts > 6. Product met verlies verkopen > negatief resultaat en negatieve bijdrage
 ✓ src/tests/engine.test.ts > 7. Voorraad opnieuw aankopen (FIFO vs gewogen gemiddelde) > FIFO gebruikt oudste kostprijs eerst
 ✓ src/tests/engine.test.ts > 7. Voorraad opnieuw aankopen (FIFO vs gewogen gemiddelde) > WAC gebruikt gewogen gemiddelde
 ✓ src/tests/engine.test.ts > 8. Een bundel verkopen > voorraad van alle componenten daalt, kostprijs = som componenten
 ✓ src/tests/engine.test.ts > 8. Een bundel verkopen > bundelretour zet componenten terug
 ✓ src/tests/engine.test.ts > 9. Btw op een aankoop: wel of niet aftrekbaar > aftrekbaar → btw-vordering, kostprijs excl. btw
 ✓ src/tests/engine.test.ts > 9. Btw op een aankoop: wel of niet aftrekbaar > niet aftrekbaar → btw zit in de kostprijs van de voorraad
 ✓ src/tests/engine.test.ts > 9. Btw op een aankoop: wel of niet aftrekbaar > vrijstellingsregeling: geen btw op verkoop, kosten incl. btw
 ✓ src/tests/engine.test.ts > 10. Een herinvestering uitvoeren > herinvestering in voorraad = cashbeweging, geen kost
 ✓ src/tests/engine.test.ts > 10. Een herinvestering uitvoeren > herinvesteerbaar bedrag houdt rekening met reserves
 ✓ src/tests/engine.test.ts > Extra controles > verkoop zonder voorraad gebruikt geschatte kost en wordt gemarkeerd
 ✓ src/tests/engine.test.ts > Extra controles > afschrijving beschadigd product = voorraadverlies
 ✓ src/tests/engine.test.ts > Extra controles > eenheidseconomie: break-even prijs geeft nul bijdrage
 ✓ src/tests/engine.test.ts > Extra controles > herbesteladvies waarschuwt bij dreigend tekort
 ✓ src/tests/engine.test.ts > Extra controles > scenario: +5% prijs verhoogt winst
 ✓ src/tests/engine.test.ts > Extra controles > terugkerende kosten worden zonder duplicaten aangemaakt
      Tests  22 passed (22)
```

## Wat elke verplichte test controleert

| # | Scenario | Gecontroleerd |
|---|---|---|
| 1 | Voorraad aankopen zonder verkopen | resultaat = €0; voorraadwaarde = goederen + transport; cash daalt met bedrag incl. btw; btw wordt vordering |
| 2 | Eén product verkopen | omzet excl. = €25 bij €30,25 incl.; btw €5,25 apart; FIFO-kostprijs €12; verwachte uitbetaling = incl. − kosten × 1,21 |
| 3 | Meerdere producten in één bestelling | per product en totaal: omzet, kostprijs en bijdrage kloppen; telt als 1 order |
| 4 | Retour | omzet en btw verminderd; verkoopbare retour terug in voorraad tegen oorspronkelijke kostprijs; niet-verkoopbare retour blijft kost; retourkost verwerkt |
| 5 | Advertentiecampagne zonder verkopen | kost in resultaat; waarschuwing "kosten zonder verkopen"; advies "Campagne pauzeren"; geen advertentieomzet in totale omzet |
| 6 | Verkoop met verlies | negatieve bijdrage en negatief resultaat |
| 7 | Herbevoorrading | FIFO verbruikt oudste batch eerst (€34 voor 3 st.); gewogen gemiddelde €12/st. |
| 8 | Bundel verkopen | vest −1 en flasks −2 per bundel; bundelvoorraad = min(onderdelen); kostprijs = som onderdelen; bundelretour zet onderdelen terug |
| 9 | Btw aftrekbaar / niet aftrekbaar | aftrekbaar → kostprijs excl. btw + btw-vordering; niet aftrekbaar → btw in kostprijs; vrijstellingsregeling → geen btw op verkopen, kosten incl. btw |
| 10 | Herinvestering | nieuwe voorraadaankoop verlaagt cash, verhoogt voorraadwaarde, resultaat ongewijzigd; herinvesteerbaar = cash − reserves |

## Browsertest (Playwright, Chromium)

- Onboarding (btw-regime verplicht te kiezen) → demomodus → alle 10 schermen geopend op desktop (1440 px) en iPhone 13 (donkere modus): **0 JavaScript-fouten**.
- Klik op KPI opent de berekening (trace) — gecontroleerd voor "Netto resultaat vóór belastingen".
- Snelle invoer van een verkoop: product kiezen vult prijs, btw en geschatte bol-kosten in; live omzet/winst/uitbetaling; opgeslagen.
- CSV-import met `;`, decimale komma en twee datumformaten: 2 geldige rijen → 1 bestelling met 2 producten; onbekend EAN gemarkeerd; bestaand ordernummer als dubbel overgeslagen.
- Kost in categorie "Sponsored Products" wordt geblokkeerd met verwijzing naar de advertentiemodule (geen dubbeltelling).
- JSON-back-up gedownload en gevalideerd (39 orders, 5 producten).
- Rapporten (managementsamenvatting), scenarioanalyse en producteditor gerenderd.
