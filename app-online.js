
// MoviePickr Online PWA
// - TMDB key entered by user (stored locally)
// - Optional Firebase config entered by user: enables auth + Firestore sync for lists
// - Minimal recommender based on likes/genres
// NOTE: For production, move secrets to backend and secure Firestore rules.

const $ = (s, scope=document) => scope.querySelector(s);
const $$ = (s, scope=document) => Array.from(scope.querySelectorAll(s));

// localization
const langs = {ru: {install:'Установить', wishlist:'Хочу посмотреть', watched:'Просмотрено', where:'Где посмотреть', settings:'Настройки', saved:'Сохранено'}, ua:{install:'Встановити', wishlist:'Хочу подивитись', watched:'Переглянуто', where:'Де подивитись', settings:'Налаштування', saved:'Збережено'}, en:{install:'Install', wishlist:'Want to watch', watched:'Watched', where:'Where to watch', settings:'Settings', saved:'Saved'}};
let state = {
  query:'', type:'', genre:'', mood:'', platform:'', sort:'',
  tmdbKey: localStorage.getItem('mp_tmdb')||'',
  fbConfig: localStorage.getItem('mp_fb')||'',
  country: localStorage.getItem('mp_country')||'UA',
  lang: localStorage.getItem('mp_lang')||'ru',
  theme: localStorage.getItem('mp_theme')||'dark',
  uid: null,
  wishlist: [], watched: [], likes: {}, // mirrored to Firestore if available
  online: false
};

// small local catalog as fallback
const DATA = [
  {"id":1,"title":"Interstellar","year":2014,"type":"movie","genre":["Фантастика","Драма"],"mood":["Вдохновляющий","Мрачный"],"actors":["Matthew McConaughey"],"rating":8.6,"platform":["Prime Video","Apple TV+"],"poster":"https://image.tmdb.org/t/p/w342/nBNZadXqJSdt05SHLqgT0HuC5Gm.jpg","tmdb_id":157336},
  {"id":2,"title":"The Dark Knight","year":2008,"type":"movie","genre":["Боевик","Триллер"],"mood":["Напряженный"],"actors":["Christian Bale"],"rating":9.0,"platform":["HBO Max","Prime Video"],"poster":"https://image.tmdb.org/t/p/w342/qJ2tW6WMUDux911r6m7haRef0WH.jpg","tmdb_id":155},
  {"id":3,"title":"Inception","year":2010,"type":"movie","genre":["Фантастика","Триллер"],"mood":["Напряженный"],"actors":["Leonardo DiCaprio"],"rating":8.8,"platform":["Netflix","Prime Video"],"poster":"https://image.tmdb.org/t/p/w342/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg","tmdb_id":27205}
];

// Firebase placeholders
let firebaseApp = null;
let db = null;
let auth = null;

function saveLocalSettings(){
  localStorage.setItem('mp_tmdb', state.tmdbKey);
  localStorage.setItem('mp_fb', state.fbConfig);
  localStorage.setItem('mp_country', state.country);
  localStorage.setItem('mp_lang', state.lang);
  localStorage.setItem('mp_theme', state.theme);
}

function applyTheme(){
  if(state.theme === 'light'){ document.documentElement.style.setProperty('--bg','#f7f7f7'); document.documentElement.style.setProperty('--fg','#111'); }
  else { document.documentElement.style.setProperty('--bg','#0b0b0b'); document.documentElement.style.setProperty('--fg','#f2f2f2'); }
}

function t(key){ return langs[state.lang] && langs[state.lang][key] ? langs[state.lang][key] : key; }

function initUIStrings(){
  $('#tab-wish').textContent = t('wishlist');
  $('#tab-watched').textContent = t('watched');
  // fallback headings remain
}

function renderList(containerId, list){
  const root = document.getElementById(containerId);
  root.innerHTML = '';
  list.forEach(item=> root.appendChild(renderCard(item)));
}

function renderCard(item){
  const tpl = document.getElementById('cardTpl');
  const node = tpl.content.cloneNode(true);
  node.querySelector('.poster').src = item.poster;
  node.querySelector('.title').textContent = item.title;
  node.querySelector('.sub').textContent = item.year + ' • ' + (item.type==='movie'?'Фильм':'Сериал') + ' • ★ ' + item.rating;
  node.querySelector('.tags').textContent = (item.genre||[]).join(' • ');
  node.querySelector('.add').onclick = ()=> addToWishlist(item);
  node.querySelector('.mark').onclick = ()=> markWatched(item);
  node.querySelector('.providers').onclick = ()=> showProviders(item);
  node.querySelector('.like').onclick = ()=> { state.likes[item.id]=(state.likes[item.id]||0)+1; saveLists(); hydrate(); };
  return node;
}

