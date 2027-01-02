import os, re, json, sqlite3, secrets
from urllib.parse import urlencode
from urllib.request import urlopen
from functools import wraps
from datetime import datetime
from flask import Flask, Response, render_template, request, jsonify, session, g, redirect
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import generate_password_hash, check_password_hash

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DATABASE = os.path.join(BASE_DIR, "ecommerce.db")
app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY") or secrets.token_hex(32)  # set SECRET_KEY on the server
app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1, x_host=1)  # correct https links behind Render
app.config.update(SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_HTTPONLY=True)

SSL_ID = os.environ.get("SSLC_STORE_ID", "")
SSL_PASS = os.environ.get("SSLC_STORE_PASSWORD", "")
SSL_HOST = "https://securepay.sslcommerz.com" if os.environ.get("SSLC_LIVE") == "1" else "https://sandbox.sslcommerz.com"
STATUSES = ["Pending", "Processing", "Shipped", "Delivered", "Cancelled"]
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
    user_cols = {r[1] for r in db.execute("PRAGMA table_info(users)")}
    if "special_id" not in user_cols:
        db.execute("ALTER TABLE users ADD COLUMN special_id TEXT")
    for row in db.execute("SELECT id,special_id FROM users").fetchall():
        if not row[1] or not re.fullmatch(r"BL-\d{8}", row[1]):
            candidate = "BL-" + str(secrets.randbelow(90000000) + 10000000)
            while db.execute("SELECT 1 FROM users WHERE special_id=?", (candidate,)).fetchone():
                candidate = "BL-" + str(secrets.randbelow(90000000) + 10000000)
            db.execute("UPDATE users SET special_id=? WHERE id=?", (candidate, row[0]))
    have = {r[1] for r in db.execute("PRAGMA table_info(orders)")}
    for col, ddl in (("payment_method", "TEXT DEFAULT 'cod'"), ("payment_status", "TEXT DEFAULT 'Unpaid'"), ("tran_id", "TEXT")):
        if col not in have:
            db.execute(f"ALTER TABLE orders ADD COLUMN {col} {ddl}")
    db.execute("CREATE TABLE IF NOT EXISTS voice_requests (token TEXT PRIMARY KEY, order_id INTEGER, total REAL)")
    email = os.environ.get("ADMIN_EMAIL", "").strip().lower()
    password = os.environ.get("ADMIN_PASSWORD", "")
    if email and len(password) >= 8:
        db.execute("""INSERT INTO users(name,email,password_hash,role,special_id) VALUES('Admin',?,?,'admin',?)
            ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash, role='admin'""",
            (email, generate_password_hash(password), "BL-" + str(secrets.randbelow(90000000) + 10000000)))
    db.commit()
    db.close()

def current_user():
    uid = session.get("user_id")
    if not uid: return None
    row = get_db().execute("SELECT id,name,email,role,special_id FROM users WHERE id=?", (uid,)).fetchone()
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


@app.get("/dashboard")
@login_required
def dashboard_page():
    """Customer profile dashboard: order history and browser-side cart."""
    return render_template("dashboard.html")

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
        cur = db.execute("INSERT INTO users(name,email,password_hash,special_id) VALUES(?,?,?,?)",
                         (name,email,generate_password_hash(password),"BL-" + str(secrets.randbelow(90000000) + 10000000)))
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

class OrderError(Exception):
    pass

def price_cart(db, items):
    """Server-side price and stock check. Repeated ids are merged first."""
    if not isinstance(items, list) or not items:
        raise OrderError("Your cart is empty.")
    wanted = {}
    for item in items:
        try:
            pid, qty = int(item["id"]), int(item.get("quantity", 1))
        except (KeyError, TypeError, ValueError, AttributeError):
            raise OrderError("Invalid cart item.")
        if qty < 1:
            raise OrderError("Invalid quantity.")
        wanted[pid] = wanted.get(pid, 0) + qty
    lines, total = [], 0
    for pid, qty in wanted.items():
        p = db.execute("SELECT * FROM products WHERE id=?", (pid,)).fetchone()
        if not p:
            raise OrderError("A product in your cart no longer exists.")
        if p["stock"] < qty:
            raise OrderError(f"Not enough stock for {p['title']}.")
        price = p["price"] * (1 - p["discount"] / 100)
        total += price * qty
        lines.append({"id": pid, "title": p["title"], "quantity": qty, "unit_price": price})
    return lines, round(total, 2)

