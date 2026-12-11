# PDF Locali per Dipartimento

Se un dipartimento pubblica un PDF su una pagina protetta o con link temporaneo, puoi salvarlo qui dentro in una sottocartella con il nome del dipartimento:

- `scraper/local_pdfs/dises/`
- `scraper/local_pdfs/fisica/`
- `scraper/local_pdfs/matematica/`
- `scraper/local_pdfs/informatica/`
- `scraper/local_pdfs/biologia/`
- `scraper/local_pdfs/chimica/`
- `scraper/local_pdfs/geologia/`

Al prossimo `python scraper/run_sync.py` tutti i PDF presenti verranno parsati automaticamente e normalizzati con `data/room_aliases.json`.