function matches(item){
  const q = state.query.trim().toLowerCase();
  if(q){ const hay = [item.title, ...(item.actors||[]), ...(item.mood||[])].join(' ').toLowerCase(); if(!hay.includes(q)) return false; }
  if(state.type && item.type!==state.type) return false;
  if(state.genre && !(item.genre||[]).includes(state.genre)) return false;
  if(state.mood && !(item.mood||[]).includes(state.mood)) return false;
  if(state.platform && !(item.platform||[]).includes(state.platform)) return false;
  return true;
}

function sortItems(arr){
  return arr.sort((a,b)=> (b.rating||0) - (a.rating||0));
}

function hydrate(){
  // if query empty - show recommendations based on likes + lists
  const pool = DATA.slice();
  const filtered = pool.filter(matches);
  if(!state.query){
    const recs = recommendPool();
    renderList('results', recs.slice(0,12));
  } else {
    renderList('results', sortItems(filtered));
  }
  renderList('wishlist', state.wishlist);
  renderList('watched', state.watched);
}

function addToWishlist(item){
  if(!state.wishlist.find(x=>x.id===item.id)){ state.wishlist.push(item); saveLists(); syncLists(); hydrate(); alert(t('saved')); }
}

function markWatched(item){
  if(!state.watched.find(x=>x.id===item.id)){ state.watched.push(item); saveLists(); syncLists(); hydrate(); alert(t('saved')); }
}

function saveLists(){
  localStorage.setItem('mp_wishlist', JSON.stringify(state.wishlist));
  localStorage.setItem('mp_watched', JSON.stringify(state.watched));
  localStorage.setItem('mp_likes', JSON.stringify(state.likes));
}

function loadLists(){
  try{
    state.wishlist = JSON.parse(localStorage.getItem('mp_wishlist')||'[]');
    state.watched = JSON.parse(localStorage.getItem('mp_watched')||'[]');
    state.likes = JSON.parse(localStorage.getItem('mp_likes')||'{}');
  }catch(e){ state.wishlist=[]; state.watched=[]; state.likes={}; }
}

function recommendPool(){
  const likedItems = [...state.wishlist, ...state.watched].concat(Object.keys(state.likes).map(k=>DATA.find(d=>d.id==k)).filter(Boolean));
  const genreCount = {}; const moodCount = {};
  likedItems.forEach(it=>{ (it.genre||[]).forEach(g=> genreCount[g]=(genreCount[g]||0)+1); (it.mood||[]).forEach(m=> moodCount[m]=(moodCount[m]||0)+1); });
  function score(item){ let s=0; (item.genre||[]).forEach(g=> s+=genreCount[g]||0); (item.mood||[]).forEach(m=> s+=moodCount[m]||0); s += (state.likes[item.id]||0)*2; s += item.rating||0; return s; }
  return DATA.map(it=>({it,score:score(it)})).sort((a,b)=>b.score-a.score).map(x=>x.it);
}

async function tmdbFetch(path, params={}){
  if(!state.tmdbKey) throw new Error('No TMDB key');
  const url = new URL('https://api.themoviedb.org/3/'+path);
  url.searchParams.set('api_key', state.tmdbKey);
  for(const k in params) if(params[k]) url.searchParams.set(k, params[k]);
  const res = await fetch(url.toString());
  if(!res.ok) throw new Error('TMDB error '+res.status);
  return res.json();
}

async function showProviders(item){
  try{
    if(item.tmdb_id){
      const json = await tmdbFetch(`movie/${item.tmdb_id}/watch/providers`);
      const country = (state.country||'UA').toUpperCase();
      const offers = (json.results && json.results[country] && (json.results[country].flatrate || json.results[country].buy || json.results[country].rent)) || [];
      const names = offers.map(o=>o.provider_name).filter(Boolean);
      alert((names.length? names.join(', ') : '—'));
    } else {
      alert((item.platform||[]).join(', '));
    }
  }catch(e){ console.warn(e); alert('Error: '+e.message); }
}

// Firebase init if config provided
function initFirebaseIfConfigured(){
  if(!state.fbConfig) return;
  try{
    const cfg = JSON.parse(state.fbConfig);
    if(cfg && cfg.apiKey){
      firebaseApp = firebase.initializeApp(cfg);
      auth = firebase.auth();
      db = firebase.firestore();
      state.online = true;
      auth.onAuthStateChanged(user=>{
        if(user){ state.uid = user.uid; fetchRemoteLists(); $('#authBtn').textContent = 'Выход'; }
        else { $('#authBtn').textContent = 'Вход'; state.uid = null; }
      });
    }
  }catch(e){ console.warn('firebase init failed', e); state.online=false; }
}

