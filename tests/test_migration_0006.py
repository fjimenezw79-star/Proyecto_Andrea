import sqlite3


def test_0006_keeps_existing_rows(tmp_path):
    from alembic import command
    from alembic.config import Config

    db = tmp_path / "m6.db"
    cfg = Config()
    cfg.set_main_option("script_location", "server/migrations")
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db}")
    command.upgrade(cfg, "0005")
    c = sqlite3.connect(db)
    c.execute("INSERT INTO clients (id,name,phone,email,points,credit_cents,active,notes,created_at) "
              "VALUES ('c1','Ana','','',5,0,1,'','2026-01-01 00:00:00')")
    c.commit()
    c.close()
    command.upgrade(cfg, "head")
    c = sqlite3.connect(db)
    assert c.execute("SELECT marketing_ok, birth_day, points FROM clients").fetchone() == (1, None, 5)
    assert c.execute("SELECT count(*) FROM promotions").fetchone() == (0,)
    command.downgrade(cfg, "0005")
