---
name: aulaseek-semester-update
description: Aggiorna gli orari, le aule e il database SQLite di AulaSeek (UNINA Monte Sant'Angelo) per il cambio semestre (es. 2° semestre a febbraio/marzo) scaricando i nuovi dati da EasyAcademy UNINA e dai PDF ufficiali di Economia (DEMI/DiSES) e Scienze (Fisica, Geologia, Biologia, Matematica, Informatica, Chimica).
---

# AulaSeek — Procedura di Aggiornamento Semestre (2° Semestre / Febbraio)

Usa questa skill quando inizia un nuovo semestre accademico (in particolare il **2° semestre a febbraio/marzo**) per aggiornare completamente gli orari e le aule di **AulaSeek** (Complesso Universitario UNINA di **Monte Sant'Angelo**).

## 1. Architettura del progetto

- **Frontend / API (Next.js + `node:sqlite`)**:
  - `data/aulaseek.db` — Database SQLite locale con tabelle `rooms`, `lessons`, `sync_runs`.
  - `data/room_aliases.json` — Registro canonico delle **141+ aule** MSA (capienza, edificio, piano, alias).
  - `data/msa_buildings.json` — Planimetrie SVG di tutti gli 11 edifici (`ed1..ed10`, `ed5a`, `ed5b`).
  - `src/app/api/schedule/route.ts` — Stato aule in tempo reale (`?date=YYYY-MM-DD&time=HH:MM`).
  - `src/app/api/rooms/[id]/route.ts` — Orario multi-giorno per singola aula (`?date=YYYY-MM-DD`).
  - `src/app/api/occupancy/route.ts` — Grafico occupazione posti MSA per fasce da 30 min e picchi settimanali.
- **Pipeline Python (`scraper/`)**:
  - `scraper/run_sync.py` — Orchestratore principale di tutti i connettori.
  - `scraper/connectors/easyacademy.py` — API live `rooms_call.php` per tutte le **12 sedi MSA** (`5, 6, 7, 8, 9, 10, 11, 12, 13, 21, 22, 26`).
  - `scraper/connectors/demi_pdf.py` — Parser geometrico `(x, y)` per i PDF di occupazione aule di Economia (DEMI + DiSES).
  - `scraper/connectors/fisica_pdf.py` — Parser dedicato per i PDF ufficiali di Fisica (Triennale: `Lab. Didattici 1/2/3` su `FIS_MECC1–3`, `FIS_EMAG`, `FIS_ELET1`, `FIS_OTTICA`; Magistrale: `0M01–0M05`, `1N03`, `1N07`).
  - `scraper/connectors/dept_pdfs.py` — Scanner PDF remoti e locali (`scraper/local_pdfs/<dept>/*.pdf`) per i dipartimenti di Scienze + DiSES.
  - `scraper/normalizer.py` — Normalizza i nomi aula grezzi verso gli ID canonici in `data/room_aliases.json` (ignora automaticamente aule fuori MSA come Piazzale Tecchio `PT-*`, San Giovanni, Via Claudio, Mezzocannone).

## 2. Fonti ufficiali UNINA da controllare a Febbraio

Verifica che ogni fonte abbia pubblicato i file del **2° semestre** (spesso i link cambiano da `I-sem` / `primo-semestre` / `I_SEM` a `II-sem` / `secondo-semestre` / `II_SEM`):

| Dipartimento | URL ufficiale da controllare | Note |
|---|---|---|
| **EasyAcademy (Scienze)** | `https://easyacademy.unina.it/agendastudenti/rooms_call.php` | Automatico: scarica la settimana corrente per le 12 sedi MSA |
| **Economia (DEMI)** | `https://www.demi.unina.it/didattica/orario-delle-lezioni` | PDF `OCCUPAZIONE AULE` (contiene corsi DEMI e DiSES) |
| **Economia (DiSES)** | `https://www.dises.unina.it/didattica/orario-delle-lezioni` | Controllare eventuali PDF separati (LMEF, LMEC, ecc.) |
| **Fisica** | `https://www.fisica.unina.it/orario-delle-lezioni` | Aule `0M01–0M05`, `1N03–1N07`, `1G09`, `Aula Caianiello` |
| **Geologia (DiSTAR)** | `https://www.distar.unina.it/it/orario-dei-corsi` e `/it/bacheca-didattica` | Cercare `TABELLONE_ORARI_CORSI_II_SEM_*.pdf` (`GEO-1..11`) |
| **Biologia** | `https://www.dipartimentodibiologia.unina.it/corsi-di-laurea/laurea-triennale-in-biologia/calendario-lezioni/` | PDF `D50_*_II-sem_*.pdf` (alias `P0A1` → `BIO1`, `P2A2` → `BIO5`) |
| **Matematica (DMA)** | `https://www.dma.unina.it/` e `/aule/index.php` | Aule Ed. 5a (`A..G`, `InfMat`) |
| **Informatica (DIETI)** | `https://informatica.dieti.unina.it/index.php/it/servizi-per-gli-studenti/orario-delle-lezioni/` | Aggiornare `primo-semestre` → `secondo-semestre` in `dept_pdfs.py`. **Nota:** la Magistrale è a Piazzale Tecchio (ignorata) |
| **Scienze Chimiche** | `https://www.scienzechimiche.unina.it/` | Aule Ed. 5b (`CH1..CH5`, `Softlab`) |

## 3. Procedura Passo-Passo di Aggiornamento

### Step 1 — Aggiorna gli URL del 2° semestre in `dept_pdfs.py`
1. Apri `scraper/connectors/dept_pdfs.py` e controlla `DEPARTMENT_SOURCES`.
2. Sostituisci eventuali path del 1° semestre con quelli del 2° semestre (in particolare per **Informatica**: `orario-laurea-triennale-secondo-semestre`, e controlla i nuovi link PDF di **Biologia**, **DiSTAR** e **Fisica**).
3. Se un dipartimento pubblica un PDF dietro una pagina complessa o con link non standard, scaricalo manualmente e salvalo in `scraper/local_pdfs/<chiave_dipartimento>/` (es. `scraper/local_pdfs/geologia/`, `scraper/local_pdfs/fisica/`, `scraper/local_pdfs/biologia/`). Il connettore lo leggerà automaticamente.

### Step 2 — Verifica i PDF di Economia (`demi_pdf.py`)
1. Controlla che `https://www.demi.unina.it/didattica/orario-delle-lezioni` esponga il PDF `OCCUPAZIONE AULE` del **2° semestre** (e che i vecchi PDF del 1° semestre non restino mescolati: se sulla pagina convivono 1° e 2° semestre, filtra per il periodo corrente o verifica che `_extract_period_bounds` imposti correttamente `valid_from` e `valid_to`).
2. **Regola fissa di classificazione Economia** (non modificare senza richiesta):
   - **DEMI**: `LMEA`, `LM IIM` (`LM I&IM`), `CLEA`, `CLHM` → `Economia (DEMI)`
   - **DiSES**: `CLEC`, `CLEIF`, `STIM`, `LMFINANZA`, `LMEC`, `LMEF` → `Economia (DiSES)`
3. **Filtro anti-rumore**: verifica che `NON_LESSON_PATTERNS` in `demi_pdf.py` continui a scartare note di ubicazione (`MSA -`, `edificio 1/3`, `(centri comuni)`), anni accademici isolati (`2025/26`, `2026/27`), date isolate (`25-nov`) e dicitura `INAGIBILE`.

### Step 3 — Controlla stato aule (nuove aule / riaperture / inagibilità)
1. Controlla se nel nuovo semestre sono state **riaperte `T1` o `T2`** (attualmente marcate inagibili in Ed. 8A) o se compaiono nuovi nomi di aule nei PDF.
2. Per ogni nuova aula o alias:
   - Aggiungila in `data/room_aliases.json` (`canonicalRooms` + `aliases`).
   - Se è una nuova aula fisica, aggiungila alla relativa planimetria in `data/msa_buildings.json` usando lo stesso `roomId`.

### Step 4 — Pulisci le vecchie lezioni del 1° semestre ed esegui la sincronizzazione
Prima di sincronizzare il 2° semestre (se vuoi azzerare le lezioni ricorrenti del 1° semestre ormai scadute):

```powershell
# (Opzionale ma consigliato al cambio semestre) Svuota solo la tabella lessons mantenendo rooms
python -c "import sqlite3; c=sqlite3.connect('data/aulaseek.db'); c.execute('DELETE FROM lessons'); c.commit(); print('Cleared old lessons')"

# Esegui l'intera pipeline di sincronizzazione
python scraper/run_sync.py
```

### Step 5 — Controllo Qualità (QA) Obbligatorio
Esegui queste verifiche prima di considerare completato l'aggiornamento:

```powershell
# 1. Statistiche lezioni per sorgente, dipartimento e giorno della settimana (verifica Sabato = 0 o solo lezioni reali)
python -c "import sqlite3; c=sqlite3.connect('data/aulaseek.db'); print('By source:', c.execute('SELECT source, COUNT(*) FROM lessons GROUP BY source').fetchall()); print('By dept:', c.execute('SELECT department, COUNT(*) FROM lessons GROUP BY department').fetchall()); print('By dow (0=Lun..5=Sab):', c.execute('SELECT day_of_week, COUNT(*) FROM lessons GROUP BY day_of_week ORDER BY day_of_week').fetchall()); print('Saturday sample:', c.execute('SELECT room_id, start_time, course_name FROM lessons WHERE day_of_week=5 LIMIT 10').fetchall())"

# 2. Verifica che nessun roomId delle planimetrie manchi in SQLite
python -c "import json, sqlite3; b=json.load(open('data/msa_buildings.json', encoding='utf-8')); ids=set(r[0] for r in sqlite3.connect('data/aulaseek.db').execute('SELECT id FROM rooms').fetchall()); miss=[(x['id'], fl['id'], rm['roomId']) for x in b for fl in x['floors'] for rm in fl['rooms'] if rm['roomId'] not in ids]; print('Missing roomIds:', miss)"

# 3. Controllo TypeScript (su Windows usare npx.cmd / npm.cmd)
npx.cmd tsc --noEmit
```

### Step 6 — Pubblica l'aggiornamento su GitHub Pages
`scraper/run_sync.py` rigenera automaticamente anche `public/data/aulaseek_snapshot.json` (usato dal sito statico su GitHub Pages). Per aggiornare il sito online basta:

```powershell
git add data/ public/data/aulaseek_snapshot.json scraper/
git commit -m "Aggiornamento orari 2° semestre"
git push
```

GitHub Actions ricostruirà e pubblicherà automaticamente il sito su `https://riccardog07.github.io/AulaSeek/` in circa 1 minuto.

### Step 7 — Verifica live nell'app
Avvia il server locale (`npm.cmd run dev`) e controlla su `http://localhost:3000`:
1. **Mappa & Edifici**: scegli una data infrasettimanale del 2° semestre (es. un martedì alle `11:00`) e verifica che le aule di Economia (Ed. 1, 2, 8) e Scienze (Ed. 5a, 5b, 6, 7, 10) risultino correttamente occupate/libere.
2. **Dettaglio Aula → Selettore giorni**: clicca un'aula e scorri i giorni successivi, incluso il **Sabato** (nessuna riga spuria).
3. **Tab Occupazione**: verifica che il grafico dei **posti occupati** mostri curve realistiche tra `08:00` e `19:30` e picchi coerenti da Lunedì a Venerdì.

## Note Tecniche (Windows / PowerShell)
- Su Windows con ExecutionPolicy restrittiva usare sempre `npm.cmd` e `npx.cmd` invece di `npm` / `npx`.
- In PowerShell 5 usare `;` come separatore di comandi invece di `&&`.
- Non rimuovere mai la persistenza cache: se uno scraper fallisce per rete assente, `db_writer.py` deve preservare i dati già presenti in `data/aulaseek.db`.