async function fetchRemoteLists(){
  if(!db || !state.uid) return;
  try{
    const doc = await db.collection('users').doc(state.uid).get();
    if(doc.exists){
      const data = doc.data();
      state.wishlist = data.wishlist || state.wishlist;
      state.watched = data.watched || state.watched;
      state.likes = data.likes || state.likes;
      saveLists();
      hydrate();
    }
  }catch(e){ console.warn(e); }
}

async function syncLists(){
  if(!db || !state.uid) return;
  try{
    await db.collection('users').doc(state.uid).set({ wishlist: state.wishlist, watched: state.watched, likes: state.likes }, {merge:true});
  }catch(e){ console.warn(e); }
}

function bindUI(){
  $('#query').addEventListener('input', e=>{ state.query = e.target.value; hydrate(); });
  $('#type').onchange = e=>{ state.type = e.target.value; hydrate(); };
  $('#genre').onchange = e=>{ state.genre = e.target.value; hydrate(); };
  $('#mood').onchange = e=>{ state.mood = e.target.value; hydrate(); };
  $('#platform').onchange = e=>{ state.platform = e.target.value; hydrate(); };

  $$('.tab').forEach(btn=> btn.onclick = ()=>{ $$('.tab').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); const tab = btn.dataset.tab; $('#wishlist').classList.toggle('hidden', tab!=='wishlist'); $('#watched').classList.toggle('hidden', tab!=='watched'); });

  $('#settingsBtn').onclick = ()=>{ $('#modal').classList.remove('hidden'); $('#fbConfig').value = state.fbConfig || ''; $('#tmdbKey').value = state.tmdbKey || ''; $('#country').value = state.country || 'UA'; };
  $('#closeModal').onclick = ()=>{ $('#modal').classList.add('hidden'); };
  $('#saveSettings').onclick = ()=>{ state.fbConfig = $('#fbConfig').value.trim(); state.tmdbKey = $('#tmdbKey').value.trim(); state.country = $('#country').value.trim().toUpperCase()||'UA'; saveLocalSettings(); initFirebaseIfConfigured(); $('#modal').classList.add('hidden'); alert('Saved'); };
  $('#clearSettings').onclick = ()=>{ state.fbConfig=''; state.tmdbKey=''; localStorage.removeItem('mp_fb'); localStorage.removeItem('mp_tmdb'); alert('Cleared'); };

  $('#setRu').onclick = ()=>{ state.lang='ru'; localStorage.setItem('mp_lang','ru'); hydrate(); };
  $('#setUa').onclick = ()=>{ state.lang='ua'; localStorage.setItem('mp_lang','ua'); hydrate(); };
  $('#setEn').onclick = ()=>{ state.lang='en'; localStorage.setItem('mp_lang','en'); hydrate(); };

  $('#themeBtn').onclick = ()=>{ state.theme = state.theme==='dark'?'light':'dark'; localStorage.setItem('mp_theme', state.theme); applyTheme(); };
  $('#authBtn').onclick = async ()=>{
    if(!auth){ alert('Firebase не настроен'); return; }
    if(state.uid){ await firebase.auth().signOut(); state.uid=null; $('#authBtn').textContent='Вход'; }
    else { try{ await firebase.auth().signInAnonymously(); }catch(e){ alert('Auth error'); console.warn(e); } }
  };

  // PWA install prompt
  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', (e)=>{ e.preventDefault(); deferredPrompt = e; $('#installBtn').hidden=false; $('#installBtn').onclick = async ()=>{ deferredPrompt.prompt(); deferredPrompt = null; $('#installBtn').hidden=true; }; });
}

function loadAll(){
  try{ loadLists(); }catch(e){}
  initFirebaseIfConfigured();
  applyTheme();
  bindUI();
  hydrate();
}

// try to use TMDB search when user enters query
let searchTimeout = null;
document.addEventListener('input', (e)=>{ if(e.target && e.target.id === 'query'){ clearTimeout(searchTimeout); searchTimeout = setTimeout(async ()=>{ const q = e.target.value.trim(); if(!q) { hydrate(); return; } if(!state.tmdbKey) { hydrate(); return; } try{ const json = await tmdbFetch('search/multi', {query:q, language: state.lang==='en'?'en-US': state.lang==='ua'?'uk-UA':'ru-RU', page:1 }); const items = json.results.filter(r=> r.media_type==='movie' || r.media_type==='tv').slice(0,20).map(r=>{ return { id: (r.id + (r.media_type==='tv'?1000000:0)), tmdb_id: r.id, title: r.title || r.name, year: (r.release_date || r.first_air_date || '').slice(0,4) || '', type: r.media_type==='movie'?'movie':'series', genre: [], mood: [], actors: [], rating: r.vote_average, poster: r.poster_path ? 'https://image.tmdb.org/t/p/w342'+r.poster_path : '', platform: [] }; }); renderList('results', items); }catch(e){ console.warn(e); } }, 500); } });

// init
loadAll();
