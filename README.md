# AulaSeek · UNINA Monte Sant'Angelo

Web app **mobile-first** per scoprire in tempo reale che lezione si sta tenendo in un'aula del Complesso Universitario di **Monte Sant'Angelo (UNINA)**, trovare rapidamente **aule libere per studiare** ed esplorare la **mappa interattiva del campus e le piantine SVG per edificio/piano**.

## Funzionalità
- **Mappa interattiva del Campus (Leaflet + OpenStreetMap)** con poligoni cliccabili per gli edifici di MSA (Edifici 1, 2, 3, 5a, 5b, 6, 7, 8, 10) e stato occupazione live.
- **Piantine interne SVG cliccabili** per edificio e piano (verde = libera, rosso = lezione in corso).
- **Trova Aula Libera**: elenco ordinato per durata residua fino alla prossima lezione.
- **Ricerca istantanea & Time-travel**: cerca per aula, corso o docente e consulta qualsiasi giorno/ora con il selettore **Adesso / Scegli giorno e ora**.
- **Preferiti & Tema chiaro/scuro**: aule preferite salvate in `localStorage` senza login.

## Fonti dati & Pipeline Python modulare
Lo script `scraper/run_sync.py` normalizza i nomi delle aule tramite `data/room_aliases.json` e salva gli orari in `data/aulaseek.db` (SQLite), preservando automaticamente la cache precedente in caso di errore di una fonte:
- `scraper/connectors/easyacademy.py`: API JSON live di **Easy Academy UNINA** per tutte le 12 sedi di Monte Sant'Angelo.
- `scraper/connectors/demi_pdf.py`: estrazione automatica delle griglie PDF dal sito del **DEMI (Economia)**.
- `scraper/connectors/dept_pdfs.py`: scansione automatica delle pagine e dei PDF di **DiSES, Fisica, Matematica (DMA), Informatica (DIETI), Biologia, Chimica, Geologia (DiSTAR)**, più supporto per PDF locali posizionati in `scraper/local_pdfs/<dipartimento>/`.

## Avvio locale

```bash
# 1. Installa le dipendenze Node (su Windows PowerShell usa npm.cmd se npm.ps1 è bloccato)
npm.cmd install

# 2. Sincronizza gli orari live nel database SQLite locale
python scraper/run_sync.py

# 3. Avvia il server di sviluppo Next.js
npm.cmd run dev
```

Apri [http://localhost:3000](http://localhost:3000) nel browser.
