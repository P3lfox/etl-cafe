"""Configuración de la conexión a MariaDB / MySQL, común a carga.py y api.py.

Los valores salen de las variables de entorno o del archivo .env en la raíz del
repositorio (compartido con las API de Node y Go): DB_HOST, DB_PORT, DB_USER,
DB_PASSWORD, DB_NAME.
"""

import os
from pathlib import Path

import pymysql
from dotenv import load_dotenv

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


def conectar(**options) -> pymysql.connections.Connection:
    load_dotenv(ENV_FILE)
    return pymysql.connect(
        host=os.getenv("DB_HOST", "127.0.0.1"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        database=os.environ["DB_NAME"],
        charset="utf8mb4",
        connect_timeout=5,
        **options,
    )
