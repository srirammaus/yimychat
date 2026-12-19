import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import URL

load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)

database_url = os.environ.get("DATABASE_URL") or URL.create(
    "postgresql+psycopg", username="yimy_owner", password=os.getenv("DB_PASSWORD"),
    host="postgres", database="yimychat",
)
