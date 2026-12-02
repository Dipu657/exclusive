import os, sqlite3, secrets
from functools import wraps
from datetime import datetime
from flask import Flask, render_template, request, jsonify, session, g
from werkzeug.security import generate_password_hash, check_password_hash

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DATABASE = os.path.join(BASE_DIR, "ecommerce.db")
app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "change-this-secret-key-before-deployment")
app.config["JSON_SORT_KEYS"] = False

def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DATABASE)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db

@app.teardown_appcontext
def close_db(_error):
    db = g.pop("db", None)
    if db is not None:
        db.close()

def init_db():
    db = sqlite3.connect(DATABASE)
    db.executescript("""
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer', created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL,
      price REAL NOT NULL, category TEXT NOT NULL, stock INTEGER NOT NULL DEFAULT 0,
      description TEXT DEFAULT '', image TEXT DEFAULT '', discount REAL DEFAULT 0,
      featured INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER,
      customer_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL,
      address TEXT NOT NULL, total REAL NOT NULL, status TEXT DEFAULT 'Pending',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL,
      product_id INTEGER, product_title TEXT NOT NULL, quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE SET NULL
    );
    """)
    count = db.execute("SELECT COUNT(*) FROM products").fetchone()[0]
    if count == 0:
        samples = [
          ("HAVIT HV-G92 Gamepad", 1200, "Gaming", 18, "Ergonomic gaming controller with responsive buttons.", "assets/gamepad.png", 0, 1),
          ("AK-900 Wired Keyboard", 850, "Electronics", 25, "Comfortable wired keyboard for work and gaming.", "assets/keyboard.png", 0, 1),
          ("IPS LCD Gaming Monitor", 18500, "Electronics", 8, "Full HD monitor with vivid colours and sharp details.", "assets/monitor.png", 10, 1),
          ("S-Series Comfort Chair", 7200, "Home & Lifestyle", 12, "Modern comfortable chair for your home or office.", "assets/chair.png", 0, 1),
          ("JBL Portable Speaker", 3400, "Electronics", 14, "Portable speaker with rich, clear sound.", "assets/jbl.png", 5, 1),
          ("The North Coat", 2600, "Fashion", 10, "Classic everyday coat with a comfortable fit.", "assets/coat.png", 0, 0),
          ("DSLR Camera", 42500, "Electronics", 5, "Capture detailed photos with this DSLR camera.", "assets/Dslr.png", 0, 0),
          ("Perfume", 1500, "Beauty", 20, "Fresh everyday fragrance.", "assets/perfume.png", 0, 0),
          ("Laptop", 68000, "Electronics", 6, "Reliable laptop for productivity and study.", "assets/Laptop.png", 0, 0),
          ("Dog Food", 950, "Pet Supplies", 30, "Nutritious food for your beloved pet.", "assets/Dogfood.png", 0, 0),
          ("Face Wash", 480, "Beauty", 22, "Gentle daily face wash.", "assets/facewash.png", 0, 0),
          ("PlayStation Controller", 5200, "Gaming", 9, "Wireless controller for immersive gaming.", "assets/playstation.png", 0, 0)
        ]
        db.executemany("""INSERT INTO products
          (title,price,category,stock,description,image,discount,featured)
          VALUES (?,?,?,?,?,?,?,?)""", samples)
    db.commit()
    db.close()

def current_user():
    uid = session.get("user_id")
    if not uid: return None
    row = get_db().execute("SELECT id,name,email,role FROM users WHERE id=?", (uid,)).fetchone()
    return dict(row) if row else None

def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not current_user(): return jsonify(success=False, message="Please log in first."), 401
        return fn(*args, **kwargs)
    return wrapper

def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = current_user()
        if not user: return jsonify(success=False, message="Please log in first."), 401
        if user["role"] != "admin": return jsonify(success=False, message="Admin access required."), 403
        return fn(*args, **kwargs)
    return wrapper

@app.get("/")
def home():
    return render_template("index.html")

@app.get("/api/products")
def products():
    db = get_db()
    q = request.args.get("q", "").strip()
    category = request.args.get("category", "").strip()
    sql, params = "SELECT * FROM products WHERE 1=1", []
    if q:
        sql += " AND (title LIKE ? OR description LIKE ? OR category LIKE ?)"
        params += [f"%{q}%"] * 3
    if category and category.lower() != "all":
        sql += " AND category=?"; params.append(category)
    sql += " ORDER BY featured DESC, id DESC"
    rows = db.execute(sql, params).fetchall()
    return jsonify(success=True, products=[dict(r) for r in rows])

@app.get("/api/products/<int:pid>")
def product_detail(pid):
    row = get_db().execute("SELECT * FROM products WHERE id=?", (pid,)).fetchone()
    if not row: return jsonify(success=False, message="Product not found"), 404
    return jsonify(success=True, product=dict(row))

@app.get("/api/categories")
def categories():
    rows = get_db().execute("SELECT DISTINCT category FROM products ORDER BY category").fetchall()
    return jsonify(categories=[r["category"] for r in rows])