def save_order(db, customer, lines, total, method):
    """Call inside a transaction."""
    tran_id = "EX" + secrets.token_hex(12)
    oid = db.execute("""INSERT INTO orders(user_id,customer_name,email,phone,address,total,payment_method,tran_id)
        VALUES(?,?,?,?,?,?,?,?)""", (session.get("user_id"), customer["name"], customer["email"], customer["phone"],
        customer["address"], total, method, tran_id)).lastrowid
    for x in lines:
        db.execute("INSERT INTO order_items(order_id,product_id,product_title,quantity,unit_price) VALUES(?,?,?,?,?)",
                   (oid, x["id"], x["title"], x["quantity"], x["unit_price"]))
        db.execute("UPDATE products SET stock=stock-? WHERE id=?", (x["quantity"], x["id"]))
    return oid, tran_id

def move_stock(db, oid, sign):
    for r in db.execute("SELECT product_id,quantity FROM order_items WHERE order_id=?", (oid,)).fetchall():
        db.execute("UPDATE products SET stock=stock+? WHERE id=?", (sign * r["quantity"], r["product_id"]))

def gateway_call(url, data=None):
    body = urlencode(data).encode() if data else None
    with urlopen(url, body, timeout=30) as res:
        return json.load(res)

def start_payment(oid, tran_id, total, customer, lines):
    back = request.url_root + "payment/"
    reply = gateway_call(SSL_HOST + "/gwprocess/v4/api.php", {
        "store_id": SSL_ID, "store_passwd": SSL_PASS, "total_amount": f"{total:.2f}", "currency": "BDT",
        "tran_id": tran_id, "success_url": back + "success", "fail_url": back + "fail",
        "cancel_url": back + "cancel", "ipn_url": back + "ipn",
        "cus_name": customer["name"], "cus_email": customer["email"], "cus_phone": customer["phone"],
        "cus_add1": customer["address"], "cus_city": "Dhaka", "cus_country": "Bangladesh",
        "shipping_method": "NO", "product_name": ", ".join(x["title"] for x in lines)[:250],
        "product_category": "General", "product_profile": "general", "value_a": str(oid)})
    if reply.get("status") != "SUCCESS" or not reply.get("GatewayPageURL"):
        raise ValueError(reply.get("failedreason") or "Gateway refused the request")
    return reply["GatewayPageURL"]

def cancel_unpaid(db, tran_id, label):
    db.execute("BEGIN IMMEDIATE")
    o = db.execute("SELECT * FROM orders WHERE tran_id=? AND payment_method='online'", (tran_id,)).fetchone()
    if o and o["payment_status"] != "Paid" and o["status"] != "Cancelled":
        db.execute("UPDATE orders SET status='Cancelled', payment_status=? WHERE id=?", (label, o["id"]))
        move_stock(db, o["id"], 1)
    db.commit()

@app.get("/api/payment-methods")
def payment_methods():
    return jsonify(cod=True, online=bool(SSL_ID and SSL_PASS))

@app.post("/api/orders")
def create_order():
    data = request.get_json(silent=True) or {}
    raw = data.get("customer") or {}
    customer = {k: str(raw.get(k) or "").strip() for k in ("name", "email", "phone", "address")}
    if not all(customer.values()):
        return jsonify(success=False, message="Please complete all checkout fields and add products."), 400
    method = data.get("payment_method") or "cod"
    if method not in ("cod", "online") or (method == "online" and not (SSL_ID and SSL_PASS)):
        return jsonify(success=False, message="This payment method is not available."), 400
    db = get_db()
    try:
        db.execute("BEGIN IMMEDIATE")
        lines, total = price_cart(db, data.get("items"))
        oid, tran_id = save_order(db, customer, lines, total, method)
        db.commit()
    except OrderError as e:
        db.rollback()
        return jsonify(success=False, message=str(e)), 400
    if method == "cod":
        return jsonify(success=True, order_id=oid, total=total, message="Order placed successfully.")
    try:
        url = start_payment(oid, tran_id, total, customer, lines)
    except (OSError, ValueError):
        app.logger.exception("Payment could not start")
        cancel_unpaid(db, tran_id, "Failed")
        return jsonify(success=False, message="Online payment could not start. Please try cash on delivery."), 502
    return jsonify(success=True, order_id=oid, total=total, payment_url=url, message="Redirecting to payment.")

