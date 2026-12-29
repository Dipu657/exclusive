if (document.querySelector('[data-result="paid"]')) {
  try { localStorage.removeItem("flask_shop_cart"); } catch (e) { /* storage may be blocked */ }
}
