(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  let lang = 'bn', siteVoice = true, started = false, busy = false;
  let products = [], shown = [], cart = {}, step = 'menu';
  let customer = {}, pending = '', total = 0, token = '', last = '', recognition = null;
  let account = null, specialId = '', paymentMethod = 'cod';
  let speechId = 0, audioPlayer = null, conversationActive = false, onlineAvailable = false;

  const t = (bn, en) => lang === 'bn' ? bn : en;
  const ALIASES = {
    gamepad:['গেমপ্যাড','গেম প্যাড'], keyboard:['কিবোর্ড','কীবোর্ড'], monitor:['মনিটর'], chair:['চেয়ার'],
    speaker:['স্পিকার'], coat:['কোট'], camera:['ক্যামেরা'], perfume:['পারফিউম'], laptop:['ল্যাপটপ'],
    'dog food':['কুকুরের খাবার','ডগ ফুড'], 'face wash':['ফেসওয়াশ','ফেস ওয়াশ'], controller:['কন্ট্রোলার']
  };
  const NUMBERS = [['এক','one','একটা','একটি'],['দুই','two','দুইটা','দুটো','দুটি'],['তিন','three','তিনটা'],['চার','four','চারটা'],['পাঁচ','five','পাঁচটা'],['ছয়','six','ছয়','six','ছয়টা'],['সাত','seven','সাতটা'],['আট','eight','আটটা'],['নয়','nine','নয়','নয়টা'],['দশ','ten','দশটা']];
  const YES = ['হ্যাঁ','হা','হাঁ','জি','ঠিক আছে','ঠিক','yes','ok','okay','correct'];
  const NO = ['না','ভুল','no','wrong'];
  const digits = s => String(s).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const clean = s => digits(String(s || '').normalize('NFC')).toLowerCase().replace(/[।,.?!]/g,' ').replace(/\s+/g,' ').trim();
  const norm = a => a.map(clean);
  const is = (s,a) => norm(a).includes(s);
  const has = (s,a) => norm(a).some(w => w && s.includes(w));
  const toNumber = word => { if (/^\d+$/.test(word)) return Number(word); const i=NUMBERS.findIndex(a=>norm(a).includes(word)); return i<0?null:i+1; };
  const setStatus = (message, active=false) => { $('status').textContent=message; $('dot').classList.toggle('active',active); };

  function stopAll() {
    speechId++;
    if (synth) synth.cancel();
    if (audioPlayer) { audioPlayer.pause(); audioPlayer.src=''; audioPlayer=null; }
    if (recognition) { const r=recognition; recognition=null; r.onresult=r.onerror=r.onend=null; try{r.abort();}catch(_){} }
    setStatus(t('থামানো হয়েছে','Stopped'),false);
  }
  function beep() {
    try { const C=window.AudioContext||window.webkitAudioContext; if(!C)return; const c=new C(); const o=c.createOscillator(); const g=c.createGain(); o.frequency.value=760; g.gain.value=.08; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime+.12); o.onended=()=>c.close(); } catch(_){}
  }
  async function say(message, thenListen=conversationActive) {
    stopAll(); last=message; $('log').textContent=message;
    if (!siteVoice) { setStatus(t('ভয়েস বন্ধ','Voice muted')); return; }
    const id=speechId; setStatus(t('কথা বলছে…','Speaking…'),true);
    browserSpeak(message, thenListen, id);
  }
  function browserSpeak(message,thenListen,id) {
    if(!synth||id!==speechId){setStatus(t('প্রস্তুত','Ready'));return;}
    const chunks=String(message).split('\n').filter(Boolean); let i=0;
    const next=()=>{if(id!==speechId)return;if(i>=chunks.length){setStatus(t('প্রস্তুত','Ready'));if(thenListen)listen();return;}
      const u=new SpeechSynthesisUtterance(chunks[i++]);u.lang=lang==='bn'?'bn-BD':'en-US';u.rate=.92;u.onend=next;u.onerror=next;synth.speak(u);}; next();
  }
  function listen() {
    conversationActive = true;
    if(!SpeechRecognition){say(t('এই ব্রাউজারে Speech Recognition নেই। Chrome বা Edge ব্যবহার করুন, অথবা কমান্ড লিখুন।','Speech recognition is unavailable in this browser. Use Chrome or Edge, or type a command.'),false);return;}
    stopAll(); const r=new SpeechRecognition(); recognition=r; let got=false;
    r.lang=lang==='bn'?'bn-BD':'en-US';r.interimResults=true;r.continuous=false;r.maxAlternatives=4;
    setStatus(t('শুনছি… এখন বলুন','Listening… speak now'),true);$('heard').textContent=t('শুনছি…','Listening…');beep();
    r.onresult=e=>{const result=e.results[e.results.length-1];const alternatives=Array.from(result).map(a=>a.transcript||'').filter(Boolean);const transcript=alternatives.slice().sort((a,b)=>{const aa=findProduct(clean(a))[0]?._matchScore||0;const bb=findProduct(clean(b))[0]?._matchScore||0;return bb-aa;})[0]||'';$('heard').textContent=transcript;if(result.isFinal){got=true;recognition=null;handle(transcript);}};
    r.onerror=e=>{got=true;recognition=null;setStatus(t('মাইক্রোফোন সমস্যা','Microphone error'));say(e.error==='not-allowed'?t('মাইক্রোফোনের অনুমতি দিন অথবা কমান্ড লিখুন।','Allow microphone access or type a command.'):t('শুনতে পাইনি। আবার চেষ্টা করুন।','Could not hear you. Please try again.'),false);};
    r.onend=()=>{if(recognition===r)recognition=null;if(!got){setStatus(t('শোনা শেষ','Listening ended'));}};
    try{r.start();}catch(_){recognition=null;say(t('মাইক্রোফোন চালু করা যায়নি। আবার চেষ্টা করুন।','Could not start the microphone. Try again.'),false);}
  }
  async function api(url,body) {
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
    try{const options=body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal}:{signal:controller.signal};
      const res=await fetch(url,options);let data={};try{data=await res.json();}catch(_){}
      if(!res.ok)throw Object.assign(new Error(data.message||'Request failed'),{server:true,status:res.status});return data;
    }finally{clearTimeout(timer);}
  }
  const items=()=>Object.entries(cart).map(([id,quantity])=>({id:Number(id),quantity}));
  const priceOf=p=>Math.round(p.price*(1-(p.discount||0)/100)*100)/100;
  const help=()=>say([t('আপনি বলতে পারেন:','You can say:'),t('“পণ্য শোনাও”, “আরও”, “কার্ট”।','“List products”, “more”, “cart”.'),t('পণ্যের নাম বলুন, যেমন “ল্যাপটপ”।','Say a product name, for example “laptop”.'),t('যোগ করতে “এক নম্বর দুইটা” বলুন।','To add, say “number one, two”.'),t('“অর্ডার করুন”, “বাতিল”, “আবার বলুন”, “থামুন”।','“Checkout”, “cancel”, “repeat”, “stop”.')].join('\n'));
  function list(from=0,intro=''){const page=shown.slice(from,from+4);if(!page.length)return say(t('আর পণ্য নেই। শুরু করতে “পণ্য শোনাও” বলুন।','No more products. Say “list products” to start again.'));list.next=from+4;
    say([intro,...page.map((p,i)=>t(`${from+i+1} নম্বর: ${p.title}, ${priceOf(p)} টাকা${p.stock?'':', স্টক নেই'}।`,`Number ${from+i+1}: ${p.title}, ${priceOf(p)} taka${p.stock?'':', out of stock'}.`)),t('যোগ করতে নম্বর ও পরিমাণ বলুন, অথবা “আরও”।','Say the number and quantity to add, or “more”.')].filter(Boolean).join('\n'));}
  function add(p,qty){if(!p.stock)return say(t('এই পণ্যটি স্টকে নেই।','This product is out of stock.'));const wanted=(cart[p.id]||0)+qty;if(wanted>p.stock)return say(t(`দুঃখিত, ${p.title} আছে ${p.stock}টি।`,`Sorry, only ${p.stock} of ${p.title} are in stock.`));cart[p.id]=wanted;say(t(`${p.title} কার্টে যোগ হয়েছে। মোট ${wanted}টি।`,`Added ${p.title}. Cart quantity: ${wanted}.`));}
  function readCart(){const ids=Object.keys(cart);if(!ids.length)return say(t('কার্ট খালি।','Your cart is empty.'));say(ids.map((id,i)=>{const p=products.find(x=>x.id===Number(id));return p?t(`কার্টের ${i+1} নম্বর: ${p.title}, ${cart[id]}টি।`,`Cart item ${i+1}: ${p.title}, quantity ${cart[id]}.`):'';}).filter(Boolean).join('\n'));}
  function editDistance(a,b){
    const prev=Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++){let diagonal=prev[0];prev[0]=i;
      for(let j=1;j<=b.length;j++){const above=prev[j];prev[j]=Math.min(prev[j]+1,prev[j-1]+1,diagonal+(a[i-1]===b[j-1]?0:1));diagonal=above;}}
    return prev[b.length];
  }
  function similarity(a,b){
    if(!a||!b)return 0;if(a===b)return 1;
    if(a.includes(b)||b.includes(a))return Math.min(a.length,b.length)/Math.max(a.length,b.length)*.65+.35;
    return 1-editDistance(a,b)/Math.max(a.length,b.length);
  }
  function productScore(query,p){
    const title=clean(p.title), category=clean(p.category);
    if(title.includes(query)||query.includes(title))return .99;
    let score=similarity(query,title)*.82;
    const qWords=query.split(' ').filter(w=>w.length>1);
    const titleWords=(title+' '+category).split(' ');
    if(qWords.length) {
      const wordScore=qWords.reduce((sum,w)=>sum+Math.max(...titleWords.map(t=>similarity(w,t)),0),0)/qWords.length;
      score=Math.max(score,wordScore*.88);
    }
    for(const [en,bn] of Object.entries(ALIASES)){
      if(title.includes(en)){
        for(const alias of [en,...bn]){
          const a=clean(alias);
          score=Math.max(score,similarity(query,a)*.96);
          for(const w of qWords) score=Math.max(score,similarity(w,a)*.82);
        }
      }
    }
    return score;
  }
  function findProduct(s){
    const query=clean(s).replace(/\b(please|product|products|item|items|show|find|search|looking|for|i|want|need|buy|do|you|have|a|an|the|related|similar)\b/g,' ').replace(/\s+/g,' ').trim() || clean(s);
    return products.map(p=>({...p,_matchScore:productScore(query,p)}))
      .filter(p=>p._matchScore>=.34)
      .sort((a,b)=>b._matchScore-a._matchScore).slice(0,4);
  }
  const ASK={name:()=>t('আপনার নাম বলুন।','Please say your name.'),phone:()=>t('আপনার ১১ সংখ্যার মোবাইল নম্বর বলুন।','Please say your 11 digit mobile number.'),address:()=>t('আপনার সম্পূর্ণ ডেলিভারি ঠিকানা বলুন।','Please say your full delivery address.'),special_id:()=>t('আপনার Special ID-এর BL-এর পরের আটটি সংখ্যা বলুন।','Please say the eight digits after BL in your Special ID.'),payment:()=>t('ক্যাশ অন ডেলিভারি অথবা অনলাইন পেমেন্ট বলুন।','Say cash on delivery or online payment.')};
  function ask(field){step=field;say(ASK[field]());}
  function parseSpokenDigits(value){return clean(value).split(' ').map(w=>{if(['শূন্য','zero','জিরো','০'].includes(w))return '0';const n=toNumber(w);return n===null?(w.match(/^\d+$/)?w:''):String(n);}).join('');}
  function parsePhone(s){const spoken=parseSpokenDigits(s);const out=spoken.startsWith('880')?'0'+spoken.slice(3):spoken;return /^01[3-9]\d{8}$/.test(out)?out:null;}
  function askCheck(field,value){pending=value;step='check:'+field;const display=field==='phone'?value.split('').join(' '):value;say(t(`আমি শুনেছি: ${display}। ঠিক হলে “হ্যাঁ”, ভুল হলে “না” বলুন।`,`I heard: ${display}. Say “yes” if correct, or “no” to try again.`));}
  async function review(){const q=await api('/api/voice/quote',{items:items()});total=q.total;step='confirm';if(!token){const bytes=crypto.getRandomValues(new Uint8Array(16));token=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
    const paymentLabel=paymentMethod==='cod'?t('ক্যাশ অন ডেলিভারি','Cash on delivery'):t('অনলাইন পেমেন্ট','Online payment');
    say([t('অর্ডারটি যাচাই করুন।','Please review your order.'),...q.lines.map(x=>`${x.title}, ${x.quantity}`),t(`মোট ${q.total} টাকা। পেমেন্ট: ${paymentLabel}।`,`Total ${q.total} taka. Payment: ${paymentLabel}.`),t(`নাম: ${customer.name}। ফোন: ${customer.phone.split('').join(' ')}। ঠিকানা: ${customer.address}।`,`Name: ${customer.name}. Phone: ${customer.phone.split('').join(' ')}. Address: ${customer.address}.`),t('অর্ডার পাঠাতে “নিশ্চিত করুন” বলুন।','Say “confirm order” to place it.')].join('\n'));}
  async function placeOrder(){step='sending';say(t('অর্ডার পাঠানো হচ্ছে…','Submitting your order…'),false);try{const result=await api('/api/voice/order',{customer,items:items(),expected_total:total,token,special_id:specialId,payment_method:paymentMethod});cart={};token='';step='menu';if(result.payment_url){say(t('অনলাইন পেমেন্ট পেজ খোলা হচ্ছে।','Opening the online payment page.'),false);location.href=result.payment_url;return;}say(t(`অর্ডার সফল হয়েছে। নম্বর ${result.order_id}। মোট ${result.total} টাকা।`,`Order placed successfully. Number ${result.order_id}. Total ${result.total} taka.`),false);products=(await api('/api/products')).products;shown=products;}catch(e){if(e.status===409){step='menu';token='';return review();}step='confirm';say(e.server&&e.status<500?e.message:t('সংযোগে সমস্যা। আবার “নিশ্চিত করুন” বলুন।','Connection problem. Say “confirm order” to retry.'));}}
  async function route(s,raw){
    if(is(s,['থামুন','থামো','stop']))return stopAll();
    if(is(s,['আবার বলুন','আবার','repeat']))return say(last,false);
    if(is(s,['সাহায্য','help']))return help();
    if(is(s,['বাতিল','বাতিল করুন','cancel'])){step='menu';token='';return say(t('চেকআউট বাতিল হয়েছে। কার্ট রাখা আছে।','Checkout cancelled. Your cart is kept.'));}
    if(is(s,['english','ইংলিশ']))return setLang('en');if(is(s,['bangla','বাংলা']))return setLang('bn');
    if(step==='confirm'){if(is(s,['নিশ্চিত করুন','নিশ্চিত করো','কনফার্ম করুন','confirm order','confirm','yes','হ্যাঁ','জি']))return placeOrder();
      if(is(s,['না','no','cancel','বাতিল'])){step='menu';token='';return say(t('অর্ডার করা হয়নি। কার্ট রাখা আছে।','Order cancelled. Your cart is still saved.'));}return say(t('অর্ডার পাঠানো হয়নি। “নিশ্চিত করুন” অথবা “বাতিল” বলুন।','Order not placed. Say “confirm order” or “cancel”.'));}
    if(step.startsWith('check:')){const field=step.slice(6);if(is(s,NO))return ask(field);if(!is(s,YES))return say(t('“হ্যাঁ” অথবা “না” বলুন।','Say “yes” or “no”.'));if(field==='special_id'){if(pending.replace(/\D/g,'')!==String(account?.special_id||'').replace(/\D/g,''))return say(t('Special ID মেলেনি। আবার বলুন।','That Special ID did not match. Please try again.'));specialId=account.special_id;return ask('payment');}customer[field]=pending;if(field==='name')return ask('phone');if(field==='phone')return ask('address');return ask('special_id');}
    if(step==='name'||step==='address')return askCheck(step,raw);
    if(step==='special_id')return askCheck('special_id',parseSpokenDigits(raw));
    if(step==='payment'){if(has(s,['ক্যাশ','cash','ডেলিভারি','cod'])){paymentMethod='cod';return review();}if(has(s,['অনলাইন','online','কার্ড','bkash','বিকাশ','নগদ','nagad'])){if(!onlineAvailable)return say(t('অনলাইন পেমেন্ট এখন চালু নেই। ক্যাশ অন ডেলিভারি বলুন।','Online payment is not configured right now. Please say cash on delivery.'));paymentMethod='online';return review();}return say(t('ক্যাশ অন ডেলিভারি অথবা অনলাইন পেমেন্ট বলুন।','Please say cash on delivery or online payment.'));}
    if(step==='phone'){const phone=parsePhone(s);return phone?askCheck('phone',phone):say(t('১১ সংখ্যার সঠিক মোবাইল নম্বর বলুন, ০১ দিয়ে শুরু।','Please say a valid 11 digit mobile number starting with 01.'));}
    if(has(s,['অর্ডার','চেকআউট','checkout','order'])){if(!items().length)return say(t('আগে কার্টে পণ্য যোগ করুন।','Add a product to the cart first.'));if(!account){step='waiting-auth';return say(t('অর্ডার করতে আগে নিচের অ্যাকাউন্ট ফর্মে সাইন ইন করুন। পাসওয়ার্ড নিরাপত্তার জন্য টাইপ করতে হবে।','Please sign in using the account form below before ordering. For your privacy, type your password instead of speaking it.'));}customer={name:account.name,email:account.email};token='';paymentMethod='cod';return ask('name');}
    if(has(s,['কার্ট','cart']))return readCart();
    if(has(s,['বাদ','সরাও','remove'])){const n=s.split(' ').map(toNumber).find(Boolean);const id=Object.keys(cart)[n-1];if(!id)return say(t('কার্টের কোন নম্বর বাদ দেব? আগে “কার্ট” বলুন।','Which cart item should I remove? Say “cart” first.'));delete cart[id];return say(t('পণ্যটি বাদ দেওয়া হয়েছে।','Item removed.'));}
    if(is(s,['আরও','আরো','more','next']))return list(list.next||0);
    if(has(s,['পণ্য','প্রোডাক্ট','products','list'])){shown=products;return list(0);}
    const words=s.split(' ');const at=words.findIndex(w=>['নম্বর','নাম্বার','number'].includes(w));let index=null,qty=1;
    if(at>=0){
      const before=toNumber(words[at-1]||'');
      const after=toNumber(words[at+1]||'');
      index=before||after;
      const quantityWord=before ? words.slice(at+1).map(toNumber).find(Boolean) : words.slice(0,at).map(toNumber).find(Boolean);
      if(quantityWord)qty=quantityWord;
    }else if(words.length===1)index=toNumber(s);
    if(index)return shown[index-1]?add(shown[index-1],qty):say(t('এই নম্বরে পণ্য নেই।','No product with that number.'));
    const found=findProduct(s);
    if(found.length){
      shown=found;
      const best=found[0]._matchScore;
      const intro=best<.72?t('আপনার কথার সঙ্গে কাছাকাছি পণ্য পেয়েছি।','I found products with similar names to what you said.'):t('মিলেছে এমন পণ্য পেয়েছি।','Here are the matching products.');
      return list(0,intro);
    }
    return say(t('বুঝতে পারিনি। পণ্যের নামের কাছাকাছি শব্দ বলুন, অথবা সাহায্য বলুন।','I could not match that product. Try a similar-sounding name, or say help.'));
  }
  async function handle(raw){const s=clean(raw);if(!s||busy)return;busy=true;$('heard').textContent=raw;setStatus(t('কমান্ড প্রক্রিয়া হচ্ছে…','Processing command…'),true);try{await route(s,String(raw).trim());}catch(e){console.error(e);say(e.server?e.message:t('সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।','A server error occurred. Please try again.'),false);}finally{busy=false;}}
  function setLang(next){lang=next;document.documentElement.lang=next;$('lang').textContent=next==='bn'?'English':'বাংলা';say(t('এখন বাংলা ভাষা চালু।','English is now selected.'));}
  async function start(){if(started||busy)return;busy=true;setStatus(t('দোকান লোড হচ্ছে…','Loading shop…'),true);try{const [data,me,pay]=await Promise.all([api('/api/products'),api('/api/me'),api('/api/payment-methods')]);products=data.products||[];shown=products;account=me.user||null;onlineAvailable=!!pay.online;if(account){customer.email=account.email;$('auth-result').textContent=`Signed in as ${account.name}. Special ID: ${account.special_id}`; $('special-id-value').textContent=account.special_id; $('special-id-panel').classList.remove('hidden');}started=true;setStatus(t('প্রস্তুত','Ready'));say(t('স্বাগতম। পণ্য শোনাও অথবা সাহায্য বলুন।','Welcome. Say list products or help.'));}catch(e){setStatus(t('লোড ব্যর্থ','Could not load'));say(t('দোকান লোড হয়নি। আবার চেষ্টা করুন।','The shop could not load. Please try again.'),false);}finally{busy=false;}}
  $('talk').addEventListener('click',()=>{conversationActive=true;if(!started)start().then(()=>{if(started)listen();});else listen();});
  $('start').addEventListener('click',start);
  $('typed').addEventListener('submit',async e=>{e.preventDefault();const value=$('cmd').value.trim();if(!value)return;$('cmd').value='';if(!started)await start();if(started)handle(value);});
  $('repeat').addEventListener('click',()=>say(last,false));$('stop').addEventListener('click',()=>{conversationActive=false;stopAll();});
  $('voice').addEventListener('click',()=>{siteVoice=!siteVoice;if(!siteVoice)stopAll();$('voice').setAttribute('aria-pressed',String(siteVoice));$('voice').textContent=siteVoice?'Voice: On':'Voice: Off';});
  $('lang').addEventListener('click',()=>setLang(lang==='bn'?'en':'bn'));
  document.addEventListener('keydown',e=>{if(e.altKey&&e.shiftKey&&e.code==='KeyV'){e.preventDefault();$('talk').click();}if(e.key==='Escape')stopAll();});
  const authForm=$('voice-auth-form');
  $('voice-auth-toggle').addEventListener('click',()=>{const registering=authForm.dataset.mode!=='register';authForm.dataset.mode=registering?'register':'login';$('auth-name-wrap').classList.toggle('hidden',!registering);$('voice-auth-name').required=registering;$('voice-auth-password').autocomplete=registering?'new-password':'current-password';$('voice-auth-submit').textContent=registering?'Create account':'Sign in';$('voice-auth-toggle').textContent=registering?'I already have an account':'Create a new account';});
  authForm.addEventListener('submit',async e=>{e.preventDefault();const mode=authForm.dataset.mode;const payload=Object.fromEntries(new FormData(authForm));try{const result=await api(mode==='register'?'/api/register':'/api/login',payload);account=result.user;customer={name:account.name,email:account.email};$('auth-result').textContent=mode==='register'?`Account created. Your Special ID is ${account.special_id}. Keep it safe; it is required for voice orders.`:`Signed in. Your Special ID is ${account.special_id}.`; $('special-id-value').textContent=account.special_id; $('special-id-panel').classList.remove('hidden');say(mode==='register'?t(`আপনার অ্যাকাউন্ট তৈরি হয়েছে। আপনার Blind Special ID ${account.special_id}। এটি সংরক্ষণ করুন।`,`Account created. Your Blind Special ID is ${account.special_id}. Keep it safe.`):t(`সাইন ইন সফল। আপনার Blind Special ID ${account.special_id}।`,`Sign in successful. Your Blind Special ID is ${account.special_id}.`));if(step==='waiting-auth'&&items().length){customer={name:account.name,email:account.email};token='';ask('name');}}catch(err){$('auth-result').textContent=err.message;say(err.message,false);}});
  if(synth)synth.getVoices();
  // Voice-mode navigation carries the user's Enter/click choice to this page.
  if(new URLSearchParams(location.search).get('start')==='1'){
    conversationActive=true;
    window.addEventListener('load',()=>start().then(()=>{
      if(started) say(t('ভয়েস শপিং চালু। কী খুঁজছেন বলুন।','Voice shopping is ready. Tell me what you are looking for.'),true);
    }));
  }
})();
