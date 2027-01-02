"""Create or promote an administrator account: python create_admin.py"""
import sqlite3, getpass
from werkzeug.security import generate_password_hash
from app import DATABASE, init_db
init_db()
name=input("Admin name: ").strip()
email=input("Admin email: ").strip().lower()
password=getpass.getpass("Admin password (min 8 chars): ")
if not name or "@" not in email or len(password)<8:
    raise SystemExit("Please provide a name, valid email and password of at least 8 characters.")
db=sqlite3.connect(DATABASE)
db.execute("""INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'admin')
ON CONFLICT(email) DO UPDATE SET name=excluded.name,password_hash=excluded.password_hash,role='admin'""",
(name,email,generate_password_hash(password)))
db.commit(); db.close()
print("Admin account ready. Sign in from the website.")