def confirm_payment(val_id, tran_id):
    """Never trust the browser: ask SSLCommerz whether this payment is real."""
    if not (SSL_ID and val_id and tran_id):
        return False
    try:
        v = gateway_call(SSL_HOST + "/validator/api/validationserverAPI.php?" + urlencode(
            {"val_id": val_id, "store_id": SSL_ID, "store_passwd": SSL_PASS, "format": "json"}))
        amount = float(v.get("currency_amount") or v.get("amount") or 0)
    except (OSError, ValueError):
        app.logger.exception("Payment validation failed")
        return False
    db = get_db()
    db.execute("BEGIN IMMEDIATE")
    o = db.execute("SELECT * FROM orders WHERE tran_id=? AND payment_method='online'", (tran_id,)).fetchone()
    ok = bool(o and v.get("status") in ("VALID", "VALIDATED") and v.get("tran_id") == tran_id
              and (v.get("currency_type") or v.get("currency")) == "BDT" and amount >= o["total"] - 0.01)
    if ok and o["payment_status"] != "Paid":
        if o["status"] == "Cancelled":  # paid after a cancel: reserve the stock again
            move_stock(db, o["id"], -1)
        db.execute("UPDATE orders SET payment_status='Paid', status='Pending' WHERE id=?", (o["id"],))
    db.commit()
    return ok

@app.route("/payment/<result>", methods=["GET", "POST"])
def payment_result(result):
    if result not in ("success", "fail", "cancel", "ipn"):
        return not_found(None)
    tran_id, val_id = request.values.get("tran_id", ""), request.values.get("val_id", "")
    if result in ("success", "ipn"):
        ok = confirm_payment(val_id, tran_id)
        if result == "ipn":
            return jsonify(success=ok), (200 if ok else 400)
        return redirect("/payment-status?r=" + ("paid" if ok else "unverified"))
    cancel_unpaid(get_db(), tran_id, "Failed" if result == "fail" else "Cancelled")
    return redirect("/payment-status?r=" + result)

@app.get("/payment-status")
def payment_status():
    return render_template("payment.html", result=request.args.get("r"))

@app.get("/api/orders")
@login_required
def my_orders():
    user = current_user()
    db = get_db()
    rows = db.execute(
        "SELECT * FROM orders WHERE user_id=? ORDER BY id DESC",
        (user["id"],)
    ).fetchall()

    orders = []
    for row in rows:
        order = dict(row)
        order["items"] = [
            dict(item) for item in db.execute(
                """SELECT product_title, quantity, unit_price
                   FROM order_items WHERE order_id=? ORDER BY id""",
                (order["id"],)
            ).fetchall()
        ]
        orders.append(order)

    return jsonify(success=True, orders=orders)

@app.get("/api/admin/orders")
@admin_required
def admin_orders():
    db = get_db()
    orders = [dict(r) for r in db.execute("SELECT * FROM orders ORDER BY id DESC")]
    for o in orders:
        o["items"] = [dict(r) for r in db.execute("SELECT product_title,quantity,unit_price FROM order_items WHERE order_id=?", (o["id"],))]
    return jsonify(orders=orders)

@app.patch("/api/admin/products/<int:pid>")
@admin_required
def edit_product(pid):
    d = request.get_json(silent=True) or {}
    try:
        price, stock, discount = float(d["price"]), int(d["stock"]), float(d.get("discount", 0))
    except (KeyError, TypeError, ValueError):
        return jsonify(success=False, message="Price, stock and discount must be numbers."), 400
    if price < 0 or stock < 0 or not 0 <= discount <= 100:
        return jsonify(success=False, message="Invalid price, stock or discount."), 400
    db = get_db()
    cur = db.execute("UPDATE products SET price=?,stock=?,discount=? WHERE id=?", (price, stock, discount, pid))
    db.commit()
    if not cur.rowcount:
        return jsonify(success=False, message="Product not found."), 404
    return jsonify(success=True)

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
    status = (request.get_json(silent=True) or {}).get("status")
    if status not in STATUSES:
        return jsonify(success=False, message="Invalid order status."), 400
    db = get_db()
    db.execute("BEGIN IMMEDIATE")
    o = db.execute("SELECT status FROM orders WHERE id=?", (oid,)).fetchone()
    if not o:
        db.rollback()
        return jsonify(success=False, message="Order not found."), 404
    if (status == "Cancelled") != (o["status"] == "Cancelled"):
        move_stock(db, oid, 1 if status == "Cancelled" else -1)
    db.execute("UPDATE orders SET status=? WHERE id=?", (status, oid))
    db.commit()
    return jsonify(success=True)


@app.get("/api/voice/status")
def voice_status():
    """Small Python/Flask API capability check used by the voice interface."""
    try:
        import edge_tts  # noqa: F401
        enhanced_tts = True
    except ImportError:
        enhanced_tts = False
    return jsonify(success=True, speech_output="edge-tts" if enhanced_tts else "browser-fallback",
                   speech_input="browser-web-speech-api", languages=["bn-BD", "en-US"])

