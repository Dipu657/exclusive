(async () => {
const $ = id => document.getElementById(id), picked = [];
let saved = [];
try { saved = JSON.parse(localStorage.getItem('compare_ids') || '[]'); } catch (e) { /* ignore */ }
const price = p => Math.round(p.price * (1 - p.discount / 100) * 100) / 100;
const ROWS = [['দাম (টাকা)', price], ['ছাড় (%)', p => p.discount], ['ক্যাটাগরি', p => p.category],
  ['স্টক', p => p.stock], ['বিবরণ', p => p.description]];
function cell(tag, text, scope) { const c = document.createElement(tag); c.textContent = text; if (scope) c.scope = scope; return c; }
function draw() {
  const table = $('table'); table.replaceChildren(); const caption = document.createElement('caption'); caption.textContent = 'নির্বাচিত পণ্যের তুলনা'; table.append(caption);
  if (picked.length < 2) { $('msg').textContent = 'তুলনা করতে অন্তত ২টি পণ্য বেছে নিন।'; return; }
  const head = table.insertRow(); const first = cell('th', 'বিষয়', 'col'); first.scope = 'col'; head.append(first, ...picked.map(p => cell('th', p.title, 'col')));
  for (const [name, get] of ROWS) table.insertRow().append(cell('th', name, 'row'), ...picked.map(p => cell('td', get(p))));
  const best = picked.reduce((a, b) => price(b) < price(a) ? b : a);
  $('msg').textContent = 'সবচেয়ে কম দাম: ' + best.title;
}
const { products } = await (await fetch('/api/products')).json();
for (const p of products) {
  const label = document.createElement('label'), box = document.createElement('input');
  box.type = 'checkbox'; label.style.display = 'block';
  box.onchange = () => {
    if (box.checked && picked.length === 4) { box.checked = false; $('msg').textContent = '৪টির বেশি নয়।'; return; }
    box.checked ? picked.push(p) : picked.splice(picked.indexOf(p), 1);
    try { localStorage.setItem('compare_ids', JSON.stringify(picked.map(x => x.id))); } catch (e) { /* ignore */ }
    draw();
  };
  if (saved.includes(p.id) && picked.length < 4) { box.checked = true; picked.push(p); }
  label.append(box, ' ' + p.title); $('list').append(label);
}
draw();
})();
