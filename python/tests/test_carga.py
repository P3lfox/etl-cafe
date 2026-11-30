import pandas as pd

import carga
from carga import aplicar_esquema, armar_menu, armar_filas_ventas


class RecordingCursor:
    def __init__(self):
        self.statements = []

    def execute(self, sql):
        self.statements.append(sql)


def test_comentarios_del_esquema_con_punto_y_coma_no_se_ejecutan(tmp_path, monkeypatch):
    schema = tmp_path / "schema.sql"
    schema.write_text("-- one; two\nCREATE TABLE a (x INT);\n-- tail\nCREATE TABLE b (y INT);\n")
    monkeypatch.setattr(carga, "SCHEMA_FILE", schema)
    cursor = RecordingCursor()
    aplicar_esquema(cursor)
    assert cursor.statements == ["CREATE TABLE a (x INT)", "CREATE TABLE b (y INT)"]

CLEAN = pd.DataFrame({
    "transaction_id": ["TXN_1", "TXN_2", "TXN_3"],
    "item": ["Coffee", "Coffee", "Tea"],
    "quantity": [2, 1, 3],
    "price_per_unit": [2.0, 2.0, 1.5],
    "total_spent": [4.0, 2.0, 4.5],
    "payment_method": ["Cash", "Unknown", "Cash"],
    "location": ["In-store", "Takeaway", "Unknown"],
    "transaction_date": ["2023-01-01", "2023-01-02", "2023-01-03"],
})


def test_el_menu_tiene_un_precio_por_producto():
    assert armar_menu(CLEAN) == {"Coffee": 2.0, "Tea": 1.5}


def test_las_filas_usan_claves_foraneas_en_orden():
    rows = armar_filas_ventas(
        CLEAN,
        item_ids={"Coffee": 1, "Tea": 2},
        payment_ids={"Cash": 10, "Unknown": 11},
        location_ids={"In-store": 20, "Takeaway": 21, "Unknown": 22},
    )
    assert rows[0] == ("TXN_1", "2023-01-01", 1, 2, 2.0, 4.0, 10, 20)
    assert rows[2] == ("TXN_3", "2023-01-03", 2, 3, 1.5, 4.5, 10, 22)
    assert len(rows) == 3