@app.post("/api/register")
def register():
    data = request.get_json(silent=True) or {}
    name, email, password = (data.get("name") or "").strip(), (data.get("email") or "").strip().lower(), data.get("password") or ""
    if not name or not email or len(password) < 6:
        return jsonify(success=False, message="Enter your name, a valid email and a password of at least 6 characters."), 400
    db = get_db()
    try:
        cur = db.execute("INSERT INTO users(name,email,password_hash) VALUES(?,?,?)",
                         (name,email,generate_password_hash(password)))
        db.commit()
        session["user_id"] = cur.lastrowid
        return jsonify(success=True, user=current_user())
    except sqlite3.IntegrityError:
        return jsonify(success=False, message="An account with this email already exists."), 409

@app.post("/api/login")
def login():
    data = request.get_json(silent=True) or {}
    email, password = (data.get("email") or "").strip().lower(), data.get("password") or ""
    user = get_db().execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify(success=False, message="Incorrect email or password."), 401
    session.clear(); session["user_id"] = user["id"]
    return jsonify(success=True, user=current_user())

@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(success=True)

@app.get("/api/me")
def me():
    return jsonify(user=current_user())

@app.post("/api/orders")
def create_order():
    data = request.get_json(silent=True) or {}
    customer = data.get("customer") or {}
    items = data.get("items") or []
    required = ["name","email","phone","address"]
    if any(not str(customer.get(k,"")).strip() for k in required) or not items:
        return jsonify(success=False, message="Please complete all checkout fields and add products."), 400
    db = get_db(); clean_items=[]; total=0
    for item in items:
        try: pid, qty = int(item.get("id")), int(item.get("quantity",1))
        except (TypeError, ValueError): return jsonify(success=False,message="Invalid cart item."),400
        if qty < 1: return jsonify(success=False,message="Invalid quantity."),400
        product = db.execute("SELECT * FROM products WHERE id=?", (pid,)).fetchone()
        if not product: return jsonify(success=False,message="A product in your cart no longer exists."),400
        if product["stock"] < qty: return jsonify(success=False,message=f"Not enough stock for {product['title']}."),400
        price = product["price"] * (1 - product["discount"]/100)
        total += price * qty; clean_items.append((product,qty,price))
    cur = db.execute("""INSERT INTO orders(user_id,customer_name,email,phone,address,total)
        VALUES(?,?,?,?,?,?)""", (session.get("user_id"),customer["name"],customer["email"],customer["phone"],customer["address"],round(total,2)))
    oid=cur.lastrowid
    for product,qty,price in clean_items:
        db.execute("INSERT INTO order_items(order_id,product_id,product_title,quantity,unit_price) VALUES(?,?,?,?,?)",
                   (oid,product["id"],product["title"],qty,price))
        db.execute("UPDATE products SET stock=stock-? WHERE id=?", (qty,product["id"]))
    db.commit()
    return jsonify(success=True, order_id=oid, total=round(total,2), message="Order placed successfully.")

@app.get("/api/orders")
@login_required
def my_orders():
    user=current_user()
    rows=get_db().execute("SELECT * FROM orders WHERE user_id=? ORDER BY id DESC",(user["id"],)).fetchall()
    return jsonify(orders=[dict(r) for r in rows])

@app.get("/api/admin/orders")
@admin_required
def admin_orders():
    rows=get_db().execute("SELECT * FROM orders ORDER BY id DESC").fetchall()
    return jsonify(orders=[dict(r) for r in rows])

@app.post("/api/admin/products")
@admin_required
def add_product():
    d=request.get_json(silent=True) or {}
    try:
        title=str(d["title"]).strip(); price=float(d["price"]); stock=int(d.get("stock",0))
        category=str(d["category"]).strip()
    except (KeyError,TypeError,ValueError):
        return jsonify(success=False,message="Title, price and category are required."),400
    if not title or price < 0 or stock < 0 or not category:
        return jsonify(success=False,message="Please enter valid product details."),400
    cur=get_db().execute("""INSERT INTO products(title,price,category,stock,description,image,discount,featured)
      VALUES(?,?,?,?,?,?,?,?)""",(title,price,category,stock,d.get("description",""),d.get("image",""),float(d.get("discount",0)),int(bool(d.get("featured")))))
    get_db().commit()
    return jsonify(success=True,id=cur.lastrowid),201

@app.delete("/api/admin/products/<int:pid>")
@admin_required
def delete_product(pid):
    db=get_db(); cur=db.execute("DELETE FROM products WHERE id=?",(pid,)); db.commit()
    if not cur.rowcount: return jsonify(success=False,message="Product not found."),404
    return jsonify(success=True)

@app.patch("/api/admin/orders/<int:oid>")
@admin_required
def update_order(oid):
    status=(request.get_json(silent=True) or {}).get("status")
    if status not in ["Pending","Processing","Shipped","Delivered","Cancelled"]:
        return jsonify(success=False,message="Invalid order status."),400
    cur=get_db().execute("UPDATE orders SET status=? WHERE id=?",(status,oid)); get_db().commit()
    if not cur.rowcount: return jsonify(success=False,message="Order not found."),404
    return jsonify(success=True)

@app.errorhandler(404)
def not_found(_): return jsonify(success=False,message="Not found"),404

init_db()

if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG","0")=="1", host="127.0.0.1", port=int(os.environ.get("PORT",5000)))
