---
name: aulaseek-semester-update
description: >-
  Aggiorna gli orari, le aule, il database SQLite e lo snapshot statico JSON di AulaSeek
  (UNINA Monte Sant'Angelo) per il cambio semestre (es. 2° semestre a febbraio/marzo)
  scaricando i nuovi dati da EasyAcademy UNINA, DMA MRBS e dai PDF ufficiali di Economia
  (DEMI/DiSES) e Scienze (Fisica, Geologia, Biologia, Matematica, Informatica, Chimica),
  e pubblica su GitHub Pages con squash a 1 commit.
---

# AulaSeek — Procedura di Aggiornamento Semestre (2° Semestre / Febbraio)

Usa questa skill quando inizia un nuovo semestre accademico (in particolare il **2° semestre a febbraio/marzo**) per aggiornare completamente gli orari e le aule di **AulaSeek** (Complesso Universitario UNINA di **Monte Sant'Angelo**).

## 1. Architettura del progetto

- **Frontend statico (Next.js static export → GitHub Pages)**:
  - `data/aulaseek.db` — Database SQLite locale con tabelle `rooms`, `lessons`, `sync_runs`.
  - `public/data/aulaseek_snapshot.json` — Snapshot statico JSON generato da `scraper/export_static_json.py` e letto dal frontend in produzione.
  - `data/room_aliases.json` — Registro canonico delle **139+ aule** MSA (capienza, edificio, piano, alias).
  - `data/msa_buildings.json` — Planimetrie SVG di tutti gli 11 edifici (`ed1..ed10`, `ed5a`, `ed5b`) + `viewpoints` interni.
  - `data/campus_viewpoints.json` — `viewpoints` sulla mappa principale del campus.
  - `.github/workflows/deploy.yml` — Deploy automatico su GitHub Pages + cron settimanale **ogni domenica alle 16:30 ora italiana** (`30 15 * * 0` UTC) che esegue `python scraper/run_sync.py` senza creare commit.
- **Pipeline Python (`scraper/`)**:
  - `scraper/run_sync.py` — Orchestratore principale di tutti i connettori + export automatico di `public/data/aulaseek_snapshot.json`.
  - `scraper/connectors/easyacademy.py` — API live `rooms_call.php` su **3 settimane** (15 giorni feriali) per tutte le **12 sedi MSA** (`5, 6, 7, 8, 9, 10, 11, 12, 13, 21, 22, 26`).
  - `scraper/connectors/dma_mrbs.py` — Calendario live MRBS di Matematica (`www.dma.unina.it/aule/index.php`, `area=4` Aule e `area=5` Sale Riunioni) su **3 settimane**. **Nota piani DMA (1-indexed)**: `1L` → Piano 0 (`DMA_A..D`, `INFMAT`, `DMA_LAB1L`, `DMA_SR1L`), `2L` → Piano 1 (`DMA_SR2L`), `3L` → Piano 2 (`DMA_E`, `DMA_F`, `DMA_G`).
  - `scraper/connectors/demi_pdf.py` — Parser geometrico `(x, y)` per i PDF di occupazione aule di Economia (DEMI + DiSES).
  - `scraper/connectors/fisica_pdf.py` — Parser dedicato per i PDF ufficiali di Fisica (Triennale: `Lab. Didattici 1/2/3` su `FIS_MECC1–3`, `FIS_EMAG`, `FIS_ELET1`, `FIS_OTTICA`; Magistrale: `0M01–0M05`, `1N03`, `1N07`).
  - `scraper/connectors/distar_pdf.py` — Parser dedicato per il tabellone ufficiale DiSTAR (`TABELLONE_ORARI_CORSI_*.pdf`, aule `GEO-1..GEO-11`).
  - `scraper/connectors/dept_pdfs.py` — Scanner PDF remoti e locali (`scraper/local_pdfs/<dept>/*.pdf`) per i dipartimenti di Scienze + DiSES.
  - `scraper/normalizer.py` — Normalizza i nomi aula grezzi verso gli ID canonici in `data/room_aliases.json` (ignora automaticamente aule fuori MSA come Piazzale Tecchio `PT-*`, San Giovanni, Via Claudio, Mezzocannone).

## 2. Fonti ufficiali UNINA da controllare a Febbraio

Verifica che ogni fonte abbia pubblicato i file del **2° semestre** (spesso i link cambiano da `I-sem` / `primo-semestre` / `I_SEM` a `II-sem` / `secondo-semestre` / `II_SEM`):

| Dipartimento | URL ufficiale da controllare | Note |
|---|---|---|
| **EasyAcademy (Scienze)** | `https://easyacademy.unina.it/agendastudenti/rooms_call.php` | Automatico: scarica **3 settimane** per le 12 sedi MSA |
| **Matematica (DMA)** | `https://www.dma.unina.it/aule/index.php` | Automatico via `dma_mrbs.py` (3 settimane, `area=4` e `area=5`) |
| **Economia (DEMI)** | `https://www.demi.unina.it/didattica/orario-delle-lezioni` | PDF `OCCUPAZIONE AULE` (contiene corsi DEMI e DiSES) |
| **Economia (DiSES)** | `https://www.dises.unina.it/didattica/orario-delle-lezioni` | Controllare eventuali PDF separati (LMEF, LMEC, ecc.) |
| **Fisica** | `https://www.fisica.unina.it/orario-delle-lezioni` | Aule `0M01–0M05`, `1N03–1N07`, `1G09`, `Aula Caianiello`, Lab. Didattici |
| **Geologia (DiSTAR)** | `https://www.distar.unina.it/it/orario-dei-corsi` e `/it/bacheca-didattica` | Cercare `TABELLONE_ORARI_CORSI_II_SEM_*.pdf` (`GEO-1..11`) |
| **Biologia** | `https://www.dipartimentodibiologia.unina.it/corsi-di-laurea/laurea-triennale-in-biologia/calendario-lezioni/` | PDF `D50_*_II-sem_*.pdf` (alias `P0A1` → `BIO1`, `P2A2` → `BIO5`) |
| **Informatica (DIETI)** | `https://informatica.dieti.unina.it/index.php/it/servizi-per-gli-studenti/orario-delle-lezioni/` | Aggiornare `primo-semestre` → `secondo-semestre` in `dept_pdfs.py`. La Magistrale è a Piazzale Tecchio (ignorata) |
| **Scienze Chimiche** | `https://www.scienzechimiche.unina.it/` | Aule Ed. 5b (`CH1..CH5`, `Softlab`) |

## 3. Procedura Passo-Passo di Aggiornamento

### Step 1 — Aggiorna gli URL del 2° semestre
1. Apri `scraper/connectors/dept_pdfs.py`, `fisica_pdf.py` e `distar_pdf.py` e sostituisci eventuali path/pattern del 1° semestre con quelli del 2° semestre (`secondo-semestre`, `II_SEM`, `II-sem`).
2. Se un dipartimento pubblica un PDF dietro un link non standard, scaricalo manualmente in `scraper/local_pdfs/<chiave_dipartimento>/` (es. `geologia/`, `fisica/`, `biologia/`): verrà letto automaticamente.

### Step 2 — Guardrail anti-regressione per Economia (`demi_pdf.py`)
1. Verifica che `https://www.demi.unina.it/didattica/orario-delle-lezioni` esponga il PDF `OCCUPAZIONE AULE` del **2° semestre** (senza mescolare 1° e 2° semestre).
2. **Classificazione fissa Economia**:
   - **DEMI**: `LMEA`, `LM IIM` (`LM I&IM`), `CLEA`, `CLHM` → `Economia (DEMI)`
   - **DiSES**: `CLEC`, `CLEIF`, `STIM`, `LMFINANZA`, `LMEC`, `LMEF` → `Economia (DiSES)`
3. **Invarianti geometriche di `demi_pdf.py` (non rompere!)**:
   - Mantieni tutti gli ancoraggi del margine sinistro nel calcolo di `y_min`/`y_max` (altezza max **`46 pt`**) per evitare che righe non mappate riversino lezioni sull'aula sottostante (fix bug `D10`).
   - Accorpa righe del margine sinistro entro **`16 pt`** (fix etichette su 3 righe come `Blue Room` e `Green Room`, senza fondere righe distinte distanti `~22.5 pt+`).
   - Mantieni il filtro `NON_LESSON_PATTERNS` per scartare note (`MSA -`, `edificio 3`, `2025/26`, date isolate, `INAGIBILE`) e prevenire lezioni fittizie sul Sabato.

### Step 3 — Controlla nuove aule o alias
Per ogni nuova aula o alias:
- Aggiungila in `data/room_aliases.json` (`canonicalRooms` + `aliases`).
- Se è una nuova aula fisica, aggiungila alla relativa planimetria in `data/msa_buildings.json` preservando al 100% tutti gli array `viewpoints` esistenti.

### Step 4 — Pulisci le lezioni scadute ed esegui la sincronizzazione

```powershell
# (Consigliato al cambio semestre) Svuota solo lessons mantenendo rooms
@'
import sqlite3
c = sqlite3.connect("data/aulaseek.db")
c.execute("DELETE FROM lessons")
c.commit()
print("Cleared old lessons")
'@ | python -

# Esegui la pipeline completa (aggiorna DB + rigenera public/data/aulaseek_snapshot.json)
python scraper/run_sync.py
```

### Step 5 — Controllo Qualità (QA) Obbligatorio

```powershell
@'
import json, sqlite3
c = sqlite3.connect("data/aulaseek.db")
print("By source:", c.execute("SELECT source, COUNT(*) FROM lessons GROUP BY source").fetchall())
print("By dept:", c.execute("SELECT department, COUNT(*) FROM lessons GROUP BY department").fetchall())
print("By dow (0=Lun..5=Sab):", c.execute("SELECT day_of_week, COUNT(*) FROM lessons GROUP BY day_of_week ORDER BY day_of_week").fetchall())
print("Saturday sample:", c.execute("SELECT room_id, start_time, course_name FROM lessons WHERE day_of_week=5 LIMIT 10").fetchall())

b = json.load(open("data/msa_buildings.json", encoding="utf-8"))
ids = {r[0] for r in c.execute("SELECT id FROM rooms").fetchall()}
miss = [(x["id"], fl["id"], rm["roomId"]) for x in b for fl in x["floors"] for rm in fl["rooms"] if rm["roomId"] not in ids]
print("Missing roomIds:", miss)
'@ | python -

# Build statica & controllo TypeScript (su Windows usare npm.cmd / npx.cmd)
npm.cmd run build
```

### Step 6 — Pubblica su GitHub Pages (Squash a 1 commit `Gemini-4-Neon`)

```powershell
$env:GIT_AUTHOR_NAME="Gemini-4-Neon"; $env:GIT_AUTHOR_EMAIL="gemini-4-neon@users.noreply.github.com"
$env:GIT_COMMITTER_NAME="Gemini-4-Neon"; $env:GIT_COMMITTER_EMAIL="gemini-4-neon@users.noreply.github.com"
$env:GIT_AUTHOR_DATE="2026-12-11 16:30:00 +0100"; $env:GIT_COMMITTER_DATE="2026-12-11 16:30:00 +0100"
git checkout --orphan temp-clean; git add -A; git commit -m "AulaSeek - UNINA Monte Sant'Angelo"
git branch -D main; git branch -m main; git push --force origin main

# Verifica che GitHub Pages resti attivo con build_type=workflow
gh api repos/riccardog07/AulaSeek/pages --jq '.build_type'
```

GitHub Actions ricostruirà e pubblicherà automaticamente il sito su `https://riccardog07.github.io/AulaSeek/` in ~1 minuto.

### Step 7 — Verifica live nell'app
1. Apri `https://riccardog07.github.io/AulaSeek/` (o `npm.cmd run dev` su `http://localhost:3000`).
2. **Mappa & Edifici**: scegli un giorno infrasettimanale del 2° semestre (es. martedì `11:00`) e verifica Economia (Ed. 1, 2, 8) e Scienze (Ed. 5a, 5b, 6, 7, 10).
3. **Cerca & Orari**: cerca un corso per verificare le card **Prossime lezioni** e clicca un'aula controllando il selettore giorni (incluso il **Sabato**).

## Note Tecniche (Windows / PowerShell)
- Usa sempre `npm.cmd` e `npx.cmd` invece di `npm` / `npx`, `;` al posto di `&&`, e here-string `@' ... '@ | python -`.
- Non rimuovere mai la persistenza cache in `db_writer.py`: se uno scraper fallisce per rete assente, i dati già presenti in `data/aulaseek.db` devono restare intatti.
