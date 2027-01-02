const $ = s => document.querySelector(s);
const money = n => `৳${Number(n).toLocaleString("en-BD",{maximumFractionDigits:2})}`;
let compare=[], products=[], cart=[], user=null, category="All", returnFocus=null;
try { compare=JSON.parse(localStorage.getItem("compare_ids")||"[]"); } catch (_) {}
try { cart=JSON.parse(localStorage.getItem("flask_shop_cart")||"[]"); } catch (_) {}
const asset = path => path ? `/static/${String(path).replace(/^\/+/,"")}` : "";
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3500)}
async function api(url,opts={}){const res=await fetch(url,{headers:{"Content-Type":"application/json",...(opts.headers||{})},...opts});let data={};try{data=await res.json()}catch(_){}if(!res.ok)throw new Error(data.message||`Request failed (${res.status})`);return data}
function saveCart(){try{localStorage.setItem("flask_shop_cart",JSON.stringify(cart))}catch(_){toast("Cart could not be saved on this device.")}const count=cart.reduce((a,x)=>a+x.quantity,0);$("#cart-count").textContent=count;$("#cart-button").setAttribute("aria-label",`Open shopping cart, ${count} ${count===1?"item":"items"}`)}
function productCard(p){
 const price=p.price*(1-p.discount/100), unavailable=p.stock<1;
 return `<article class="product-card">
 <button class="product-image" type="button" data-detail="${p.id}" aria-label="View details for ${escapeHtml(p.title)}"><img src="${asset(p.image)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='https://placehold.co/400x300?text=Product'"></button>
 <div class="product-meta"><h3>${escapeHtml(p.title)}</h3><p class="price">${money(price)} ${p.discount?`<del>Was ${money(p.price)}</del>`:""}</p>
 <p><span>${escapeHtml(p.category)}</span>. <span>${p.stock} in stock</span></p>
 <button class="add-btn" type="button" data-add="${p.id}" ${unavailable?"disabled":""}>${unavailable?"Out of stock":"Add to cart"}: ${escapeHtml(p.title)}</button>
 <button class="compare-btn" type="button" data-compare="${p.id}" aria-pressed="${compare.includes(p.id)}"> ${compare.includes(p.id)?"Remove from compare":"Compare"}: ${escapeHtml(p.title)}</button></div></article>`;
}
function renderProducts(){
 const q=$("#search").value.toLowerCase().trim();
 const filtered=products.filter(p=>(category==="All"||p.category===category)&&(!q||`${p.title} ${p.category} ${p.description}`.toLowerCase().includes(q)));
 $("#products").innerHTML=filtered.length?filtered.map(productCard).join(""):`<p class="empty">No products found. Try another search.</p>`;
 $("#product-status").textContent=`Showing ${filtered.length} of ${products.length} products${q?` matching ${q}`:""}.`;
}
async function loadProducts(){
 const data=await api("/api/products");products=data.products||[];renderProducts();$("#featured-count").textContent=products.length;
 const cats=await api("/api/categories");$("#category-list").innerHTML=["All",...(cats.categories||[])].map(c=>`<button type="button" data-category="${escapeHtml(c)}" class="${c===category?"active":""}" aria-pressed="${c===category}">${escapeHtml(c)}</button>`).join("");
}
function renderCart(){
 const list=$("#cart-items");
 if(!cart.length)list.innerHTML='<p class="empty">Your cart is empty.</p>';
 else list.innerHTML=cart.map(i=>`<div class="cart-row"><img src="${asset(i.image)}" alt="" aria-hidden="true" onerror="this.onerror=null;this.src='https://placehold.co/80'">
 <div class="cart-info"><h3>${escapeHtml(i.title)}</h3><p><small>${money(i.price)} each</small></p>
 <div class="qty"><button type="button" data-qty="${i.id}" data-delta="-1" aria-label="Decrease ${escapeHtml(i.title)} quantity">−</button><span aria-label="Quantity">${i.quantity}</span>
 <button type="button" data-qty="${i.id}" data-delta="1" aria-label="Increase ${escapeHtml(i.title)} quantity">+</button>
 <button class="remove" type="button" data-remove="${i.id}" aria-label="Remove ${escapeHtml(i.title)} from cart">Remove</button></div></div>
 <strong aria-label="Line total">${money(i.price*i.quantity)}</strong></div>`).join("");
 $("#cart-total").textContent=money(cart.reduce((a,i)=>a+i.price*i.quantity,0));saveCart();
}
function activePanel(){return document.querySelector(".drawer.open, .modal.open")}
function focusPanel(el){el.setAttribute("aria-hidden","false");const target=el.querySelector("button:not([disabled]),input:not([type=hidden]),textarea,select,a[href]");(target||el).focus()}
function openPanel(id){returnFocus=document.activeElement;const el=$("#"+id);$("#shade").hidden=false;$("#shade").classList.add("visible");el.classList.add("open");focusPanel(el)}
function closePanels(){
 document.querySelectorAll(".drawer.open, .modal.open").forEach(panel=>{panel.classList.remove("open");panel.setAttribute("aria-hidden","true")});
 $("#shade").classList.remove("visible");$("#shade").hidden=true;
 if(returnFocus?.isConnected)returnFocus.focus();returnFocus=null;
}
function toggleCompare(id){if(compare.includes(id))compare=compare.filter(x=>x!==id);else if(compare.length>=4){toast("You can compare up to 4 products.");return}else compare.push(id);try{localStorage.setItem("compare_ids",JSON.stringify(compare))}catch(_){}$("#compare-count").textContent=compare.length;renderProducts();$(`[data-compare="${id}"]`)?.focus()}
async function refreshUser(){const d=await api("/api/me");user=d.user;$("#account-label").textContent=user?user.name.split(" ")[0]:"Sign in";$("#account-button").setAttribute("aria-label",user?`Account: signed in as ${user.name}`:"Account: sign in")}
async function authSubmit(e){e.preventDefault();const form=e.target;try{const d=await api(form.dataset.mode==="register"?"/api/register":"/api/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});user=d.user;$("#account-label").textContent=user.name.split(" ")[0];closePanels();toast(`Welcome${user.name?`, ${user.name}`:""}!`)}catch(err){toast(err.message)}}
async function showDetail(id){try{const d=await api(`/api/products/${id}`),p=d.product;$("#detail-content").innerHTML=`<img src="${asset(p.image)}" alt="${escapeHtml(p.title)}"><div><p class="eyebrow">${escapeHtml(p.category)}</p><h3>${escapeHtml(p.title)}</h3><p class="detail-price">${money(p.price*(1-p.discount/100))}</p><p>${escapeHtml(p.description)}</p><p>${p.stock} available</p><button class="primary" type="button" data-add="${p.id}" ${p.stock<1?"disabled":""}>Add to cart: ${escapeHtml(p.title)}</button></div>`;openPanel("detail-modal")}catch(e){toast(e.message)}}
document.addEventListener("click",async e=>{
 const add=e.target.closest("[data-add]");if(add){const p=products.find(x=>x.id===Number(add.dataset.add));if(!p||p.stock<1)return;const found=cart.find(x=>x.id===p.id);if(found){if(found.quantity>=p.stock){toast(`Only ${p.stock} available.`);return}found.quantity++}else cart.push({id:p.id,title:p.title,price:p.price*(1-p.discount/100),image:p.image,quantity:1});renderCart();toast(`${p.title} added to cart.`);return}
 const cmp=e.target.closest("[data-compare]");if(cmp){toggleCompare(Number(cmp.dataset.compare));return}
 const det=e.target.closest("[data-detail]");if(det){showDetail(Number(det.dataset.detail));return}
 const qty=e.target.closest("[data-qty]");if(qty){const item=cart.find(x=>x.id===Number(qty.dataset.qty));if(item){item.quantity+=Number(qty.dataset.delta);if(item.quantity<1)cart=cart.filter(x=>x.id!==item.id);const p=products.find(x=>x.id===item.id);if(p&&item.quantity>p.stock)item.quantity=p.stock;renderCart()}return}
 const rem=e.target.closest("[data-remove]");if(rem){cart=cart.filter(x=>x.id!==Number(rem.dataset.remove));renderCart();toast("Item removed from cart.");return}
 if(e.target.closest("#cart-button"))openPanel("cart-drawer");
 if(e.target.closest("[data-close]"))closePanels();
 if(e.target.closest("#account-button")){if(!user)openPanel("auth-modal");else if(user.role==="admin")location.href="/admin";else if(confirm(`Signed in as ${user.email}. Log out?`)){try{await api("/api/logout",{method:"POST"});user=null;$("#account-label").textContent="Sign in";$("#account-button").setAttribute("aria-label","Account: sign in");toast("Logged out.")}catch(err){toast(err.message)}}}
 if(e.target.closest("#checkout-button")){if(!cart.length){toast("Your cart is empty.");return}$("#cart-drawer").classList.remove("open");$("#cart-drawer").setAttribute("aria-hidden","true");openPanel("checkout-modal")}
 if(e.target.closest("#show-register")){$("#login-form").classList.add("hidden");$("#register-form").classList.remove("hidden");$("#register-name").focus()}
 if(e.target.closest("#show-login")){$("#register-form").classList.add("hidden");$("#login-form").classList.remove("hidden");$("#login-email").focus()}
});
$("#search").addEventListener("input",renderProducts);
$("#category-list").addEventListener("click",e=>{const b=e.target.closest("[data-category]");if(!b)return;category=b.dataset.category;document.querySelectorAll("[data-category]").forEach(x=>{const active=x===b;x.classList.toggle("active",active);x.setAttribute("aria-pressed",String(active))});renderProducts()});
$("#login-form").addEventListener("submit",authSubmit);$("#register-form").addEventListener("submit",authSubmit);
$("#checkout-form").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.target,button=form.querySelector("button.primary");const {payment_method,...customer}=Object.fromEntries(new FormData(form));button.disabled=true;button.textContent="Placing order…";
 try{const d=await api("/api/orders",{method:"POST",body:JSON.stringify({customer,payment_method,items:cart.map(i=>({id:i.id,quantity:i.quantity}))})});
 if(d.payment_url){location.href=d.payment_url;return}
 cart=[];renderCart();closePanels();form.reset();toast(`Order #${d.order_id} placed. Total ${money(d.total)}.`);await loadProducts();
 }catch(err){toast(err.message)}finally{button.disabled=false;button.textContent="Place order"}
});
document.addEventListener("keydown",e=>{
 if(e.key==="Escape"&&activePanel()){e.preventDefault();closePanels();return}
 if(e.key==="Tab"&&activePanel()){const panel=activePanel(),items=[...panel.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(x=>!x.closest(".hidden")&&x.offsetParent!==null);if(!items.length){e.preventDefault();panel.focus();return}const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}
});
async function loadPaymentMethods(){const m=await api("/api/payment-methods");$("#pay-online").classList.toggle("hidden",!m.online)}
$("#newsletter-form").addEventListener("submit",e=>{e.preventDefault();toast("Thanks for subscribing!");e.target.reset()});
$("#year").textContent=new Date().getFullYear();
(async()=>{try{$("#compare-count").textContent=compare.length;renderCart();await loadProducts();await refreshUser();await loadPaymentMethods()}catch(e){$("#product-status").textContent=`Unable to load the shop: ${e.message}`;toast(e.message)}})();
