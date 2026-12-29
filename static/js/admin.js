(() => {
const $ = id => document.getElementById(id);
const say = text => $('msg').textContent = text;
const STATUSES = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
async function api(url, method = 'GET', body) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message);
  return data;
}
const run = async fn => { try { await fn(); } catch (e) { say(e.message); } };
function el(tag, props = {}, ...children) { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; }
function table(id, heads, rows) {
  $(id).replaceChildren(el('tr', {}, ...heads.map(h => el('th', { textContent: h, scope: 'col' }))),
    ...rows.map(cells => el('tr', {}, ...cells.map(c => el('td', {}, c)))));
}
async function load() {
  const { orders } = await api('/api/admin/orders');
  const { products } = await api('/api/products');
  table('orders', ['ID', 'Customer', 'Items', 'Total', 'Payment', 'Status'], orders.map(o => {
    const select = el('select', { ariaLabel: 'Status of order ' + o.id }, ...STATUSES.map(s => el('option', { textContent: s })));
    select.value = o.status;
    select.onchange = () => run(async () => { await api('/api/admin/orders/' + o.id, 'PATCH', { status: select.value }); await load(); say('Order updated'); });
    return [String(o.id), `${o.customer_name}, ${o.phone}, ${o.email}, ${o.address}`,
      o.items.map(i => `${i.product_title} x ${i.quantity}`).join(', '), String(o.total),
      `${o.payment_method} / ${o.payment_status}`, select];
  }));
  table('products', ['Title', 'Price', 'Stock', 'Discount %', ''], products.map(p => {
    const inputs = ['price', 'stock', 'discount'].map(k => el('input', { type: 'number', value: p[k], min: 0, ariaLabel: `${k} of ${p.title}` }));
    const save = el('button', { textContent: 'Save', onclick: () => run(async () => {
      const [price, stock, discount] = inputs.map(i => i.value);
      await api('/api/admin/products/' + p.id, 'PATCH', { price, stock, discount }); say('Saved ' + p.title); }) });
    const remove = el('button', { textContent: 'Delete', onclick: () => confirm('Delete ' + p.title + '?') &&
      run(async () => { await api('/api/admin/products/' + p.id, 'DELETE'); await load(); }) });
    return [p.title, ...inputs, el('span', {}, save, remove)];
  }));
}
async function init() {
  const { user } = await api('/api/me');
  const admin = user?.role === 'admin';
  $('login').hidden = admin; $('panel').hidden = !admin;
  if (admin) await load(); else if (user) say('This account is not an admin.');
}
$('login').onsubmit = e => { e.preventDefault(); run(async () => {
  say(''); await api('/api/login', 'POST', Object.fromEntries(new FormData(e.target))); await init(); }); };
$('logout').onclick = () => run(async () => { await api('/api/logout', 'POST'); location.reload(); });
$('add').onsubmit = e => { e.preventDefault(); run(async () => {
  await api('/api/admin/products', 'POST', Object.fromEntries(new FormData(e.target)));
  e.target.reset(); await load(); say('Product added'); }); };
run(init);
})();