@app.post("/api/tts")
def text_to_speech():
    payload = request.get_json(silent=True) or {}
    text = str(payload.get("text") or "").strip()
    language = str(payload.get("language") or "bn").lower()
    if not text:
        return jsonify(success=False, message="Text is required."), 400
    if len(text) > 4000:
        return jsonify(success=False, message="Text is too long."), 413
    if language not in ("bn", "bn-bd", "en", "en-us"):
        return jsonify(success=False, message="Supported languages are Bangla and English."), 400
    try:
        import asyncio
        import edge_tts
        voice = "bn-BD-NabanitaNeural" if language.startswith("bn") else "en-US-AriaNeural"
        async def generate():
            communicate = edge_tts.Communicate(text, voice, rate="-5%")
            chunks = []
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio":
                    chunks.append(chunk["data"])
            return b"".join(chunks)
        audio = asyncio.run(generate())
        if not audio:
            raise RuntimeError("No speech audio returned")
        return Response(audio, mimetype="audio/mpeg", headers={"Cache-Control": "no-store"})
    except ImportError:
        return jsonify(success=False, message="Install edge-tts to enable enhanced voice."), 503
    except Exception:
        app.logger.exception("Text-to-speech generation failed")
        return jsonify(success=False, message="Enhanced speech is temporarily unavailable."), 503

# -- voice ordering --
@app.get("/voice-order")
def voice_page():
    return render_template("voice.html")

@app.post("/api/voice/quote")
def voice_quote():
    data = request.get_json(silent=True) or {}
    try:
        lines, total = price_cart(get_db(), data.get("items"))
    except OrderError as e:
        return jsonify(success=False, message=str(e)), 400
    return jsonify(success=True, lines=lines, total=total)

@app.post("/api/voice/order")
@login_required
def voice_order():
    data = request.get_json(silent=True) or {}
    raw = data.get("customer") or {}
    customer = {k: str(raw.get(k) or "").strip() for k in ("name", "email", "phone", "address")}
    token = str(data.get("token") or "")
    method = str(data.get("payment_method") or "cod")
    special_id = str(data.get("special_id") or "").strip().upper()
    user = current_user()
    if not user or not user.get("special_id") or special_id != user["special_id"].upper():
        return jsonify(success=False, message="Your accessibility Special ID does not match this account."), 403
    if not customer["name"] or not customer["address"] or not re.fullmatch(r"01[3-9]\d{8}", customer["phone"]) or len(token) < 16:
        return jsonify(success=False, message="Name, a valid phone number and address are required."), 400
    if method not in ("cod", "online") or (method == "online" and not (SSL_ID and SSL_PASS)):
        return jsonify(success=False, message="That payment method is not currently available."), 400
    customer["email"] = user["email"]
    db = get_db()
    try:
        db.execute("BEGIN IMMEDIATE")
        old = db.execute("SELECT vr.order_id,vr.total,o.user_id FROM voice_requests vr JOIN orders o ON o.id=vr.order_id WHERE vr.token=?", (token,)).fetchone()
        if old:
            db.rollback()
            if old["user_id"] != user["id"]:
                return jsonify(success=False, message="This order request token is not valid for this account."), 403
            return jsonify(success=True, order_id=old["order_id"], total=old["total"])
        lines, total = price_cart(db, data.get("items"))
        if total != data.get("expected_total"):
            db.rollback()
            return jsonify(success=False, message="The price changed. Please listen to the total again."), 409
        oid, tran_id = save_order(db, customer, lines, total, method)
        db.execute("INSERT INTO voice_requests VALUES(?,?,?)", (token, oid, total))
        db.commit()
    except OrderError as e:
        db.rollback()
        return jsonify(success=False, message=str(e)), 400
    if method == "online":
        try:
            url = start_payment(oid, tran_id, total, customer, lines)
            return jsonify(success=True, order_id=oid, total=total, payment_url=url)
        except (OSError, ValueError):
            app.logger.exception("Voice online payment could not start")
            cancel_unpaid(db, tran_id, "Failed")
            return jsonify(success=False, message="Online payment could not start. Please try cash on delivery."), 502
    return jsonify(success=True, order_id=oid, total=total)

# -- other pages --
@app.get("/compare")
def compare_page():
    return render_template("compare.html")

@app.get("/admin")
def admin_page():
    return render_template("admin.html")

@app.errorhandler(404)
def not_found(_error):
    if request.path.startswith("/api/"):
        return jsonify(success=False, message="Not found"), 404
    return "Page not found", 404

init_db()

if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG","0")=="1", host="0.0.0.0", port=int(os.environ.get("PORT",5000)))
