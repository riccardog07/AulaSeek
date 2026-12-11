import os
import sys
from datetime import date

# Ensure scraper/ is on sys.path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from normalizer import RoomNormalizer
from db_writer import init_db, replace_source_lessons
from connectors.easyacademy import EasyAcademyConnector
from connectors.dma_mrbs import DmaMrbsConnector
from connectors.demi_pdf import DemiPdfConnector
from connectors.fisica_pdf import FisicaPdfConnector
from connectors.distar_pdf import DistarPdfConnector
from connectors.dept_pdfs import DepartmentPdfsConnector


def main() -> None:
    print("AulaSeek Ingestion Pipeline — UNINA Monte Sant'Angelo")
    print("=" * 56)
    normalizer = RoomNormalizer()
    conn = init_db()

    connectors = [
        EasyAcademyConnector(normalizer, target_date=date.today()),
        DmaMrbsConnector(normalizer, target_date=date.today()),
        DemiPdfConnector(normalizer),
        FisicaPdfConnector(normalizer),
        DistarPdfConnector(normalizer),
        DepartmentPdfsConnector(normalizer),
    ]

    total = 0
    for c in connectors:
        print(f"-> Running connector: {c.name} ...", flush=True)
        try:
            records = c.fetch_lessons()
            saved = replace_source_lessons(conn, c.name, records)
            total += saved
            print(f"   [OK] {c.name}: {saved} lezioni salvate")
        except Exception as exc:
            print(f"   [WARN] {c.name} fallito ({exc}); cache precedente preservata")

    conn.close()
    from export_static_json import export_snapshot
    export_snapshot()
    print("=" * 56)
    print(f"Sync completato. Totale record aggiornati: {total}")


if __name__ == "__main__":
    main()
