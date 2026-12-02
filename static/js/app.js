const $ = (s) => document.querySelector(s);
const money = n => `৳${Number(n).toLocaleString("en-BD",{maximumFractionDigits:2})}`;
let products=[], cart=JSON.parse(localStorage.getItem("flask_shop_cart")||"[]"), user=null, category="All";
const asset = path => path ? `/static/${path.replace(/^\/+/,"")}` : "";
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function saveCart(){localStorage.setItem("flask_shop_cart",JSON.stringify(cart));$("#cart-count").textContent=cart.reduce((a,x)=>a+x.quantity,0)}
async function api(url,opts={}){const res=await fetch(url,{headers:{"Content-Type":"application/json",...(opts.headers||{})},...opts});const data=await res.json();if(!res.ok)throw new Error(data.message||"Something went wrong");return data}
function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function productCard(p){const price=p.price*(1-p.discount/100);return `<article class="product-card"><button class="product-image" data-detail="${p.id}"><img src="${asset(p.image)}" alt="${escapeHtml(p.title)}" onerror="this.src='https://placehold.co/400x300?text=Product'"></button><div class="product-meta"><h3>${escapeHtml(p.title)}</h3><div class="price">${money(price)} ${p.discount?`<del>${money(p.price)}</del>`:""}</div><small>${escapeHtml(p.category)} · ${p.stock} in stock</small><button class="add-btn" data-add="${p.id}" ${p.stock<1?"disabled":""}>Add to cart</button></div></article>`}
function renderProducts(){const q=$("#search").value.toLowerCase();const filtered=products.filter(p=>(category==="All"||p.category===category)&&(!q||`${p.title} ${p.category} ${p.description}`.toLowerCase().includes(q)));$("#products").innerHTML=filtered.length?filtered.map(productCard).join(""):`<p class="empty">No products found. Try another search.</p>`}
async function loadProducts(){const data=await api("/api/products");products=data.products;renderProducts();$("#featured-count").textContent=products.length;const cats=await api("/api/categories");$("#category-list").innerHTML=['All',...cats.categories].map(c=>`<button data-category="${escapeHtml(c)}" class="${c==="All"?"active":""}">${escapeHtml(c)}</button>`).join("")}
function renderCart(){const list=$("#cart-items");if(!cart.length){list.innerHTML='<p class="empty">Your cart is empty.</p>'}else{list.innerHTML=cart.map(i=>`<div class="cart-row"><img src="${asset(i.image)}" onerror="this.src='https://placehold.co/80'"><div class="cart-info"><b>${escapeHtml(i.title)}</b><small>${money(i.price)} each</small><div class="qty"><button data-qty="${i.id}" data-delta="-1">−</button><span>${i.quantity}</span><button data-qty="${i.id}" data-delta="1">+</button><button class="remove" data-remove="${i.id}">Remove</button></div></div><strong>${money(i.price*i.quantity)}</strong></div>`).join("")}$("#cart-total").textContent=money(cart.reduce((a,i)=>a+i.price*i.quantity,0));saveCart()}
function openCart(){renderCart();$("#cart-drawer").classList.add("open");$("#shade").classList.add("visible")}
function closePanels(){$("#cart-drawer").classList.remove("open");$("#shade").classList.remove("visible");$("#auth-modal").classList.remove("open");$("#checkout-modal").classList.remove("open");$("#detail-modal").classList.remove("open")}
function modal(id){$("#"+id).classList.add("open");$("#shade").classList.add("visible")}
async function refreshUser(){const d=await api("/api/me");user=d.user;$("#account-label").textContent=user?user.name.split(" ")[0]:"Sign in"}
async function authSubmit(e){e.preventDefault();const form=e.target;const payload=Object.fromEntries(new FormData(form));try{const d=await api(form.dataset.mode==="register"?"/api/register":"/api/login",{method:"POST",body:JSON.stringify(payload)});user=d.user;$("#account-label").textContent=user.name.split(" ")[0];closePanels();toast(`Welcome${user.name?`, ${user.name}`:""}!`)}catch(err){toast(err.message)}}
async function showDetail(id){try{const d=await api(`/api/products/${id}`),p=d.product;$("#detail-content").innerHTML=`<img src="${asset(p.image)}" onerror="this.src='https://placehold.co/400x300'"><div><span class="eyebrow">${escapeHtml(p.category)}</span><h2>${escapeHtml(p.title)}</h2><div class="detail-price">${money(p.price*(1-p.discount/100))}</div><p>${escapeHtml(p.description)}</p><p>${p.stock} available</p><button class="primary" data-add="${p.id}">Add to cart</button></div>`;modal("detail-modal")}catch(e){toast(e.message)}}
document.addEventListener("click",async e=>{
 const add=e.target.closest("[data-add]");if(add){const p=products.find(x=>x.id===Number(add.dataset.add));if(!p)return;const found=cart.find(x=>x.id===p.id);if(found)found.quantity++;else cart.push({id:p.id,title:p.title,price:p.price*(1-p.discount/100),image:p.image,quantity:1});renderCart();toast("Added to cart");return}
 const det=e.target.closest("[data-detail]");if(det){showDetail(Number(det.dataset.detail));return}
 const qty=e.target.closest("[data-qty]");if(qty){const item=cart.find(x=>x.id===Number(qty.dataset.qty));if(item){item.quantity+=Number(qty.dataset.delta);if(item.quantity<1)cart=cart.filter(x=>x.id!==item.id);renderCart()}return}
 const rem=e.target.closest("[data-remove]");if(rem){cart=cart.filter(x=>x.id!==Number(rem.dataset.remove));renderCart();return}
 if(e.target.closest("#cart-button"))openCart();
 if(e.target.closest("[data-close]"))closePanels();
 if(e.target.closest("#account-button")){if(user){toast(`Signed in as ${user.email}`)}else{modal("auth-modal")}}
 if(e.target.closest("#checkout-button")){if(!cart.length){toast("Your cart is empty");return}$("#cart-drawer").classList.remove("open");modal("checkout-modal")}
 if(e.target.closest("#logout-button")){await api("/api/logout",{method:"POST"});user=null;$("#account-label").textContent="Sign in";toast("Logged out")}
 if(e.target.closest("#show-register")){$("#login-form").classList.add("hidden");$("#register-form").classList.remove("hidden")}
 if(e.target.closest("#show-login")){$("#register-form").classList.add("hidden");$("#login-form").classList.remove("hidden")}
});
$("#search").addEventListener("input",renderProducts);
$("#category-list").addEventListener("click",e=>{const b=e.target.closest("[data-category]");if(!b)return;category=b.dataset.category;document.querySelectorAll("[data-category]").forEach(x=>x.classList.toggle("active",x===b));renderProducts()});
$("#login-form").addEventListener("submit",authSubmit);$("#register-form").addEventListener("submit",authSubmit);
$("#checkout-form").addEventListener("submit",async e=>{e.preventDefault();const customer=Object.fromEntries(new FormData(e.target));try{const d=await api("/api/orders",{method:"POST",body:JSON.stringify({customer,items:cart.map(i=>({id:i.id,quantity:i.quantity}))})});cart=[];renderCart();closePanels();e.target.reset();toast(`Order #${d.order_id} placed. Total ${money(d.total)}`);await loadProducts()}catch(err){toast(err.message)}});
$("#newsletter-form").addEventListener("submit",e=>{e.preventDefault();toast("Thanks for subscribing!");e.target.reset()});
$("#year").textContent=new Date().getFullYear();
(async()=>{try{await loadProducts();await refreshUser();renderCart()}catch(e){toast(e.message)}})();
