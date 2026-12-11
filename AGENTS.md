# Regole del Progetto AulaSeek (UNINA Monte Sant'Angelo)

## Stile UI (Zero "AI Slop" & Layout Pulito)
- Evita testi accessori, sottotitoli esplicativi, istruzioni ovvie ("Clicca per...", "Passa il cursore..."), icone decorative `<Sparkles>` e badge di fonte dati o timestamp di aggiornamento.
- Mantieni solo 2 tab principali (`Mappa & Edifici`, `Cerca & Orari`); non reintrodurre tab `Aule Libere`/`Occupazione` o filtri WC/Scale.
- Switch vista planimetria: usa esclusivamente `Mappa` e `Planimetria`.
- Testi dei pulsanti e controlli: usa almeno `md:text-sm` su desktop mantenendo `text-xs` compatto su mobile.
- Cliccare su un corso in `Prossime lezioni` deve aprire il modale dell'aula **senza** spostare la data selezionata.
- Nei riquadri delle aule SVG mostra **solo il nome dell'aula**.
- Etichette piani: usa solo `Piano -1`, `Piano 0`, `Piano 1`, `Piano 2`, ... senza sottotitoli.
- Etichette stanze/corridoi: brevi e uniformi (niente conteggi tra parentesi come `(24)` o suffissi lunghi).
- WC: scrivi solo `WC` (senza `Nord`/`Sud`/`Est`/`Ovest`). Scale: mostra solo l'emoji/icona senza la scritta "Scale".
- Fisica (Ed. 6): sui riquadri settore scrivi solo `SETTORE M`, `SETTORE N`, `SETTORE G`, `SETTORE H` (senza quote né legende sopra la mappa).
- **Viewpoint (Foto)**: nascosti di default e visibili solo attivando il pulsante `👁 Foto (N)`; usa solo il pin occhio (niente coni di sguardo/angoli); mostra data e ora dello scatto (`17 dic 2026, 15:55`); raggruppa automaticamente le foto vicine in un unico pallino con badge numerico.

## Verità di Dominio MSA
- **Economia (DEMI vs DiSES)**:
  - `LMEA`, `LM IIM`, `CLEA`, `CLHM` → `Economia (DEMI)`
  - `CLEC`, `CLEIF`, `STIM`, `LMFINANZA`, `LMEC`, `LMEF` → `Economia (DiSES)`
- **Matematica DMA (Ed. 5A)**: l'API MRBS (`www.dma.unina.it/aule/`) numera i piani da 1 (`1L` → Piano 0, `2L` → Piano 1, `3L` → Piano 2; Piano 3 senza aule).
- **Edificio 8**: `8A` e `8B` insieme; `8A` in alto a sinistra perpendicolare a `8B` sopra il Bar.
  - Piano -1: solo `8B` ruotato di 180° con `Lab 1`, `Lab 2`, `Lab 3` semicircolari sotto `G3–G5`.
  - Piano 0: `T3 | T1` sopra e `T4 | T2` sotto; corridoio ovest (con WC) + corridoio est, **nessun** corridoio centrale o sud; niente `(Inag.)` su `T1`/`T2`.
  - Piano 1: `G3–G5` (242 posti, semicircolari), `LG3–LG5` rimandano a `G3–G5`, `H1–H4` prima di `LG3`, `H5–H6` a destra di `G5`.
  - Piano 2: `T5–T10` **orizzontali** impilate lungo la galleria verticale.
- **Edificio 10 (DiSTAR)**: non usare "Edificio L" (solo settori `L1`, `L2`, `L3`); nessuna scala interna (solo scale di emergenza esterne); nessuna planimetria pubblica per il Piano -1.
- **Edificio 1**: `ALE1/2/3` = `Aula Lauree` (Piano 2); `Biblioteca Economia` (Piano 1), `Biblioteca Scienze` (Piano 2); `QIRG` al Piano 2 a destra del primo WC.

## Map Editor, Git & Ambiente Windows
- **Modifica concorrente con `editor_mappe.bat`**: quando modifichi `data/msa_buildings.json` o `data/campus_viewpoints.json`, preserva sempre al 100% tutti i `viewpoints` esistenti e ricorda all'utente di premere **F5** nell'editor prima di salvare di nuovo.
- **Deploy GitHub Pages (`riccardog07/AulaSeek`)**:
  - Esegui sempre `npm.cmd run build` prima del push.
  - Fai sempre **squash a 1 singolo commit** con autore/committer `Gemini-4-Neon <gemini-4-neon@users.noreply.github.com>` e data `2026-12-11 16:30:00 +0100`.
  - Dopo ogni force-push su branch orphan, verifica che GitHub Pages resti attivo con `build_type=workflow` (`gh api repos/riccardog07/AulaSeek/pages --jq '.build_type'`).
- **Windows PowerShell**: usa `npm.cmd`/`npx.cmd`, `;` al posto di `&&`, here-string `@' ... '@ | python -` invece di `python -c` con virgolette escapate, ed evita `edit_file` paralleli sullo stesso file.
