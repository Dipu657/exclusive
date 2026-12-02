# Exclusive E-Commerce — Flask Edition

This version replaces the original Express/MongoDB backend with **Python Flask** and a local **SQLite** database. The original `frontend/index.html` document structure is retained as `templates/index.html` and now loads the Flask static CSS/JavaScript. Product images are copied from the original repository assets.

## Features
- Responsive product catalogue, category filters and product search
- Product details and browser-persisted shopping cart
- Customer registration, login and logout (passwords securely hashed)
- Checkout with server-side price/stock validation and order creation
- Customer order history API
- Admin product creation/deletion and order status management APIs
- Sample products are inserted automatically on first run

## Requirements
- Python 3.9+
- pip

## Run on Windows
```bat
cd FullStack-E-commerce-Flask
py -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
py app.py
```
Open http://127.0.0.1:5000

## Create an admin account
In a second terminal (with the virtual environment active):
```bat
py create_admin.py
```
Follow the prompts. Admin APIs require this admin login session.

## API endpoints
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/products` | List/search products (`?q=` and `?category=`) |
| GET | `/api/products/<id>` | Product detail |
| GET | `/api/categories` | Product categories |
| POST | `/api/register` | Register and sign in |
| POST | `/api/login` | Sign in |
| POST | `/api/logout` | Sign out |
| GET | `/api/me` | Current session user |
| POST | `/api/orders` | Place an order |
| GET | `/api/orders` | Signed-in customer's orders |
| GET | `/api/admin/orders` | Admin: list all orders |
| POST | `/api/admin/products` | Admin: add product |
| DELETE | `/api/admin/products/<id>` | Admin: delete product |
| PATCH | `/api/admin/orders/<id>` | Admin: update order status |

### Example product JSON
```json
{
  "title": "Wireless Headphones",
  "price": 2500,
  "category": "Electronics",
  "stock": 10,
  "description": "Wireless over-ear headphones",
  "image": "assets/jbl.png",
  "discount": 5,
  "featured": true
}
```

## Notes
- The cart is stored in the browser's local storage. Orders and inventory are stored in `ecommerce.db`, created automatically.
- Checkout currently uses Cash on Delivery; no payment gateway is connected.
- This is a learning/demo project. Before public deployment, set a strong `SECRET_KEY`, turn off debug mode, add CSRF protection/rate limiting, configure HTTPS, and review privacy/security requirements.
- The original React/Vite source and Express backend are preserved in the `original-source/` directory for reference. The Flask version runs independently.
