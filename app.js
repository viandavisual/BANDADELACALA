// PWA INSTALL v0.110 — auditoria robusta APP.
let appInstallPrompt = null;
function captureAppInstallPrompt(event){
  event.preventDefault();
  appInstallPrompt = event;
  try{ syncAppInstallUI(); }catch(_error){}
}
function clearAppInstallPrompt(){
  appInstallPrompt = null;
  try{ syncAppInstallUI(); }catch(_error){}
}
window.addEventListener('beforeinstallprompt', captureAppInstallPrompt);
window.addEventListener('appinstalled', clearAppInstallPrompt);
let appInstallCompleted = false;
let appInstallSuccessTimer = null;

const CFG = window.BANDA_CONFIG || {};
// v0.153 · En recuperar escala 1:1 després de pinch, impedir scroll horitzontal residual.
// No interfereix amb zoom-in ni amb el desplaçament de la fotografia ampliada.
if(window.visualViewport){
  const ensureViewportWidth=()=>{
    if(window.visualViewport.scale>1.01)return;
    const scroller=document.scrollingElement;
    if(scroller&&scroller.scrollLeft!==0)scroller.scrollLeft=0;
  };
  window.visualViewport.addEventListener('resize',ensureViewportWidth,{passive:true});
}

const initialGlobalMuted = (() => { try { return localStorage.getItem('banda-de-la-cala-muted') === '1'; } catch(error) { return false; } })();

const state = {
  currentView: 'home',
  viewHistory: [],
  calendarDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selectedDate: null,
  currentTrack: -1,
  playlistAudioPlaying: false,
  playbackMode: 'normal',
  lastRandomTrack: -1,
  globalMuted: initialGlobalMuted,
  session: null,
  profile: null,
  authenticated: false,
  collapsedPeriods: new Set(),
  historyViewer: { scale:1, maxScale:1, baseWidth:0, items:[], index:0 },
  hemerotecaType: 'cartells',
  hemerotecaOpenYears: new Set(),
  minigameOpen: false,
  minigameId: null,
  minigameWasPlaying: false,
  content: window.BandaStore ? (BandaStore.loadApp ? BandaStore.loadApp() : BandaStore.load()) : {events:[],tracks:[],dresscodes:[],historicItems:[],hemerotecaItems:[],settings:{}}
};

const navItems = [
  { id:'home', label:'HOME', icon:'home', eyebrow:'INICI', title:'HOME', public:true },
  { id:'calendar', label:'CALENDARI', icon:'calendar', eyebrow:'AGENDA', title:'CALENDARI', public:false },
  { id:'history', label:'HISTÒRIC', icon:'history', eyebrow:'MEMÒRIA', title:'HISTÒRIC', public:true },
  { id:'playlist', label:'PLAYER', icon:'playlist', eyebrow:'MÚSICA', title:'PLAYER', public:true },
  { id:'games', label:'MINIJOCS', icon:'games', eyebrow:'OCI', title:'MINIJOCS', public:true },
  { id:'user', label:'USUARI', icon:'user', eyebrow:'COMPTE', title:'USUARI', public:true }
];

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value ?? '').replace(/[&<>'"]/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':'&quot;'}[char]));
function safeExternalUrl(value){try{const url=new URL(String(value||''));return ['http:','https:'].includes(url.protocol)?url.href:'';}catch(_error){return '';}}
const getEvents = () => [...(state.content.events || [])].sort((a,b)=>`${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
const getTracks = () => (state.content.tracks || []).filter(track=>track.visible !== false);
let AVAILABLE_AVATARS = [
  {key:'avatar1',label:'AVATAR 1',src:'assets/avatar/avatar1.jpg'}
];
let avatarDiscoveryPromise = null;
const AVATAR_CACHE_KEY = 'banda-avatar-list-v1.157';
function avatarNumber(value){ const m=String(value||'').match(/avatar(\d+)/i); return m?Number(m[1]):Number.MAX_SAFE_INTEGER; }
function avatarFromKey(key){
  const n=avatarNumber(key);
  if(!Number.isFinite(n)||n===Number.MAX_SAFE_INTEGER) return null;
  const base=String(CFG.avatars?.path||'assets/avatar').replace(/\/$/,'');
  return {key:`avatar${n}`,label:`AVATAR ${n}`,src:`${base}/avatar${n}.jpg${n===5?'?v=1.157':''}`};
}
function setAvailableAvatars(files){
  const base=String(CFG.avatars?.path||'assets/avatar').replace(/\/$/,'');
  const list=(files||[]).map(name=>String(name||'')).filter(name=>/^avatar\d+\.(?:jpe?g|png|webp)$/i.test(name)).sort((a,b)=>avatarNumber(a)-avatarNumber(b)).map(name=>{const n=avatarNumber(name);return {key:`avatar${n}`,label:`AVATAR ${n}`,src:`${base}/${name}${n===5?'?v=1.157':''}`};});
  if(list.length) AVAILABLE_AVATARS=list;
  return AVAILABLE_AVATARS;
}
async function probeAvatarFiles(){
  const base=String(CFG.avatars?.path||'assets/avatar').replace(/\/$/,'');
  const max=Math.max(10,Number(CFG.avatars?.maxProbe)||80);
  const found=[];
  for(let n=1;n<=max;n++){
    try{
      const response=await fetch(`${base}/avatar${n}.jpg`,{method:'HEAD',cache:'no-store'});
      if(response.ok) found.push(`avatar${n}.jpg`);
    }catch(_error){}
  }
  return found;
}
async function discoverAvailableAvatars(){
  if(avatarDiscoveryPromise) return avatarDiscoveryPromise;
  avatarDiscoveryPromise=(async()=>{
    try{
      const cached=JSON.parse(localStorage.getItem(AVATAR_CACHE_KEY)||'[]');
      if(Array.isArray(cached)&&cached.length) setAvailableAvatars(cached);
    }catch(_error){}
    let files=[];
    const cfg=CFG.avatars||{};
    if(cfg.githubOwner&&cfg.githubRepo){
      try{
        const api=`https://api.github.com/repos/${encodeURIComponent(cfg.githubOwner)}/${encodeURIComponent(cfg.githubRepo)}/contents/${String(cfg.path||'assets/avatar').replace(/^\/+|\/+$/g,'')}?ref=${encodeURIComponent(cfg.githubBranch||'main')}`;
        const response=await fetch(api,{cache:'no-store',headers:{Accept:'application/vnd.github+json'}});
        if(response.ok){
          const data=await response.json();
          if(Array.isArray(data)) files=data.filter(item=>item?.type==='file').map(item=>item.name);
        }
      }catch(_error){}
    }
    if(!files.some(name=>/^avatar\d+\.(?:jpe?g|png|webp)$/i.test(name))){
      try{files=await probeAvatarFiles();}catch(_error){}
    }
    if(files.length){
      setAvailableAvatars(files);
      try{localStorage.setItem(AVATAR_CACHE_KEY,JSON.stringify(files));}catch(_error){}
    }
    if(state.authenticated){renderAvatarChoices();renderUserAvatar();renderNavigation();renderHome();updateHeader(state.currentView);}
    return AVAILABLE_AVATARS;
  })();
  return avatarDiscoveryPromise;
}

function currentUserDisplayName(){
  return (String(state.profile?.name || state.session?.user?.email?.split('@')[0] || 'USER').trim() || 'USER').toLocaleUpperCase('ca-ES');
}

window.BandaAppAuth={ isAuthenticated:()=>!!state.authenticated };
function currentAvatarKey(){ return String(state.profile?.avatar_key || '').trim(); }
function currentUserGender(){ const value=String(state.session?.user?.user_metadata?.gender || '').trim().toLowerCase(); return ['male','female','other'].includes(value)?value:''; }
function currentWelcomeLabel(){ const gender=currentUserGender(); return gender==='male'?'BENVINGUT':gender==='female'?'BENVINGUDA':'BENVINGUT/DA'; }
function getHistoricImages(item){
  const images=Array.isArray(item?.images) ? item.images.filter(Boolean) : [];
  if(!images.length && item?.imageSrc) images.push(item.imageSrc);
  return images;
}

function iconSvg(type){
  const common = `viewBox="0 0 32 32" class="menu-icon icon-${type}" aria-hidden="true"`;
  const icons = {
    home: `<svg ${common}>
      <path class="blue boat" d="M8 14.5 16 8l8 6.5-2 7.5H10Z" stroke-width="1.9" stroke-linejoin="round"/>
      <path class="gold boat" d="M12 18h8l-1.7 4h-4.6Z" stroke-width="1.9" stroke-linejoin="round"/>
      <path class="blue wave-a" d="M4 24c3-2 5-2 8 0s5 2 8 0 5-2 8 0" stroke-width="1.8" stroke-linecap="round"/>
      <path class="blue wave-b" d="M5 27c3-1.7 5-1.7 8 0s5 1.7 8 0 4-1.7 6 0" stroke-width="1.4" stroke-linecap="round" opacity=".65"/>
    </svg>`,
    calendar: `<svg ${common}>
      <rect class="blue cal-ring" x="5.5" y="7.5" width="21" height="19" rx="4" stroke-width="1.9"/>
      <path class="gold" d="M5.5 12.5h21M11 5.5v4M21 5.5v4" stroke-width="1.9" stroke-linecap="round"/>
      <circle class="gold-fill cal-dot d1" cx="11" cy="17" r="1.45"/><circle class="blue-fill cal-dot d2" cx="16" cy="17" r="1.45"/><circle class="gold-fill cal-dot d3" cx="21" cy="17" r="1.45"/>
      <path class="blue" d="M10 22h7" stroke-width="1.7" stroke-linecap="round"/>
    </svg>`,
    history: `<svg ${common}>
      <circle class="blue" cx="16" cy="16" r="10.5" stroke-width="1.9"/>
      <path class="gold clock-hand" d="M16 10v6l4.5 2.5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle class="gold-fill clock-dot" cx="16" cy="16" r="1.7"/>
      <path class="blue" d="M9.5 5.5 6.8 8.2M22.5 5.5l2.7 2.7" stroke-width="1.5" stroke-linecap="round" opacity=".7"/>
    </svg>`,
    playlist: `<svg ${common}>
      <rect class="gold-fill bar b1" x="4.4" y="15" width="3.2" height="11" rx="1.4"/>
      <rect class="blue-fill bar b2" x="9.3" y="11" width="3.2" height="15" rx="1.4"/>
      <rect class="gold-fill bar b3" x="14.2" y="17" width="3.2" height="9" rx="1.4"/>
      <rect class="blue-fill bar b4" x="19.1" y="9" width="3.2" height="17" rx="1.4"/>
      <rect class="gold-fill bar b5" x="24" y="13" width="3.2" height="13" rx="1.4"/>
    </svg>`,
    games: `<svg ${common}>
      <path class="blue game-body" d="M8 15.5c-2.2 0-3.8 1.6-4.1 3.8-.4 2.8 1.1 6.2 3.4 6.2 1 0 1.7-.5 2.8-1.3.8-.6 1.7-.7 2.6-.1.9.6 1.7 1.2 2.7 1.2s1.8-.6 2.7-1.2c.9-.6 1.8-.6 2.6.1 1.1.8 1.8 1.3 2.8 1.3 2.3 0 3.8-3.4 3.4-6.2-.3-2.2-1.9-3.8-4.1-3.8H8Z" stroke-width="1.7" stroke-linejoin="round"/>
      <path class="gold dpad" d="M11 17.8v5.4M8.3 20.5h5.4" stroke-width="1.8" stroke-linecap="round"/>
      <circle class="gold-fill game-btn gb1" cx="21.8" cy="19" r="1.6"/>
      <circle class="blue-fill game-btn gb2" cx="24.6" cy="22" r="1.6"/>
      <path class="blue cable" d="M13.5 14.8c.8-2.3 1.9-3.8 2.5-5.8.4-1.2 1.9-1.2 2.3 0 .6 2 1.8 3.5 2.5 5.8" stroke-width="1.4" stroke-linecap="round" opacity=".65"/>
    </svg>`,
    user: `<svg ${common}>
      <circle class="gold" cx="16" cy="10.5" r="5" stroke-width="1.9"/>
      <path class="blue" d="M7.5 26c.8-5.1 4.1-8 8.5-8s7.7 2.9 8.5 8" stroke-width="1.9" stroke-linecap="round"/>
    </svg>`
  };
  if(type==='user' && state.authenticated){
    const key=currentAvatarKey();
    const avatar=AVAILABLE_AVATARS.find(item=>item.key===key) || avatarFromKey(key);
    if(avatar?.src){
      return `<span class="user-avatar-menu-icon"><img src="${esc(avatar.src)}" alt="" onerror="this.hidden=true;this.nextElementSibling.hidden=false"/><span class="user-avatar-menu-fallback" hidden>${icons.user}</span></span>`;
    }
  }
  return icons[type] || icons.home;
}

function dresscodeClothesIcon(){
  return `<span class="dresscode-clothes-icon" aria-hidden="true"><svg viewBox="0 0 32 32" role="presentation"><g class="dress-shirt"><path class="dress-blue" d="M11.1 7.5 14 6h4l2.9 1.5 5.1 4.2-3.2 4.1-2.4-1.8v11H11.6V14l-2.4 1.8L6 11.7Z"/><path class="dress-gold" d="M13.8 6.4c.4 1.6 1.1 2.5 2.2 2.5s1.8-.9 2.2-2.5"/></g><path class="dress-hanger" d="M13.8 4.1c0-1.1.8-1.8 2-1.8 1 0 1.8.6 1.8 1.5 0 1.7-2.1 1.7-2.1 3.3M15.5 7.1 8.3 11h15.4Z"/></svg></span>`;
}

function garmentBaseSvg(key,variant='default'){
  const common='viewBox="0 0 48 48" class="garment-icon-svg" aria-hidden="true"';
  const stroke='fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';
  if(key==='shirt') return `<svg ${common}><path ${stroke} d="M15 10 20 7h8l5 3 8 6-5 7-5-3v18H17V20l-5 3-5-7 8-6Z"/><path class="garment-gold" ${stroke} d="M20 7c.7 4 2 6 4 6s3.3-2 4-6"/></svg>`;
  if(key==='bottom' && variant==='skirt') return `<svg ${common}><path ${stroke} d="M18 8h12l2 7 6 24H10l6-24 2-7Z"/><path class="garment-gold" ${stroke} d="M16 15h16"/></svg>`;
  if(key==='bottom') return `<svg ${common}><path ${stroke} d="M14 8h20l-2 31h-8l-1-18-1 18h-8L14 8Z"/><path class="garment-gold" ${stroke} d="M23 9v12"/></svg>`;
  if(key==='socks' && variant==='tights') return `<svg ${common}><path ${stroke} d="M12 7h24l-2 9-4 25h-8l2-21-3-4-3 4 2 21h-8L8 16l4-9Z"/><path class="garment-gold" ${stroke} d="M10 15h24M21 16v7"/></svg>`;
  if(key==='socks') return `<svg ${common}><path ${stroke} d="M12 8h9v20l-4 10H8l4-12V8ZM27 8h9v20l4 10h-9l-4-12V8Z"/><path class="garment-gold" ${stroke} d="M12 13h9M27 13h9"/></svg>`;
  if(key==='jacket') return `<svg ${common}><path ${stroke} d="M15 9 21 6h6l6 3 6 8-5 5-3-4v21H17V18l-3 4-5-5 6-8Z"/><path class="garment-gold" ${stroke} d="m21 7 3 8 3-8M24 15v24"/></svg>`;
  if(key==='coat') return `<svg ${common}><path ${stroke} d="M16 8 21 5h6l5 3 6 8-5 5-3-4v24H18V17l-3 4-5-5 6-8Z"/><path class="garment-gold" ${stroke} d="m21 6 3 9 3-9M24 15v26M19 27h10"/></svg>`;
  if(key==='footwear') return `<svg ${common}><path ${stroke} d="M8 29c7 0 10-2 13-7l5 4c4 4 8 6 14 7v6H8V29Z"/><path class="garment-gold" ${stroke} d="M22 28h7M12 39v2"/></svg>`;
  return `<svg ${common}><path ${stroke} d="M20 7h8l-2 8 4 20-6 7-6-7 4-20-2-8Z"/><path class="garment-gold" ${stroke} d="M20 7l4 8 4-8"/></svg>`;
}
function garmentIconSvg(key){
  if(key==='bottom') return `<span class="garment-crossfade garment-crossfade-bottom"><span>${garmentBaseSvg('bottom')}</span><span>${garmentBaseSvg('bottom','skirt')}</span></span>`;
  if(key==='socks') return `<span class="garment-crossfade garment-crossfade-socks"><span>${garmentBaseSvg('socks')}</span><span>${garmentBaseSvg('socks','tights')}</span></span>`;
  return garmentBaseSvg(key);
}

function eventMetaIcon(type){
  if(type==='place') return `<svg class="event-meta-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6-5.6 6-12a6 6 0 1 0-12 0c0 6.4 6 12 6 12Z"/><circle cx="12" cy="9" r="2.2"/></svg>`;
  return `<svg class="event-meta-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M12 7.3v5.1l3.4 2"/></svg>`;
}

function bootIdentity(){
  $$('[data-app-name]').forEach(el => el.textContent = CFG.appName || 'BANDA DE LA CALA');
  $$('[data-app-subtitle]').forEach(el => el.textContent = CFG.subtitle || 'L’Ametlla de Mar');
  $$('[data-app-logo]').forEach(el => el.src = CFG.logo || 'assets/brand/logo-banda-de-la-cala.png');
  $$('[data-app-icon]').forEach(el => el.src = CFG.appIcon || CFG.logo || 'assets/brand/app-icon.png');
  $$('[data-app-version]').forEach(el => el.textContent = CFG.version || window.BANDA_VERSION || 'v0.26');
  document.title = CFG.appName || 'BANDA DE LA CALA';
}

function availableNavItems(){
  return navItems.filter(item => item.public || state.authenticated);
}

function renderNavigation(){
  const items=availableNavItems();
  const make = item => {
    const label=item.id==='user' && state.authenticated ? currentUserDisplayName() : item.label;
    return `<button class="nav-btn ${item.id===state.currentView?'active':''}" data-nav="${item.id}"><span class="nav-icon">${iconSvg(item.icon)}</span><span>${esc(label)}</span></button>`;
  };
  $('.desktop-nav').innerHTML = items.map(make).join('');
  $('.mobile-nav').innerHTML = items.map(make).join('');
  $('.mobile-nav').style.gridTemplateColumns=`repeat(${items.length},1fr)`;
  $$('[data-nav]').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.nav, true)));
  syncPlayerEqualizers();
}


function getQuinaNotaSettings(){
  const raw=state.content?.settings?.minigames?.quinaNota || {};
  return {
    active: raw.active !== false,
    visibleName: String(raw.visibleName||'QUINA NOTA ÉS?').trim() || 'QUINA NOTA ÉS?',
    description: String(raw.description||'Endevina la nota del dia i suma punts musicals.').trim() || 'Endevina la nota del dia i suma punts musicals.',
    icon: String(raw.icon||'').trim(),
    titleImage: String(raw.titleImage||'').trim()
  };
}
function getEscacsSettings(){
  const raw=state.content?.settings?.minigames?.escacsABanda || {};
  return {
    active: raw.active !== false,
    visibleName: String(raw.visibleName||'ESCACS A BANDA').trim() || 'ESCACS A BANDA',
    description: String(raw.description||'Escacs musicals: juga contra la CPU o amb una altra persona.').trim() || 'Escacs musicals: juga contra la CPU o amb una altra persona.',
    icon: String(raw.icon||'').trim(),
    titleImage: String(raw.titleImage||'').trim()
  };
}

const GAME_CARD_ART={
  QUINA_NOTA_ES:{
    bg:'assets/minigames/cards/quina-nota-es-bg.png',
    icon:'assets/minigames/cards/quina-nota-es-icon.png'
  },
  ESCACS_A_BANDA:{
    bg:'assets/minigames/cards/escacs-a-banda-bg.png',
    icon:'assets/minigames/cards/escacs-a-banda-icon.png'
  }
};

function quinaNotaIconSvg(){
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M11 7.2v14.1" fill="none" stroke="#393A86" stroke-width="1.7" stroke-linecap="round"/><path d="M20.8 5.1v13.1" fill="none" stroke="#8B6228" stroke-width="1.7" stroke-linecap="round"/><path d="M11 7.2l9.8-2.1v4.1L11 11.3V7.2Z" fill="none" stroke="#393A86" stroke-width="1.7" stroke-linejoin="round"/><ellipse cx="8.6" cy="22.2" rx="3.9" ry="2.8" transform="rotate(-18 8.6 22.2)" fill="#D4AC5F"/><ellipse cx="18.4" cy="19.2" rx="3.9" ry="2.8" transform="rotate(-18 18.4 19.2)" fill="#393A86"/></svg>`;
}
function renderGames(){
  const menu=$('#gamesMenu'), grid=$('#gamesGrid');
  if(!menu||!grid) return;
  const qne=getQuinaNotaSettings();
  const eab=getEscacsSettings();
  const cards=[];
  if(qne.active){
    const points=state.authenticated?Number(state.profile?.quina_nota_points_total||0):null;
    const marker=state.authenticated?`<span class="game-points-bubble">${esc(`TENS ${points} ${points===1?'PUNT':'PUNTS'}`)}</span>`:'';
    const qneDescription=qne.description.replace(/^(?:\s*\[\s*REPTE\s+DIARI\s*\]\s*)+/i,'').trim();
    const qneIcon=GAME_CARD_ART.QUINA_NOTA_ES.icon; // Card fixa: evita la icona antiga i opaca guardada a Supabase.
    const icon=`<span class="game-launch-icon game-launch-image"><img src="${esc(qneIcon)}" alt="" /></span>`;
    const title=qne.titleImage
      ? `<img class="game-launch-title-image" src="${esc(qne.titleImage)}" alt="${esc(qne.visibleName)}" />`
      : `<strong>${esc(qne.visibleName)}</strong>`;
    cards.push(`<button class="game-launch-card game-launch-card--bg" type="button" data-open-minigame="QUINA_NOTA_ES" style="--game-card-bg:url('${esc(GAME_CARD_ART.QUINA_NOTA_ES.bg)}')">${icon}<span class="game-launch-copy">${title}<span class="game-launch-textbox"><small class="game-launch-eyebrow">[ REPTE DIARI ]</small><small class="preserve-lines">${esc(qneDescription)}</small></span>${marker}</span></button>`);
  }
  if(eab.active){
    const eabIcon=eab.icon||GAME_CARD_ART.ESCACS_A_BANDA.icon;
    const eabTitle=eab.titleImage
      ? `<img class="game-launch-title-image" src="${esc(eab.titleImage)}" alt="${esc(eab.visibleName)}" />`
      : `<strong>${esc(eab.visibleName)}</strong>`;
    cards.push(`<button class="game-launch-card game-launch-card--bg" type="button" data-open-minigame="ESCACS_A_BANDA" style="--game-card-bg:url('${esc(GAME_CARD_ART.ESCACS_A_BANDA.bg)}')"><span class="game-launch-icon game-launch-image"><img src="${esc(eabIcon)}" alt="" /></span><span class="game-launch-copy">${eabTitle}<span class="game-launch-textbox"><small class="preserve-lines">${esc(eab.description)}</small></span></span></button>`);
  }
  grid.innerHTML=cards.join('')||'<div class="panel games-empty"><span class="eyebrow">MINIJOCS</span><p>Ara mateix no hi ha cap minijoc actiu.</p></div>';
  for(const [gameId,settings] of [['QUINA_NOTA_ES',qne],['ESCACS_A_BANDA',eab]]){
    const titleImage=grid.querySelector(`[data-open-minigame="${gameId}"] .game-launch-title-image`);
    titleImage?.addEventListener('error',()=>{const strong=document.createElement('strong');strong.textContent=settings.visibleName;titleImage.replaceWith(strong);},{once:true});
  }
  const qneCard=grid.querySelector('[data-open-minigame="QUINA_NOTA_ES"]');
  const qneIconImage=qneCard?.querySelector('.game-launch-icon.game-launch-image img');
  qneIconImage?.addEventListener('error',()=>{qneIconImage.src=GAME_CARD_ART.QUINA_NOTA_ES.icon;},{once:true});
  const eabCard=grid.querySelector('[data-open-minigame="ESCACS_A_BANDA"]');
  const eabIconImage=eabCard?.querySelector('.game-launch-icon.game-launch-image img');
  eabIconImage?.addEventListener('error',()=>{eabIconImage.src=GAME_CARD_ART.ESCACS_A_BANDA.icon;},{once:true});
  qneCard?.addEventListener('click',openQuinaNotaGame);
  eabCard?.addEventListener('click',openEscacsGame);
}

function sendToOpenMinigame(payload){
  const frame=$('#gamePlayerFrame');
  if(!state.minigameOpen||!frame?.contentWindow) return;
  try{frame.contentWindow.postMessage(payload,'*');}catch(_error){}
}
const QUINA_NOTA_AUDIO_URLS=[
  'assets/AUDIO/QNE_intro.mp3',
  'assets/AUDIO/QNE_BGmusic.mp3',
  'assets/AUDIO/QNE_correcte.mp3',
  'assets/AUDIO/QNE_error.mp3'
];
function warmQuinaNotaAudio(){
  QUINA_NOTA_AUDIO_URLS.forEach(src=>{
    try{fetch(src,{cache:'force-cache'}).catch(()=>{});}catch(_error){}
  });
}
let quinaNotaDailyPrefetch=null;
let quinaNotaDailyPrefetchAt=0;
let quinaNotaDailyPrefetchUser='';
function prefetchQuinaNotaDaily({force=false}={}){
  const userKey=state.authenticated?String(state.session?.user?.id||'registered'):'guest';
  const fresh=quinaNotaDailyPrefetch && quinaNotaDailyPrefetchUser===userKey && (Date.now()-quinaNotaDailyPrefetchAt)<120000;
  if(fresh&&!force) return quinaNotaDailyPrefetch;
  quinaNotaDailyPrefetchUser=userKey;
  quinaNotaDailyPrefetchAt=Date.now();

  // v0.67 · Un minijoc MAI queda bloquejat perquè una consulta privada falli.
  // Per a USER registrat intentem primer l'estat privat (punts + intent del dia).
  // Si falla, recuperem almenys el repte públic del mateix dia. Si fins i tot
  // això falla, l'iframe disposa del seu mode standalone com a últim salvavides.
  quinaNotaDailyPrefetch=(async()=>{
    if(!state.authenticated){
      try{return {daily:await BandaSupabase.getQuinaNotaPublicChallenge(),error:null,degraded:false,serverChallenge:true};}
      catch(error){return {daily:null,error,degraded:true,serverChallenge:false};}
    }
    try{return {daily:await BandaSupabase.getQuinaNotaState(),error:null,degraded:false,serverChallenge:true};}
    catch(privateError){
      console.warn('QUINA NOTA · estat privat no disponible; activant fallback públic',privateError);
      try{
        const daily=await BandaSupabase.getQuinaNotaPublicChallenge();
        return {daily,error:privateError,degraded:true,serverChallenge:true};
      }catch(publicError){
        console.warn('QUINA NOTA · repte públic no disponible; activant fallback standalone',publicError);
        return {daily:null,error:publicError,degraded:true,serverChallenge:false};
      }
    }
  })();
  return quinaNotaDailyPrefetch;
}
function invalidateQuinaNotaPrefetch(){
  quinaNotaDailyPrefetch=null;
  quinaNotaDailyPrefetchAt=0;
}
function openEscacsGame(){
  if(!getEscacsSettings().active || state.minigameOpen) return;
  const menu=$('#gamesMenu'), panel=$('#gamePlayerPanel'), frame=$('#gamePlayerFrame');
  if(!menu||!panel||!frame) return;
  const player=audio();
  state.minigameWasPlaying=!!(player && !player.paused && state.currentTrack>=0);
  if(state.minigameWasPlaying){try{player.pause();}catch(_error){}}
  state.minigameOpen=true;
  state.minigameId='ESCACS_A_BANDA';
  document.body.classList.add('minigame-fullscreen-open');
  menu.hidden=true;panel.hidden=false;
  frame.onload=()=>{sendToOpenMinigame({type:'BANDA_DE_LA_CALA_MINIGAME_INIT',game:'ESCACS_A_BANDA',muted:state.globalMuted});};
  frame.src=`app/minigames/escacs-a-banda/index.html?v=20&ts=${Date.now()}`;
  window.scrollTo({top:0,behavior:'smooth'});
}
async function openQuinaNotaGame(){
  if(!getQuinaNotaSettings().active) return;
  const menu=$('#gamesMenu'), panel=$('#gamePlayerPanel'), frame=$('#gamePlayerFrame');
  if(!menu||!panel||!frame) return;
  const player=audio();
  state.minigameWasPlaying=!!(player && !player.paused && state.currentTrack>=0);
  if(state.minigameWasPlaying){ try{player.pause();}catch(_error){} }
  state.minigameOpen=true;
  state.minigameId='QUINA_NOTA_ES';
  document.body.classList.add('minigame-fullscreen-open');
  menu.hidden=true; panel.hidden=false;

  // v0.59 · Comencem a escalfar àudio i repte en el mateix gest del USER.
  // Així iframe, MP3 i dades carreguen en paral·lel i el joc no espera una cadena seqüencial.
  warmQuinaNotaAudio();
  const dailyPromise=prefetchQuinaNotaDaily();

  frame.onload=async()=>{
    // v0.67 · Fail-safe: el joc s'inicialitza SEMPRE. Un error de xarxa/RPC no
    // deixa mai una pantalla buida ni el missatge antic de Supabase v0.52.
    let dailyResult={daily:null,error:null,degraded:true,serverChallenge:false};
    try{ dailyResult=await dailyPromise; }catch(error){ dailyResult={daily:null,error,degraded:true,serverChallenge:false}; }
    const daily=dailyResult?.daily||null;
    const settings=getQuinaNotaSettings();
    sendToOpenMinigame({
      type:'BANDA_DE_LA_CALA_MINIGAME_INIT', game:'QUINA_NOTA_ES', registered:state.authenticated,
      user:state.authenticated?{id:state.session?.user?.id||'',name:currentUserDisplayName(),role:state.profile?.role||''}:null,
      pointsTotal:state.authenticated?Number(daily?.pointsTotal ?? state.profile?.quina_nota_points_total ?? 0):0,
      dailyState:daily||{}, settings, muted:state.globalMuted,
      degradedMode:!!dailyResult?.degraded,
      scoreSyncSafe:!!dailyResult?.serverChallenge
    });
  };
  frame.src=`app/minigames/quina-nota-es/app.html?v=0.95&ts=${Date.now()}`;
  window.scrollTo({top:0,behavior:'smooth'});
}
function closeOpenMinigame({resumePlayer=true}={}){
  if(!state.minigameOpen) return;
  const menu=$('#gamesMenu'), panel=$('#gamePlayerPanel'), frame=$('#gamePlayerFrame');
  sendToOpenMinigame({type:'BANDA_DE_LA_CALA_MINIGAME_STOP',game:state.minigameId||'QUINA_NOTA_ES'});
  state.minigameOpen=false;
  state.minigameId=null;
  document.body.classList.remove('minigame-fullscreen-open');
  if(menu) menu.hidden=false;
  if(panel) panel.hidden=true;
  if(frame){ frame.onload=null; setTimeout(()=>{ if(!state.minigameOpen) frame.src='about:blank'; },40); }
  if(resumePlayer && state.minigameWasPlaying){
    const player=audio();
    if(player && state.currentTrack>=0){ const promise=player.play(); promise?.catch?.(()=>{}); }
  }
  state.minigameWasPlaying=false;
  renderGames();
}
function bindMinigameBridge(){
  window.addEventListener('message',async event=>{
    const frame=$('#gamePlayerFrame');
    if(!frame?.contentWindow || event.source!==frame.contentWindow) return;
    const data=event.data||{};
    if(!state.minigameOpen) return;
    // ESCACS A BANDA v19 utilitza BANDA_MINIGAME_CLOSE.
    if(state.minigameId==='ESCACS_A_BANDA' && data.type==='BANDA_MINIGAME_CLOSE' && data.game==='escacs-a-banda'){
      closeOpenMinigame({resumePlayer:true});
      return;
    }
    if(data.game!==state.minigameId) return;
    if(data.type==='BANDA_DE_LA_CALA_MINIGAME_EXIT'){
      closeOpenMinigame({resumePlayer:true});
      return;
    }
    if(data.type==='BANDA_DE_LA_CALA_MINIGAME_RESULT' && state.minigameId==='QUINA_NOTA_ES'){
      if(!state.authenticated) return;
      try{
        const result=await BandaSupabase.submitQuinaNotaAnswer(data.answer);
        invalidateQuinaNotaPrefetch();
        try{state.profile=await BandaSupabase.getMyProfile();}catch(_error){}
        renderUserSection(); renderHome(); renderNavigation(); renderGames();
        sendToOpenMinigame({type:'BANDA_DE_LA_CALA_MINIGAME_RESULT_CONFIRMED',game:'QUINA_NOTA_ES',result});
      }catch(error){
        console.error('QUINA NOTA result',error);
        sendToOpenMinigame({type:'BANDA_DE_LA_CALA_MINIGAME_RESULT_ERROR',game:'QUINA_NOTA_ES',message:'No s’ha pogut desar el resultat. Torna-ho a provar.'});
      }
    }
  });
}

const HOME_CARD_COPY_DEFAULTS={
  calendar:{title:'CALENDARI',text:'Assajos, actuacions i agenda de la banda.'},
  history:{title:'HISTÒRIC',text:'Cronologia visual de la història de la banda.'},
  playlist:{title:'PLAYER',text:'Reproductor de pistes i repertori d’àudio.'},
  games:{title:'MINIJOCS',authenticatedText:'Jocs i reptes musicals de la banda.',guestText:'Jocs musicals oberts a tothom. Inicia sessió per guardar punts.',inactiveText:'Minijocs temporalment inactius.'},
  user:{guestTitle:'USUARI',authenticatedText:'Perfil i dades del teu compte.',guestText:'Accés privat per als músics de la banda.'}
};
function getHomeCardCopy(){
  const raw=state.content?.settings?.homeCards||{};
  const clean=(value,fallback)=>typeof value==='string'&&value.trim()?value.trim():fallback;
  return {
    calendar:{title:clean(raw.calendar?.title,HOME_CARD_COPY_DEFAULTS.calendar.title),text:clean(raw.calendar?.text,HOME_CARD_COPY_DEFAULTS.calendar.text)},
    history:{title:clean(raw.history?.title,HOME_CARD_COPY_DEFAULTS.history.title),text:clean(raw.history?.text,HOME_CARD_COPY_DEFAULTS.history.text)},
    playlist:{title:clean(raw.playlist?.title,HOME_CARD_COPY_DEFAULTS.playlist.title),text:clean(raw.playlist?.text,HOME_CARD_COPY_DEFAULTS.playlist.text)},
    games:{title:clean(raw.games?.title,HOME_CARD_COPY_DEFAULTS.games.title),authenticatedText:clean(raw.games?.authenticatedText,HOME_CARD_COPY_DEFAULTS.games.authenticatedText),guestText:clean(raw.games?.guestText,HOME_CARD_COPY_DEFAULTS.games.guestText),inactiveText:clean(raw.games?.inactiveText,HOME_CARD_COPY_DEFAULTS.games.inactiveText)},
    user:{guestTitle:clean(raw.user?.guestTitle,HOME_CARD_COPY_DEFAULTS.user.guestTitle),authenticatedText:clean(raw.user?.authenticatedText,HOME_CARD_COPY_DEFAULTS.user.authenticatedText),guestText:clean(raw.user?.guestText,HOME_CARD_COPY_DEFAULTS.user.guestText)}
  };
}
function publicConcertMoment(event){
  const date=String(event?.date||'').trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time=String(event?.time||'').trim();
  const hasTime=/^\d{1,2}:\d{2}$/.test(time);
  const moment=new Date(`${date}T${hasTime?time:'23:59:59.999'}`);
  return Number.isFinite(moment.getTime())?moment:null;
}
function getNextPublicConcert(){
  const now=new Date();
  return [...(state.content.events||[])]
    .filter(event=>String(event?.type||'').toUpperCase()==='CONCERT')
    .map(event=>({event,moment:publicConcertMoment(event)}))
    .filter(row=>row.moment && row.moment.getTime()>=now.getTime())
    .sort((a,b)=>a.moment-b.moment)[0]?.event||null;
}
function publicConcertCardMarkup(){
  const event=getNextPublicConcert();
  if(!event){
    return `<article class="home-card home-concert-card is-empty"><span class="big-icon">${iconSvg('calendar')}</span><div><h4>PROPER CONCERT</h4><p>Encara no hi ha cap concert programat.</p></div></article>`;
  }
  const moment=publicConcertMoment(event);
  const dateLabel=moment?new Intl.DateTimeFormat('ca-ES',{day:'2-digit',month:'2-digit',year:'numeric'}).format(moment):String(event.date||'');
  const details=[dateLabel,event.time,event.place].filter(Boolean).join(' · ');
  const place=String(event.place||'').trim();
  return `<article class="home-card home-concert-card"><span class="big-icon">${iconSvg('calendar')}</span><div><h4 class="home-concert-heading">PROPER CONCERT</h4><p class="home-concert-title">${esc(String(event.title||'').toUpperCase())}</p><p class="home-concert-datetime">${esc([dateLabel,event.time].filter(Boolean).join(' · '))}</p><p class="home-concert-place">${esc(place)}</p></div></article>`;
}
function renderHome(){
  const welcome=$('#homeWelcomeEyebrow');
  if(welcome) welcome.textContent=state.authenticated ? (currentUserGender()==='other' ? `Hola! ${currentUserDisplayName()}` : `${currentWelcomeLabel()} ${currentUserDisplayName()}`) : 'BENVINGUT/DA';
  const copy=getHomeCardCopy();
  const gamesActive=getQuinaNotaSettings().active || getEscacsSettings().active;
  const cards = state.authenticated ? [
    { id:'calendar', icon:'calendar', title:copy.calendar.title, text:copy.calendar.text, status:'ACTIU' },
    { id:'history', icon:'history', title:copy.history.title, text:copy.history.text, status:'ACTIU' },
    { id:'playlist', icon:'playlist', title:copy.playlist.title, text:copy.playlist.text, status:'ACTIU' },
    { id:'games', icon:'games', title:copy.games.title, text:gamesActive?copy.games.authenticatedText:copy.games.inactiveText, status:gamesActive?'ACTIU':'INACTIU' },
    { id:'user', icon:'user', title:currentUserDisplayName(), text:copy.user.authenticatedText, status:'ACTIU' }
  ] : [
    { customMarkup:publicConcertCardMarkup() },
    { id:'history', icon:'history', title:copy.history.title, text:copy.history.text, status:'ACTIU' },
    { id:'playlist', icon:'playlist', title:copy.playlist.title, text:copy.playlist.text, status:'ACTIU' },
    { id:'games', icon:'games', title:copy.games.title, text:gamesActive?copy.games.guestText:copy.games.inactiveText, status:gamesActive?'ACTIU':'INACTIU' },
    { id:'user', icon:'user', title:copy.user.guestTitle, text:copy.user.guestText, status:'' }
  ];
  const homeGrid=$('#homeGrid');
  homeGrid.classList.toggle('five-cards', cards.length===5);
  homeGrid.innerHTML = cards.map(card => card.customMarkup || `<button class="home-card" data-open="${esc(card.id)}">
    <span class="big-icon">${iconSvg(card.icon)}</span>
    <div>${card.status && card.status!=='ACTIU'?`<span class="status-pill">${esc(card.status)}</span>`:''}<h4>${esc(card.title)}</h4><p class="preserve-lines">${esc(card.text)}</p></div>
  </button>`).join('');
  $$('#homeGrid [data-open]').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.open, true)));
  syncPlayerEqualizers();
}


function renderStandaloneSectionIcons(){
  $$('[data-section-icon]').forEach(el => { el.innerHTML = iconSvg(el.dataset.sectionIcon); });
  syncPlayerEqualizers();
}

function updateHeader(id){
  const item = navItems.find(n => n.id === id) || navItems[0];
  $('#sectionEyebrow').textContent = item.eyebrow;
  $('#sectionTitle').textContent = item.title;
  $('#sectionTitleIcon').innerHTML = iconSvg(item.icon);
  const isHome = id === 'home';
  $('#backBtn').classList.toggle('is-hidden', isHome);
  $('#backBtn').setAttribute('aria-hidden', isHome ? 'true' : 'false');
  $('#backBtn').tabIndex = isHome ? -1 : 0;
  $('#homeHeaderIcon')?.classList.toggle('is-hidden', !isHome);
  syncPlayerEqualizers();
}

function animateViewEntrance(id){
  const view=document.querySelector(`#view-${id}`);
  if(!view || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const selectors={
    home:['.hero-panel','.app-install-card','.home-card','.home-social-links a','.home-credits'],
    calendar:['.calendar-layout > .panel','.calendar-day','.event-card'],
    history:['.history-intro','.history-period','.history-period:not(.is-collapsed) .history-item'],
    playlist:['.playlist-layout > .panel','.track-row','.player-card .record-art','.player-card > .eyebrow','.player-card > h3','.player-card > p','.player-controls','.playback-modes','.progress-row'],
    games:['.games-intro','.game-launch-card','.game-player-panel'],
    user:['.user-auth-card','.user-auth-card > *','.user-profile-head','.temporary-password-notice','.user-settings-box','.user-logout-btn']
  };
  const nodes=[];
  (selectors[id]||[':scope > *']).forEach(selector=>{
    view.querySelectorAll(selector).forEach(el=>{ if(!nodes.includes(el) && el.offsetParent!==null) nodes.push(el); });
  });
  nodes.forEach((el,index)=>{
    el.classList.remove('piece-entering');
    const delayIndex=id==='calendar'?index:Math.min(index,14);
    el.style.setProperty('--piece-enter-delay',`${delayIndex*42}ms`);
    void el.offsetWidth;
    el.classList.add('piece-entering');
    el.addEventListener('animationend',()=>{
      el.classList.remove('piece-entering');
      el.style.removeProperty('--piece-enter-delay');
    },{once:true});
  });
}

function switchView(id, remember = true){
  if(id!=='history')stopHistoryTour();
  if(window.BandaTuner?.isOpen?.()) window.BandaTuner.close();
  if(window.BandaMetronome?.isOpen?.()) window.BandaMetronome.close();
  if(id!=='playlist' && isPlayerFullscreenActive()) closePlayerFullscreen();
  if(state.minigameOpen && id!=='games') closeOpenMinigame({resumePlayer:true});
  const target=navItems.find(item=>item.id===id);
  if(!target) id='home';
  else if(!target.public && !state.authenticated) id='user';
  // v0.48: qualsevol accés explícit a HISTÒRIC torna sempre a l'arrel de la secció.
  // Això evita quedar-se dins HEMEROTECA quan el USER torna a prémer HISTÒRIC.
  if(id==='games'){ warmQuinaNotaAudio(); prefetchQuinaNotaDaily(); }
  if(id==='history'){
    if(historyTour)stopHistoryTour();
    const historyMain=$('#historyMainContent');
    const hemerotecaPanel=$('#hemerotecaPanel');
    const musicPanel=$('#musicArchivePanel');
    if(historyMain) historyMain.hidden=false;
    if(hemerotecaPanel) hemerotecaPanel.hidden=true;
    if(musicPanel) musicPanel.hidden=true;
    state.hemerotecaType='cartells';
    // Cada entrada a HISTÒRIC comença amb tots els períodes plegats,
    // excepte el de la fotografia que estigui actualment ampliada.
    const periods=getHistoricPeriods();
    state.collapsedPeriods=new Set(periods.map(period=>period.id));
    const viewer=$('#historyImageModal');
    if(viewer && !viewer.hidden && viewer.classList.contains('history-only')){
      const current=state.historyViewer.items?.[state.historyViewer.index];
      if(current?.periodId) state.collapsedPeriods.delete(current.periodId);
    }
    renderHistory();
  }
  if(id === state.currentView){ updateHeader(id); window.scrollTo({top:0,behavior:'smooth'}); requestAnimationFrame(()=>animateViewEntrance(id)); syncPlayerVisualCarousel(); return; }
  if(remember && state.currentView) state.viewHistory.push(state.currentView);
  state.currentView = id;
  $$('.view').forEach(view => view.classList.toggle('active', view.dataset.view === id));
  $$('[data-nav]').forEach(btn => btn.classList.toggle('active', btn.dataset.nav === id));
  updateHeader(id);
  window.scrollTo({top:0, behavior:'smooth'});
  requestAnimationFrame(()=>animateViewEntrance(id));
  syncPlayerVisualCarousel();
}

function goBack(){
  const previous = state.viewHistory.pop() || 'home';
  switchView(previous, false);
}

function showApp(){
  $('#startScreen').classList.remove('active');
  $('#introScreen').classList.remove('active');
  $('#appShell').hidden = false;
  updateHeader(state.currentView);
  requestAnimationFrame(()=>animateViewEntrance(state.currentView));
  requestAnimationFrame(()=>maybeLaunchOnboardingAfterIntro());
}

function startIntro(){
  const startScreen = $('#startScreen');
  const introScreen = $('#introScreen');
  const video = $('#introVideo');
  const introAudio = $('#introAudio');

  if(startScreen){
    startScreen.classList.remove('active');
    startScreen.style.display = 'none';
    startScreen.setAttribute('aria-hidden','true');
  }
  if(introScreen){
    introScreen.style.background = '#fff';
    introScreen.classList.add('active');
  }

  let finished = false;
  const finish = () => {
    if(finished) return;
    finished = true;
    showApp();
    // El vídeo queda fuera de pantalla; el himno NO se detiene y continúa en HOME hasta terminar.
  };

  if(introScreen) introScreen.onclick = finish;
  const fallbackTimer = setTimeout(finish, Math.max(3500, CFG.introFallbackMs || 6000));

  if(introAudio){
    introAudio.src = CFG.introAudio || 'assets/AUDIO/introhimne.mp3';
    introAudio.currentTime = 0;
    introAudio.play().catch(() => {});
  }

  if(video){
    video.src = CFG.introVideo || 'assets/intro.webm';
    video.addEventListener('canplay', () => video.classList.add('is-ready'), { once:true });
    video.addEventListener('ended', () => { clearTimeout(fallbackTimer); finish(); }, { once:true });
    video.addEventListener('error', () => { clearTimeout(fallbackTimer); video.classList.remove('is-ready'); finish(); }, { once:true });
    video.play().catch(() => { clearTimeout(fallbackTimer); finish(); });
  }
}

function isoDate(year, month, day){
  return `${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}

function calendarEventHasPassed(event, now=new Date()){
  const date=String(event?.date||'').trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time=String(event?.time||'').trim();
  const hasTime=/^\d{1,2}:\d{2}$/.test(time);
  const eventMoment=new Date(`${date}T${hasTime?time:'23:59:59.999'}`);
  return Number.isFinite(eventMoment.getTime()) && eventMoment.getTime()<now.getTime();
}

function renderCalendar(){
  const events = getEvents();
  const year = state.calendarDate.getFullYear();
  const month = state.calendarDate.getMonth();
  $('#calendarMonthLabel').textContent = new Intl.DateTimeFormat('ca-ES',{month:'long',year:'numeric'}).format(new Date(year,month,1)).replace(/^./,char=>char.toUpperCase());
  const first = new Date(year,month,1);
  const startIndex = (first.getDay()+6)%7;
  const daysInMonth = new Date(year,month+1,0).getDate();
  const prevMonthDays = new Date(year,month,0).getDate();
  const today = new Date();
  const cells = [];
  for(let i=0;i<42;i++){
    let day, cellMonth = month, cellYear = year, outside = false;
    if(i < startIndex){ day = prevMonthDays-startIndex+i+1; cellMonth=month-1; outside=true; }
    else if(i >= startIndex+daysInMonth){ day=i-(startIndex+daysInMonth)+1; cellMonth=month+1; outside=true; }
    else day=i-startIndex+1;
    if(cellMonth<0){cellMonth=11;cellYear--;}
    if(cellMonth>11){cellMonth=0;cellYear++;}
    const key = isoDate(cellYear,cellMonth,day);
    const dayEvents = events.filter(event => event.date === key).sort((a,b)=>{
      const ta=/^\d{1,2}:\d{2}$/.test(String(a?.time||''))?String(a.time).padStart(5,'0'):'99:99';
      const tb=/^\d{1,2}:\d{2}$/.test(String(b?.time||''))?String(b.time).padStart(5,'0'):'99:99';
      return ta.localeCompare(tb,'ca') || String(a?.title||'').localeCompare(String(b?.title||''),'ca');
    });
    const has = dayEvents.length > 0;
    // v0.82 · Una fila per color/tipus visual. Si hi ha diverses activitats del mateix
    // tipus, la fila es divideix en diversos segments perquè d'un cop d'ull es vegi
    // quantes n'hi ha sense augmentar l'alçada de la casella.
    const activityGroups=new Map();
    dayEvents.forEach(event=>{
      const type=String(event.type||'').toUpperCase();
      const kind=['CONCERT','ACTUACIÓ'].includes(type)?'featured':(type==='ALTRES'?'other':'rehearsal');
      const label=type||'ACTIVITAT';
      if(!activityGroups.has(kind)) activityGroups.set(kind,{kind,label,events:[]});
      activityGroups.get(kind).events.push({event,past:calendarEventHasPassed(event,today)});
    });
    const activityBars=[...activityGroups.values()].map(group=>{
      const segments=group.events.map(item=>`<span class="calendar-activity-segment${item.past?' is-past':''}"></span>`).join('');
      const times=group.events.map(item=>item.event.time).filter(Boolean).join(' · ');
      const title=`${group.label}${group.events.length>1?` · ${group.events.length} activitats`:''}${times?` · ${times}`:''}`;
      return `<span class="calendar-activity-row activity-${group.kind}" title="${esc(title)}" aria-hidden="true">${segments}</span>`;
    }).join('');
    const activities=has?`<span class="calendar-activity-stack">${activityBars}</span>`:'';
    const isToday = key === isoDate(today.getFullYear(),today.getMonth(),today.getDate());
    const selected = key === state.selectedDate;
    cells.push(`<button class="calendar-day ${outside?'outside':''} ${has?'has-event':''} ${isToday?'today':''} ${selected?'selected':''}" data-date="${key}" aria-label="${key}${has?` · ${dayEvents.length} activitat${dayEvents.length===1?'':'s'}`:''}"><span class="day-number">${day}</span>${activities}</button>`);
  }
  $('#calendarGrid').innerHTML = cells.join('');
  $$('#calendarGrid [data-date]').forEach(btn => btn.addEventListener('click', () => selectDate(btn.dataset.date)));
}

function selectDate(date){
  state.selectedDate = date;
  renderCalendar();
  const parsed = new Date(date+'T12:00:00');
  $('#selectedDateTitle').textContent = new Intl.DateTimeFormat('ca-ES',{weekday:'long',day:'numeric',month:'long'}).format(parsed).replace(/^./,char=>char.toUpperCase());
  const list = getEvents().filter(event => event.date === date).sort((a,b)=>{
    const ta=/^\d{1,2}:\d{2}$/.test(String(a?.time||''))?String(a.time).padStart(5,'0'):'99:99';
    const tb=/^\d{1,2}:\d{2}$/.test(String(b?.time||''))?String(b.time).padStart(5,'0'):'99:99';
    return ta.localeCompare(tb,'ca') || String(a?.title||'').localeCompare(String(b?.title||''),'ca');
  });
  $('#eventList').innerHTML = list.length ? list.map(event => {
    const dresscodeAllowed=['CONCERT','ACTUACIÓ'].includes(String(event.type||'').toUpperCase());
    const dresscode=dresscodeAllowed?(state.content.dresscodes||[]).find(item=>item.id===event.dresscodeId):null;
    const type=String(event.type||'').toUpperCase();
    const eventKind=['CONCERT','ACTUACIÓ'].includes(type)?'featured':(type==='ALTRES'?'other':'rehearsal');
    const isPast=calendarEventHasPassed(event,new Date());
    return `<article data-event-id="${esc(String(event.id||''))}" class="event-card event-kind-${eventKind}${isPast?' is-past':''}"><span class="event-type">${esc(event.type)}</span><h4>${esc(String(event.title||'').toUpperCase())}</h4>${event.time?`<p class="event-meta-line">${eventMetaIcon('time')}<span>${esc(event.time)}</span></p>`:''}${event.place?`<p class="event-meta-line">${eventMetaIcon('place')}<span>${esc(event.place)}</span></p>`:''}${event.notes?`<p class="preserve-lines">${esc(event.notes)}</p>`:''}${dresscode?`<button class="dresscode-btn" data-dresscode="${esc(dresscode.id)}">${dresscodeClothesIcon()}<span>VEURE DRESSCODE</span></button>`:''}</article>`;
  }).join('') : '<p class="empty-copy">No hi ha cap activitat prevista per aquest dia.</p>';
  $$('[data-dresscode]').forEach(btn=>btn.addEventListener('click',()=>openDresscode(btn.dataset.dresscode)));
}


function getHistoricPeriods(){
  return Array.isArray(CFG.historicPeriods) ? CFG.historicPeriods : [];
}

function getHistoricItems(){
  return [...(state.content.historicItems || [])].sort((a,b)=>{
    const ya=Number(a.year)||0, yb=Number(b.year)||0;
    if(ya!==yb) return yb-ya;
    return String(b.title||'').localeCompare(String(a.title||''),'ca');
  });
}

// v0.152 · Fotografies fixes dels directors (independents de contingut editable).
const HISTORY_DIRECTOR_PORTRAITS = {
  '1980-1982-arques':'assets/historic/directors/01_arques.jpg',
  '1982-1986-cloquell':'assets/historic/directors/02_cloquell.jpg',
  '1986-1990-ramis':'assets/historic/directors/03_ramis.jpg',
  '1990-1999-castells-1':'assets/historic/directors/04_alex1.jpg',
  '2000-bono':'assets/historic/directors/05_pere.jpg',
  '2001-2004-castells-2':'assets/historic/directors/06_alex2.jpg',
  '2005-2011-chorda':'assets/historic/directors/07_chorda.jpg',
  '2012-current-cabello':'assets/historic/directors/08_cabello.jpg',
};

function historyPeriodItems(periodId){
  return getHistoricItems().filter(item=>item.periodId===periodId);
}
function historyPeriodPhotoCount(periodId){
  return historyPeriodItems(periodId).reduce((total,item)=>total+getHistoricImages(item).length,0);
}
// v1.169 · Compatibilitat FONT: respecta la font introduïda manualment.
// En absència de FONT, recupera el remitent de cada fotografia (imageSubmitters)
// o el camp antic submittedByName, sense modificar el contingut a Supabase.
function historicPhotoSource(item, src=null){
  const manual=String(item?.authorSource||'').trim();
  if(manual) return manual;
  const photos=getHistoricImages(item);
  const submitters=Array.isArray(item?.imageSubmitters)?item.imageSubmitters:[];
  const defaultName=String(item?.submittedByName||'').trim();
  if(src!==null){
    const index=photos.indexOf(src);
    const photoName=index>=0?String(submitters[index]?.name||'').trim():'';
    return photoName||defaultName;
  }
  const names=[...new Set(photos.map((_,index)=>String(submitters[index]?.name||defaultName).trim()).filter(Boolean))];
  return names.join(' · ')||defaultName;
}

function historyMediaMarkup(periodId){
  const items=getHistoricItems();
  const periodItems=items.filter(item=>item.periodId===periodId);
  if(!periodItems.length) return `<div class="history-period-empty">Encara no hi ha fotografies en aquest període.</div>`;
  const mobile=!!window.matchMedia?.('(max-width: 780px)').matches;
  const mediaMarkup=(item,src,viewerIndex,extraClass,label,extra='')=>{
    const img=`<img loading="lazy" decoding="async" src="${esc(src)}" alt="${esc(item.title || `Fotografia de ${item.year}`)}" />${extra}`;
    return `<button class="history-image-button ${extraClass}" type="button" data-history-image-id="${esc(item.id)}" data-history-image-index="${viewerIndex}" aria-label="${esc(label)}">${img}</button>`;
  };
  return periodItems.map(item=>{
    const side=(Math.max(0,items.findIndex(entry=>entry.id===item.id)) % 2===0)?'left':'right';
    const title=item.title ? `<h4>${esc(item.title)}</h4>` : '';
    const desc=item.description ? `<p class="preserve-lines">${esc(item.description)}</p>` : '';
    const images=getHistoricImages(item);
    const source=historicPhotoSource(item);
    const featured=item.featuredImageSrc||images[0]||'';
    const viewerSources=featured?[featured,...images.filter(src=>src!==featured)]:images;
    let gallery='';
    if(featured){
      const count=images.length>1?`<span class="history-photo-count">${images.length} FOTOS</span>`:'';
      const hero=mediaMarkup(item,featured,0,'history-image-hero',`Ampliar imatge destacada de ${item.year}`,count);
      const rest=viewerSources.slice(1);
      const strip=rest.length?`<div class="history-media-scroll-area"><div class="history-media-strip" aria-label="Més fotografies">${rest.map((src,index)=>mediaMarkup(item,src,index+1,'history-image-thumb',`Ampliar fotografia ${index+2} de ${item.year}`)).join('')}</div><div class="history-strip-actions" aria-label="Desplaçar miniatures"><button type="button" data-strip-scroll="previous" aria-label="Miniatures anteriors">‹</button><button type="button" data-strip-scroll="next" aria-label="Miniatures següents">›</button></div></div>`:'';
      gallery=`<div class="history-media-showcase ${rest.length?'':'single'}">${hero}${strip}</div>`;
    }
    return `<article class="history-item ${side}"><div class="history-node" aria-hidden="true"></div><div class="history-card">${gallery}<div class="history-card-copy"><div class="history-moment-meta"><span class="history-year">${esc(item.year)}</span>${images.length?`<span class="history-entry-photo-count">${images.length} ${images.length===1?'FOTO':'FOTOS'}</span>`:''}</div>${title}${desc}${source?`<p class="history-photo-source">FONT: ${esc(source)}</p>`:""}</div></div></article>`;
  }).join('');
}
function compactHistoryTimeline(root=document){
  const mobile=window.matchMedia?.('(max-width: 780px)')?.matches;
  root.querySelectorAll?.('.history-period-items').forEach(host=>{
    const items=[...host.children].filter(el=>el.classList?.contains('history-item'));
    items.forEach(item=>item.style.marginTop='');
    if(mobile) return;
    for(let i=1;i<items.length;i++){
      const prev=items[i-1], item=items[i];
      const sameSide=prev.classList.contains('left')===item.classList.contains('left');
      if(sameSide) continue;
      const prevHeight=prev.getBoundingClientRect().height||0;
      const lift=Math.min(128,Math.max(34,Math.round(prevHeight*.30)));
      item.style.marginTop=`-${lift}px`;
    }
  });
}

function bindHistoryImagesWithin(root=document){
  const mobile=!!window.matchMedia?.('(max-width: 780px)').matches;
  root.querySelectorAll?.('[data-history-image-id]').forEach(btn=>{
    if(btn.dataset.historyBound==='1') return;
    btn.dataset.historyBound='1';
    btn.addEventListener('click',()=>openHistoryImage(btn.dataset.historyImageId,Number(btn.dataset.historyImageIndex||0)));
  });
}
// v1.170 · Desplaçament fiable de miniatures en desktop: ratolí, roda,
// trackpad, barra de scroll nativa i teclat; no modifica la galeria mobile.
function bindHistoryThumbnailStrips(root=document){
  root.querySelectorAll?.('.history-media-scroll-area').forEach(area=>{
    const strip=area.querySelector('.history-media-strip');
    if(!strip || strip.dataset.scrollBound==='1')return;
    strip.dataset.scrollBound='1';
    strip.tabIndex=0;
    strip.setAttribute('role','region');
    strip.setAttribute('aria-label','Miniatures: desplaçament horitzontal');
    const previous=area.querySelector('[data-strip-scroll="previous"]');
    const next=area.querySelector('[data-strip-scroll="next"]');
    function update(){
      const mobile=window.matchMedia('(max-width:780px)').matches;
      const max=Math.max(0,strip.scrollWidth-strip.clientWidth);
      const visible=!mobile && max>2;
      if(previous)previous.disabled=!visible || strip.scrollLeft<2;
      if(next)next.disabled=!visible || strip.scrollLeft>=max-2;
      area.classList.toggle('has-horizontal-overflow',visible);
    }
    previous?.addEventListener('click',()=>strip.scrollBy({left:-Math.max(160,strip.clientWidth*.75),behavior:'smooth'}));
    next?.addEventListener('click',()=>strip.scrollBy({left:Math.max(160,strip.clientWidth*.75),behavior:'smooth'}));
    strip.addEventListener('wheel',event=>{
      if(window.matchMedia('(max-width:780px)').matches||event.ctrlKey||event.metaKey)return;
      const max=Math.max(0,strip.scrollWidth-strip.clientWidth);
      if(max<2)return;
      // Roda vertical i trackpad: scroll a la mateixa tira, sense tocar el scrollbar natiu.
      const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;
      const target=Math.min(max,Math.max(0,strip.scrollLeft+delta));
      if(Math.abs(target-strip.scrollLeft)>.5){
        strip.scrollLeft=target;
        event.preventDefault();
      }
    },{passive:false});
    strip.addEventListener('keydown',event=>{
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
      strip.scrollBy({left:event.key==='ArrowRight'?160:-160,behavior:'smooth'});
      event.preventDefault();
    });
    strip.addEventListener('scroll',update,{passive:true});
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(update):null;
    if(observer){observer.observe(strip);area.querySelectorAll('img').forEach(img=>observer.observe(img));}
    area.querySelectorAll('img').forEach(img=>img.addEventListener('load',update,{once:true}));
    requestAnimationFrame(update);
  });
}

function loadHistoryPeriod(periodId){
  const section=$$('.history-period').find(el=>el.dataset.period===periodId);
  const itemsHost=section?.querySelector('.history-period-items');
  if(!itemsHost || itemsHost.dataset.loaded==='1') return;
  itemsHost.insertAdjacentHTML('afterbegin',historyMediaMarkup(periodId));
  itemsHost.dataset.loaded='1';
  bindHistoryImagesWithin(itemsHost);
  bindHistoryThumbnailStrips(itemsHost);
  requestAnimationFrame(()=>compactHistoryTimeline(section));
  itemsHost.querySelectorAll('img').forEach(img=>{if(!img.complete)img.addEventListener('load',()=>compactHistoryTimeline(section),{once:true});});
}
function scrollHistoryPeriodBelowHeader(section){
  if(!section) return;
  const topbar=document.querySelector('.topbar');
  const offset=(topbar?.getBoundingClientRect().height||0)+8;
  const target=Math.max(0,window.scrollY+section.getBoundingClientRect().top-offset);
  window.scrollTo({top:target,behavior:'smooth'});
}
function setHistoryPeriodOpen(periodId,open,{scroll=false,closeOthers=false}={}){
  const section=$$('.history-period').find(el=>el.dataset.period===periodId);
  if(!section) return;
  if(open && closeOthers){
    $$('.history-period').forEach(other=>{
      if(other===section) return;
      const otherId=other.dataset.period;
      state.collapsedPeriods.add(otherId);
      other.classList.add('is-collapsed');
      other.querySelector('[data-toggle-period]')?.setAttribute('aria-expanded','false');
    });
  }
  const head=section.querySelector('[data-toggle-period]');
  if(open){
    state.collapsedPeriods.delete(periodId);
    section.classList.remove('is-collapsed');
    if(head) head.setAttribute('aria-expanded','true');
    loadHistoryPeriod(periodId);
    const host=section.querySelector('.history-period-items');
    requestAnimationFrame(()=>compactHistoryTimeline(section));
    if(host && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      const moments=[...host.querySelectorAll('.history-item,.history-period-empty,.history-next-period')];
      moments.forEach((moment,index)=>moment.animate([{opacity:0,transform:'translateY(-10px)'},{opacity:1,transform:'translateY(0)'}],{duration:300,delay:Math.min(index*45,220),easing:'cubic-bezier(.22,.8,.28,1)',fill:'backwards'}));
    }
    if(scroll) requestAnimationFrame(()=>scrollHistoryPeriodBelowHeader(section));
  }else{
    state.collapsedPeriods.add(periodId);
    section.classList.add('is-collapsed');
    if(head) head.setAttribute('aria-expanded','false');
  }
  try{localStorage.setItem('banda-history-collapsed-v021',JSON.stringify([...state.collapsedPeriods]));}catch(_error){}
}
function toggleHistoryPeriod(periodId){
  const section=$$('.history-period').find(el=>el.dataset.period===periodId);
  if(!section) return;
  const opening=section.classList.contains('is-collapsed');
  const mobile=!!window.matchMedia?.('(max-width: 780px)').matches;
  setHistoryPeriodOpen(periodId,opening,{closeOthers:opening&&mobile});
}
// v1.176 · RECORREGUT HISTÒRIC: cortina blanca de compte enrere (3 s + 1 s fade).
// La baixada de 20 frames succeeix sota la cortina, i la pujada de 3 minuts
// comença exclusivament després que la cortina desaparegui del tot.
const HISTORY_TOUR_DURATION=180000;
const HISTORY_TOUR_INTRO_MS=3000;
const HISTORY_TOUR_FADE_MS=1000;
let historyTour=null;
function makeHistoryTourIntro(){
  document.getElementById('historyTourIntro')?.remove();
  const overlay=document.createElement('div');
  overlay.id='historyTourIntro';
  overlay.className='history-tour-intro';
  overlay.setAttribute('role','status');
  overlay.setAttribute('aria-live','off');
  const content=document.createElement('div');
  content.className='history-tour-intro-content';
  overlay.append(content);
  const messages=[
    ['history-tour-countdown','3'],
    ['history-tour-heading','INICIANT MODE RECORREGUT'],
    ['history-tour-lead','No toquis res i gaudeix del viatge!'],
    ['history-tour-note','Per sortir del Mode Recorregut simplement clica a qualsevol altra secció.'],
    ['history-tour-note','NOTA: La música seguirà en marxa al Player.']
  ];
  messages.forEach(([cls,value],index)=>{
    const el=document.createElement('div');
    el.className='history-tour-typewriter '+cls;
    if(index===0)el.id='historyTourCountdown';
    const span=document.createElement('span');
    span.textContent=value;
    span.style.setProperty('--tour-type-delay',`${index*1000/12}ms`); // 5 frames a 60 fps
    el.append(span);
    content.append(el);
  });
  document.body.append(overlay);
  return overlay;
}
function stopHistoryTour(){
  if(!historyTour)return;
  const tour=historyTour;
  tour.cancelled=true;
  if(tour.frame)cancelAnimationFrame(tour.frame);
  (tour.timers||[]).forEach(clearTimeout);
  tour.overlay?.remove();
  historyTour=null;
  const btn=$('#historyTourBtn');
  if(btn){btn.textContent='ACTIVAR EL MODE RECORREGUT';btn.setAttribute('aria-pressed','false');btn.classList.remove('is-running');}
}
function historyTourBottom(){
  const doc=document.documentElement;
  return Math.max(0,Math.max(doc.scrollHeight,document.body?.scrollHeight||0)-window.innerHeight);
}
function beginHistoryTour(){
  if(historyTour){stopHistoryTour();return;}
  const host=$('#historyTimeline');if(!host)return;
  const overlay=makeHistoryTourIntro(); // Blanc immediat abans de desplegar períodes.
  const tour={cancelled:false,frame:0,step:0,startScroll:window.scrollY,startTime:0,overlay,timers:[]};
  historyTour=tour;
  const schedule=(callback,delay)=>tour.timers.push(setTimeout(()=>{
    if(historyTour===tour&&!tour.cancelled)callback();
  },delay));
  const countdown=overlay.querySelector('#historyTourCountdown span');
  // 3 → 2 → 1 → 0 en 3 segons. Els textos s'escriuen en 15 frames.
  [2,1,0].forEach((n,i)=>schedule(()=>{
    countdown.textContent=String(n);
    countdown.classList.remove('history-tour-tick');
    void countdown.offsetWidth;
    countdown.classList.add('history-tour-tick');
  },(i+1)*750));

  state.collapsedPeriods=new Set();
  renderHistory();
  const btn=$('#historyTourBtn');
  if(btn){btn.textContent='ATURAR EL RECORREGUT';btn.setAttribute('aria-pressed','true');btn.classList.add('is-running');}
  const down=()=>{
    if(historyTour!==tour||tour.cancelled)return;
    tour.step++;
    const t=tour.step/20;
    window.scrollTo({top:tour.startScroll+(historyTourBottom()-tour.startScroll)*t,behavior:'instant'});
    if(tour.step<20){tour.frame=requestAnimationFrame(down);return;}
    // La música s'inicia en arribar a baix, mentre la cortina continua visible.
    const tracks=getTracks();
    if(tracks.length)loadTrack(Math.floor(Math.random()*tracks.length),true);
  };
  tour.frame=requestAnimationFrame(down);

  // Després de 3 segons, blanc → transparent durant 1 segon.
  schedule(()=>overlay.classList.add('is-fading'),HISTORY_TOUR_INTRO_MS);
  schedule(()=>{
    overlay.remove();
    tour.overlay=null;
    tour.startTime=performance.now();
    const up=now=>{
      if(historyTour!==tour||tour.cancelled)return;
      const elapsed=Math.min(1,(now-tour.startTime)/HISTORY_TOUR_DURATION);
      const u=(elapsed-.90)/.10;
      const progress=elapsed<.90 ? elapsed : .90+.10*(u+u*u-u*u*u);
      const view=$('#view-history');
      if(!view?.classList.contains('active')){stopHistoryTour();return;}
      const top=view.getBoundingClientRect().top+window.scrollY;
      const end=Math.max(0,top-((document.querySelector('.topbar')?.offsetHeight||0)+8));
      const bottom=historyTourBottom();
      window.scrollTo({top:Math.max(end,bottom*(1-progress)),behavior:'instant'});
      if(elapsed<1){tour.frame=requestAnimationFrame(up);return;}
      window.scrollTo({top:end,behavior:'instant'});
      stopHistoryTour();
    };
    tour.frame=requestAnimationFrame(up);
  },HISTORY_TOUR_INTRO_MS+HISTORY_TOUR_FADE_MS);
}
function renderHistory(){
  const host=$('#historyTimeline');
  if(!host) return;
  const photoTotal=(state.content.historicItems||[]).reduce((sum,item)=>sum+getHistoricImages(item).length,0);
  const totalBadge=$('#historyTotalPhotos'); if(totalBadge) totalBadge.textContent=`${photoTotal} ${photoTotal===1?'Foto':'Fotos'}`;
  const periods=getHistoricPeriods();
  const toggleAll=$('#historyToggleAllBtn');
  if(toggleAll){
    const anyCollapsed=periods.some(period=>state.collapsedPeriods.has(period.id));
    toggleAll.textContent=anyCollapsed?'DESPLEGAR TOT':'COLAPSAR TOT';
    toggleAll.onclick=()=>{
      const shouldExpand=periods.some(period=>state.collapsedPeriods.has(period.id));
      state.collapsedPeriods=shouldExpand?new Set():new Set(periods.map(period=>period.id));
      try{localStorage.setItem('banda-history-collapsed-v021',JSON.stringify([...state.collapsedPeriods]));}catch(_error){}
      renderHistory();
    };
  }
  if(!periods.length){host.innerHTML='<div class="history-empty panel">No hi ha períodes configurats.</div>';return;}
  const displayPeriods=[...periods].reverse();
  host.innerHTML=displayPeriods.map((period,displayIndex)=>{
    const originalIndex=periods.findIndex(p=>p.id===period.id);
    const collapsed=state.collapsedPeriods.has(period.id);
    const periodColor=period.color||'#393a86';
    const periodText=period.textColor||'#ffffff';
    const initialMedia=collapsed?'':historyMediaMarkup(period.id);
    const isCurrent=period.end==null || /actualitat/i.test(period.years||'');
    const startLabel=period.start ?? String(period.years||'').split(/\s*[-–]\s*/)[0] ?? '';
    const endLabel=period.end ?? 'ARA';
    const sameYear=period.end!=null && String(period.start)===String(period.end);
    const yearsLabel=sameYear ? String(startLabel) : `${startLabel}-${endLabel}`;
    const mobileYearsLabel=sameYear ? String(startLabel) : `${startLabel}-${isCurrent?'ARA':endLabel}`;
    const nextPeriod=displayPeriods[displayIndex+1];
    const nextButton=nextPeriod?`<button class="history-next-period" type="button" data-next-period="${esc(nextPeriod.id)}"><span>SEGÜENT PERÍODE</span><strong>↓</strong></button>`:'';
    const photoCount=historyPeriodPhotoCount(period.id);
    return `<section class="history-period period-tone-${originalIndex+1} ${collapsed?'is-collapsed':''} ${isCurrent?'is-current':''}" data-period="${esc(period.id)}" style="--period-color:${esc(periodColor)};--period-text:${esc(periodText)}"><button class="history-period-head" type="button" data-toggle-period="${esc(period.id)}" aria-expanded="${collapsed?'false':'true'}"><span class="history-period-portrait" aria-hidden="true"><img src="${esc(HISTORY_DIRECTOR_PORTRAITS[period.id]||'')}" alt="" loading="lazy" decoding="async"></span><div class="history-period-inline"><span class="history-period-year history-period-years history-period-years-desktop">${esc(yearsLabel)}</span><span class="history-period-year history-period-years history-period-years-mobile">${esc(mobileYearsLabel)}</span><span class="history-period-director">${esc(String(period.director||'').replace(/\bAlex\s+Castells\b/gi,'Àlex Castells'))}</span>${isCurrent?'<span class="history-current-badge">ACTUAL</span>':''}</div><span class="history-period-photo-total" aria-label="${photoCount} ${photoCount===1?'foto':'fotos'}">${photoCount}</span><span class="history-period-chevron" aria-hidden="true">⌄</span></button><div class="history-period-items" data-loaded="${collapsed?'0':'1'}">${initialMedia}${nextButton}</div></section>`;
  }).join('');
  host.onclick=event=>{
    const toggle=event.target.closest('[data-toggle-period]');
    if(toggle && host.contains(toggle)){event.preventDefault();toggleHistoryPeriod(toggle.dataset.togglePeriod);return;}
    const next=event.target.closest('[data-next-period]');
    if(next && host.contains(next)){event.preventDefault();setHistoryPeriodOpen(next.dataset.nextPeriod,true,{scroll:true,closeOthers:true});}
  };
  bindHistoryImagesWithin(host);
  requestAnimationFrame(()=>compactHistoryTimeline(host));
  host.querySelectorAll('img').forEach(img=>{if(!img.complete)img.addEventListener('load',()=>compactHistoryTimeline(host),{once:true});});
}

window.addEventListener('resize',()=>requestAnimationFrame(()=>compactHistoryTimeline($('#historyTimeline')||document)),{passive:true});

function restoreHistoryCollapsed(){
  state.collapsedPeriods=new Set(getHistoricPeriods().map(period=>period.id));
}

function historyViewerApply(){
  const img=$('#historyImageLarge'), value=$('#historyZoomValue'), out=$('#historyZoomOut'), inn=$('#historyZoomIn');
  if(!img) return;
  const scale=Math.max(1,Math.min(state.historyViewer.scale,state.historyViewer.maxScale||1));
  state.historyViewer.scale=scale;
  if(state.historyViewer.baseWidth) img.style.width=`${Math.round(state.historyViewer.baseWidth*scale)}px`;
  if(value) value.textContent=`${Math.round(scale*100)}%`;
  if(out) out.disabled=scale<=1.001;
  if(inn) inn.disabled=scale>=(state.historyViewer.maxScale||1)-.001;
}
function historyViewerReset(){
  const img=$('#historyImageLarge'), viewport=$('#historyImageViewport');
  if(!img||!viewport) return;
  // v1.168 · HISTÒRIC mobile: enquadrament inicial CONTAIN (foto sencera).
  // Aquest enquadrament, que s'adapta a la proporció de cada fotografia,
  // és el zoom mínim (100%). No forcem mai l'amplada del visor.
  if(historyMobileEnabled()){
    const availableWidth=Math.max(1,viewport.clientWidth);
    const availableHeight=Math.max(1,viewport.clientHeight);
    const naturalWidth=img.naturalWidth||availableWidth;
    const naturalHeight=img.naturalHeight||availableHeight;
    const fit=Math.min(availableWidth/naturalWidth,availableHeight/naturalHeight);
    const width=Math.max(1,naturalWidth*fit);
    const height=Math.max(1,naturalHeight*fit);
    img.style.setProperty('width',`${width}px`,'important');
    img.style.setProperty('height',`${height}px`,'important');
    img.style.setProperty('max-width','none','important');
    img.style.setProperty('max-height','none','important');
    state.historyViewer.baseWidth=width;
    state.historyViewer.scale=1;
    resetHistoryMobileTransform();
    viewport.scrollTo({left:0,top:0,behavior:'instant'});
    return;
  }
  img.style.setProperty('width','auto'); img.style.setProperty('height','auto'); img.style.setProperty('max-width','100%'); img.style.setProperty('max-height','100%');
  requestAnimationFrame(()=>{
    const rect=img.getBoundingClientRect();
    state.historyViewer.baseWidth=Math.max(1,rect.width);
    const naturalRatio=rect.width ? img.naturalWidth/rect.width : 1;
    state.historyViewer.maxScale=Math.max(1,Math.min(2.5,naturalRatio));
    state.historyViewer.scale=1;
    img.style.maxWidth='none'; img.style.maxHeight='none';
    img.style.width=`${Math.round(state.historyViewer.baseWidth)}px`;
    historyViewerApply();
    viewport.scrollTo({left:0,top:0,behavior:'auto'});
  });
}
function updateViewerNav(){
  const prev=$('#historyImagePrev'), next=$('#historyImageNext'), counter=$('#historyImageCounter');
  const count=state.historyViewer.items.length;
  if(counter) counter.textContent=count?`${state.historyViewer.index+1} / ${count}`:'0 / 0';
  const show=count>1;
  const stage=$('.history-image-stage'); if(stage) stage.classList.toggle('single-image',!show);
  if(prev){prev.hidden=!show;prev.disabled=!show;}
  if(next){next.hidden=!show;next.disabled=!show;}
  for(const id of ['#historyMobilePrev','#historyMobileNext']){
    const button=$(id);
    if(button){button.disabled=!show;button.setAttribute('aria-disabled',String(!show));}
  }
}
function renderViewerItem(index){
  const items=state.historyViewer.items||[];
  if(!items.length)return;
  const count=items.length;
  const safeIndex=((Number(index)||0)%count+count)%count;
  state.historyViewer.index=safeIndex;
  const counter=$('#historyImageCounter'); if(counter) counter.textContent=`${safeIndex+1} / ${count}`;
  const item=items[safeIndex];
  const img=$('#historyImageLarge');
  $('#historyImageTitle').textContent=item.title||'';
  $('#historyImageCaption').textContent=item.caption||'';
  const meta=$('#historyImageMeta');
  if(meta){
    meta.querySelector('[data-history-meta=title]').textContent=item.historyMeta?.title||'';
    meta.querySelector('[data-history-meta=year]').textContent=item.historyMeta?.year||'';
    meta.querySelector('[data-history-meta=description]').textContent=item.historyMeta?.description||'';
    meta.querySelector('[data-history-meta=source]').textContent=item.historyMeta?.source?`FONT: ${item.historyMeta.source}`:'';
  }
  if($('#historyImageModal')?.classList.contains('history-only')) resetHistoryMobileTransform();
  img.alt=item.alt||item.title||'Document';
  img.onload=historyViewerReset;
  img.src=item.src;
  if(img.complete) historyViewerReset();
  updateViewerNav();
}
function openImageViewer({items=[],index=0,src='',title='',caption='',alt=''}){
  const gallery=Array.isArray(items)&&items.length?items:[{src,title,caption,alt}].filter(item=>item.src);
  if(!gallery.length)return;
  state.historyViewer.items=gallery;
  state.historyViewer.index=Math.max(0,Math.min(gallery.length-1,Number(index)||0));
  const modal=$('#historyImageModal');
  modal.classList.remove('history-only');
  modal.hidden=false;
  document.body.classList.add('modal-open');
  renderViewerItem(state.historyViewer.index);
}
function stepHistoryViewer(delta){
  if((state.historyViewer.items||[]).length<2)return;
  renderViewerItem(state.historyViewer.index+delta);
}
function historicViewerItemsForEntry(id){
  const item=getHistoricItems().find(entry=>String(entry.id||entry.imageSrc)===String(id));
  if(!item) return [];
  const images=getHistoricImages(item);
  const submitters=Array.isArray(item.imageSubmitters)?item.imageSubmitters:images.map(()=>({name:item.submittedByName||''}));
  const featured=item.featuredImageSrc||images[0]||'';
  const ordered=featured?[featured,...images.filter(src=>src!==featured)]:images;
  return ordered.map((src,viewerIndex)=>{
    const originalIndex=images.indexOf(src);
    const contributor=originalIndex>=0?(submitters[originalIndex]?.name||item.submittedByName||''):'';
    const source=historicPhotoSource(item,src);
    return {
      id:String(item.id||item.imageSrc), periodId:item.periodId, imageIndex:viewerIndex, src,
      historyMeta:{title:item.title||'',year:String(item.year||''),description:item.description||'',source},
      title:item.title||String(item.year||''),
      caption:[String(item.year||''),source?`FONT: ${source}`:'',item.description,contributor&&source!==contributor?`Enviada per: ${String(contributor).toLocaleUpperCase('ca-ES')}`:''].filter(Boolean).join(' · '),
      alt:item.title||`Fotografia de ${item.year||''}`
    };
  });
}
function openHistoryImage(id,index=0){
  const items=historicViewerItemsForEntry(id);
  if(!items.length)return;
  const target=Math.max(0,Math.min(items.length-1,Number(index)||0));
  openImageViewer({items,index:target});
  $('#historyImageModal')?.classList.add('history-only');
  // La modal és comuna amb HEMEROTECA: el nou comportament només és per HISTÒRIC.
  renderViewerItem(target);
}
function closeHistoryImage(){
  const modal=$('#historyImageModal'); if(!modal) return;
  modal.hidden=true; modal.classList.remove('history-only'); document.body.classList.remove('modal-open');
  const img=$('#historyImageLarge'); if(img){img.removeAttribute('src');for(const prop of ['width','height','max-width','max-height']) img.style.removeProperty(prop);}
  resetHistoryMobileTransform();
  state.historyViewer.items=[];state.historyViewer.index=0;
}
// v1.165 · Gestos a HISTÒRIC mobile: zoom ancorat al punt mig del pinch i desplaçament,
// sense rotació. No afecta el visor d'HEMEROTECA.
const historyMobileGestures={scale:1,x:0,y:0,pointers:new Map(),start:null};
function historyMobileEnabled(){return !!($('#historyImageModal')?.classList.contains('history-only') && matchMedia('(max-width:780px)').matches);}
function applyHistoryMobileTransform(){
  const img=$('#historyImageLarge');if(!img)return;
  const g=historyMobileGestures;
  g.scale=Math.max(1,Math.min(8,g.scale));
  if(g.scale<=1.001){g.scale=1;g.x=0;g.y=0;}
  img.style.transform=`translate3d(${g.x}px,${g.y}px,0) scale(${g.scale})`;
}
function resetHistoryMobileTransform(){
  const g=historyMobileGestures;g.scale=1;g.x=0;g.y=0;g.pointers.clear();g.start=null;
  const img=$('#historyImageLarge');if(img)img.style.transform='';
}
function bindHistoricMobileGestures(){
  const viewport=$('#historyImageViewport');if(!viewport)return;
  const g=historyMobileGestures;
  function metrics(){
    const points=[...g.pointers.values()];
    if(points.length<2)return null;
    const [a,b]=points;
    return {cx:(a.x+b.x)/2,cy:(a.y+b.y)/2,dist:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y))};
  }
  function snapshot(){
    const m=metrics();
    g.start={scale:g.scale,x:g.x,y:g.y,metrics:m,point:[...g.pointers.values()][0]||null};
  }
  viewport.addEventListener('pointerdown',e=>{
    if(!historyMobileEnabled())return;
    e.preventDefault();viewport.setPointerCapture(e.pointerId);
    g.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});snapshot();
  });
  viewport.addEventListener('pointermove',e=>{
    if(!historyMobileEnabled()||!g.pointers.has(e.pointerId))return;
    e.preventDefault();g.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const current=metrics(),start=g.start;if(!start)return;
    if(current&&start.metrics){
      const scale=Math.max(1,Math.min(8,start.scale*current.dist/start.metrics.dist));
      const ratio=scale/Math.max(.001,start.scale);
      const rect=viewport.getBoundingClientRect();
      const viewportX=rect.left+rect.width/2, viewportY=rect.top+rect.height/2;
      // Mantenim fix el punt de la foto sota els dits en escalar.
      g.x=start.x+(current.cx-start.metrics.cx)+(1-ratio)*(start.metrics.cx-viewportX-start.x);
      g.y=start.y+(current.cy-start.metrics.cy)+(1-ratio)*(start.metrics.cy-viewportY-start.y);
      g.scale=scale;
    }else if(g.pointers.size===1&&start.point){
      const point=[...g.pointers.values()][0];
      g.x=start.x+point.x-start.point.x;
      g.y=start.y+point.y-start.point.y;
    }
    applyHistoryMobileTransform();
  });
  const finish=e=>{
    if(!g.pointers.has(e.pointerId))return;
    g.pointers.delete(e.pointerId);snapshot();
  };
  viewport.addEventListener('pointerup',finish);
  viewport.addEventListener('pointercancel',finish);
  viewport.addEventListener('lostpointercapture',finish);
}
function bindHistoryImageModal(){
  bindHistoricMobileGestures();
  $('#historyMobilePrev')?.addEventListener('click',()=>stepHistoryViewer(-1));
  $('#historyMobileReset')?.addEventListener('click',resetHistoryMobileTransform);
  $$('.history-mobile-controls button').forEach(btn=>btn.addEventListener('click',()=>{btn.classList.remove('control-tap');void btn.offsetWidth;btn.classList.add('control-tap');}));
  $('#historyMobileNext')?.addEventListener('click',()=>stepHistoryViewer(1));
  $('#historyMobileClose')?.addEventListener('click',closeHistoryImage);
  $$('[data-close-history-image]').forEach(el=>el.addEventListener('click',closeHistoryImage));
  $('#historyZoomIn')?.addEventListener('click',()=>{state.historyViewer.scale=Math.min(state.historyViewer.maxScale,state.historyViewer.scale+.25);historyViewerApply();});
  $('#historyZoomOut')?.addEventListener('click',()=>{state.historyViewer.scale=Math.max(1,state.historyViewer.scale-.25);historyViewerApply();});
  $('#historyZoomReset')?.addEventListener('click',historyViewerReset);
  $('#historyImagePrev')?.addEventListener('click',()=>stepHistoryViewer(-1));
  $('#historyImageNext')?.addEventListener('click',()=>stepHistoryViewer(1));
  $('#historyImageViewport')?.addEventListener('wheel',event=>{
    if(!$('#historyImageModal')?.hidden && (event.ctrlKey || Math.abs(event.deltaY)>0)){
      event.preventDefault();
      const delta=event.deltaY<0?.15:-.15;
      state.historyViewer.scale=Math.max(1,Math.min(state.historyViewer.maxScale,state.historyViewer.scale+delta));
      historyViewerApply();
    }
  },{passive:false});
  const viewport=$('#historyImageViewport');
  if(viewport){
    let touchStartX=0,touchStartY=0;
    viewport.addEventListener('touchstart',event=>{
      const touch=event.touches?.[0]; if(!touch) return;
      touchStartX=touch.clientX; touchStartY=touch.clientY;
    },{passive:true});
    viewport.addEventListener('touchend',event=>{
      if(historyMobileEnabled()||state.historyViewer.scale>1.05) return;
      const touch=event.changedTouches?.[0]; if(!touch) return;
      const dx=touch.clientX-touchStartX, dy=touch.clientY-touchStartY;
      if(Math.abs(dx)>=52 && Math.abs(dx)>Math.abs(dy)*1.15) stepHistoryViewer(dx<0?1:-1);
    },{passive:true});
  }
  document.addEventListener('keydown',event=>{
    if($('#historyImageModal')?.hidden)return;
    if(event.key==='Escape') closeHistoryImage();
    else if(event.key==='ArrowLeft') stepHistoryViewer(-1);
    else if(event.key==='ArrowRight') stepHistoryViewer(1);
  });
}

function hemerotecaImages(item){
  const images=Array.isArray(item?.images)?item.images.filter(Boolean):[];
  if(!images.length&&item?.imageSrc) images.push(item.imageSrc);
  return images;
}
function hemerotecaDisplayImages(item){
  const images=hemerotecaImages(item);
  if(item?.type!=='noticies'||images.length<2)return images;
  const featured=Math.max(0,Math.min(images.length-1,Number.parseInt(item?.featuredImageIndex,10)||0));
  return featured?[images[featured],...images.filter((_,index)=>index!==featured)]:images;
}
function hemerotecaDocuments(item){
  return Array.isArray(item?.documents)?item.documents.filter(doc=>doc&&typeof doc.url==='string'&&doc.url.trim()).map(doc=>({url:doc.url,name:doc.name||'document.pdf',mime:doc.mime||'application/pdf'})):[];
}
function hemerotecaTypeLabel(type){return ({cartells:'CARTELLS',noticies:'NOTÍCIES',entrevistes:'ENTREVISTES'})[type]||'HEMEROTECA';}
const HEMEROTECA_MONTHS=['','gener','febrer','març','abril','maig','juny','juliol','agost','setembre','octubre','novembre','desembre'];
function hemerotecaDateLabel(item){
  const year=Number.parseInt(item?.year,10)||'';
  const month=Number.parseInt(item?.month,10)||0;
  const day=Number.parseInt(item?.day,10)||0;
  if(!year)return '';
  if(month>=1&&month<=12&&day>=1&&day<=31)return `${day} ${HEMEROTECA_MONTHS[month]} ${year}`;
  if(month>=1&&month<=12)return `${HEMEROTECA_MONTHS[month]} ${year}`;
  return String(year);
}
function getHemerotecaItems(type=state.hemerotecaType){
  return [...(state.content.hemerotecaItems||[])].filter(item=>!type||item.type===type).sort((a,b)=>{
    const da=(Number(a.year)||0)*10000+(Number(a.month)||0)*100+(Number(a.day)||0);
    const db=(Number(b.year)||0)*10000+(Number(b.month)||0)*100+(Number(b.day)||0);
    if(da!==db)return db-da;
    return String(b.createdAt||'').localeCompare(String(a.createdAt||''));
  });
}
function hemerotecaViewerItems(type=state.hemerotecaType){
  const out=[];
  for(const item of getHemerotecaItems(type)){
    const images=hemerotecaDisplayImages(item);
    images.forEach((src,imageIndex)=>out.push({
      id:String(item.id),
      imageIndex,
      src,
      title:item.title||hemerotecaTypeLabel(item.type),
      caption:[hemerotecaDateLabel(item),item.description,item.submittedByName?`Enviada per: ${String(item.submittedByName).toLocaleUpperCase('ca-ES')}`:''].filter(Boolean).join(' · '),
      alt:item.title||hemerotecaTypeLabel(item.type)
    }));
  }
  return out;
}
function openHemerotecaImage(id,index=0){
  const items=hemerotecaViewerItems();
  const target=items.findIndex(entry=>entry.id===String(id)&&entry.imageIndex===Number(index||0));
  if(target<0)return;
  openImageViewer({items,index:target});
}
function linkThumbMarkup(item,safeUrl){
  if(!safeUrl)return '';
  let host='';
  try{host=new URL(safeUrl).hostname.replace(/^www\./,'');}catch(_error){}
  const favicon=host?`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`:'';
  return `<a class="hemeroteca-link-thumb" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Obrir ${esc(item.title||host||'enllaç')}"><span class="hemeroteca-link-thumb-icon">${favicon?`<img src="${esc(favicon)}" alt="" loading="lazy" />`:'↗'}</span><span><strong>${esc(item.title||host||'ENLLAÇ')}</strong><small>${esc(host||'OBRIR ENLLAÇ')} ↗</small></span></a>`;
}
function hemerotecaCardMarkup(item){
  const images=hemerotecaDisplayImages(item);
  const documents=hemerotecaDocuments(item);
  let gallery='';
  if(images.length){
    if(item.type==='noticies'&&images.length>1){
      gallery=`<div class="hemeroteca-slider" data-hemeroteca-slider="${esc(item.id)}"><div class="hemeroteca-slider-track">${images.map((src,index)=>`<button type="button" class="hemeroteca-image-button hemeroteca-slide" data-hemeroteca-image-id="${esc(item.id)}" data-hemeroteca-image-index="${index}"><img loading="lazy" decoding="async" src="${esc(src)}" alt="${esc(item.title||hemerotecaTypeLabel(item.type))} · pàgina ${index+1}" /></button>`).join('')}</div><button type="button" class="hemeroteca-slider-nav prev" data-hemeroteca-slide-step="-1" aria-label="Pàgina anterior">‹</button><button type="button" class="hemeroteca-slider-nav next" data-hemeroteca-slide-step="1" aria-label="Pàgina següent">›</button><span class="hemeroteca-slider-count">1 / ${images.length}</span></div>`;
    }else{
      gallery=`<div class="hemeroteca-media ${images.length===1?'single':''}">${images.map((src,index)=>`<button type="button" class="hemeroteca-image-button" data-hemeroteca-image-id="${esc(item.id)}" data-hemeroteca-image-index="${index}"><img loading="lazy" decoding="async" src="${esc(src)}" alt="${esc(item.title||hemerotecaTypeLabel(item.type))}" /></button>`).join('')}</div>`;
    }
  }
  const pdfMarkup=documents.map((doc,index)=>`<a class="hemeroteca-pdf-link" href="${esc(doc.url)}" target="_blank" rel="noopener noreferrer"><span class="hemeroteca-pdf-icon">PDF</span><span><strong>${esc(doc.name||`Document ${index+1}.pdf`)}</strong><small>OBRIR DOCUMENT ↗</small></span></a>`).join('');
  const safeUrl=safeExternalUrl(item.url);
  const linkPreview=!images.length&&!documents.length&&safeUrl?linkThumbMarkup(item,safeUrl):'';
  const link=safeUrl?`<a class="hemeroteca-link" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">OBRIR ENLLAÇ ↗</a>`:'';
  const dateLabel=hemerotecaDateLabel(item);
  return `<article class="hemeroteca-card type-${esc(item.type)}">${gallery}${pdfMarkup}${linkPreview}<div class="hemeroteca-card-copy"><div class="hemeroteca-card-meta"><span>${esc(hemerotecaTypeLabel(item.type))}</span>${dateLabel?`<strong>${esc(dateLabel)}</strong>`:''}</div><h4>${esc(item.title||hemerotecaTypeLabel(item.type))}</h4>${item.description?`<p class="preserve-lines">${esc(item.description)}</p>`:''}${link}</div></article>`;
}

function renderHemeroteca(){
  const host=$('#hemerotecaGrid'); if(!host)return;
  const cartellTotal=(state.content.hemerotecaItems||[]).filter(item=>item?.type==='cartells').length;
  const totalBadge=$('#hemerotecaTotalCartells'); if(totalBadge) totalBadge.textContent=`${cartellTotal} ${cartellTotal===1?'Cartell':'Cartells'}`;
  const panel=$('#hemerotecaPanel');
  if(panel) panel.dataset.hemerotecaType=state.hemerotecaType;
  $$('[data-hemeroteca-type]').forEach(btn=>{const active=btn.dataset.hemerotecaType===state.hemerotecaType;btn.classList.toggle('active',active);btn.setAttribute('aria-selected',active?'true':'false');});
  const items=getHemerotecaItems();
  if(!items.length){host.innerHTML=`<div class="hemeroteca-empty panel">Encara no hi ha contingut publicat a ${hemerotecaTypeLabel(state.hemerotecaType)}.</div>`;return;}
  if(state.hemerotecaType==='cartells'){
    const groups=new Map();
    items.forEach(item=>{const year=String(Number.parseInt(item?.year,10)||'SENSE ANY');if(!groups.has(year))groups.set(year,[]);groups.get(year).push(item);});
    host.innerHTML=[...groups.entries()].map(([year,yearItems])=>{const open=state.hemerotecaOpenYears.has(year);return `<section class="hemeroteca-year-group ${open?'is-open':''}" data-hemeroteca-year="${esc(year)}"><button type="button" class="hemeroteca-year-toggle" data-toggle-hemeroteca-year="${esc(year)}" aria-expanded="${open?'true':'false'}"><strong>${esc(year)}</strong><span>${yearItems.length} ${yearItems.length===1?'CARTELL':'CARTELLS'}</span><i aria-hidden="true">⌄</i></button><div class="hemeroteca-year-grid" ${open?'':'hidden'}>${yearItems.map(hemerotecaCardMarkup).join('')}</div></section>`;}).join('');
  }else{
    host.innerHTML=items.map(hemerotecaCardMarkup).join('');
  }
  host.onclick=event=>{
    const toggle=event.target.closest('[data-toggle-hemeroteca-year]');
    if(toggle && host.contains(toggle)){
      event.preventDefault();
      const year=toggle.dataset.toggleHemerotecaYear;
      if(state.hemerotecaOpenYears.has(year))state.hemerotecaOpenYears.delete(year);else state.hemerotecaOpenYears.add(year);
      const group=toggle.closest('.hemeroteca-year-group');
      const grid=group?.querySelector('.hemeroteca-year-grid');
      const open=state.hemerotecaOpenYears.has(year);
      group?.classList.toggle('is-open',open);toggle.setAttribute('aria-expanded',open?'true':'false');if(grid)grid.hidden=!open;
      return;
    }
    const sliderNav=event.target.closest('[data-hemeroteca-slide-step]');
    if(sliderNav && host.contains(sliderNav)){
      event.preventDefault(); event.stopPropagation();
      const slider=sliderNav.closest('[data-hemeroteca-slider]');
      const track=slider?.querySelector('.hemeroteca-slider-track'); if(!slider||!track)return;
      const slides=[...track.querySelectorAll('.hemeroteca-slide')]; if(!slides.length)return;
      const current=Math.max(0,Math.min(slides.length-1,Math.round(track.scrollLeft/Math.max(1,track.clientWidth))));
      const next=Math.max(0,Math.min(slides.length-1,current+Number(sliderNav.dataset.hemerotecaSlideStep||0)));
      track.scrollTo({left:next*track.clientWidth,behavior:'smooth'});
      const count=slider.querySelector('.hemeroteca-slider-count'); if(count)count.textContent=`${next+1} / ${slides.length}`;
      return;
    }
    const imageButton=event.target.closest('[data-hemeroteca-image-id]');
    if(imageButton && host.contains(imageButton))openHemerotecaImage(imageButton.dataset.hemerotecaImageId,Number(imageButton.dataset.hemerotecaImageIndex||0));
  };
}
function openHemeroteca(){
  stopHistoryTour();
  const main=$('#historyMainContent'), panel=$('#hemerotecaPanel'); if(!main||!panel)return;
  main.hidden=true; panel.hidden=false; state.hemerotecaType='cartells'; renderHemeroteca(); window.scrollTo({top:0,behavior:'smooth'});
}
function closeHemeroteca(){
  const main=$('#historyMainContent'), panel=$('#hemerotecaPanel'); if(!main||!panel)return;
  panel.hidden=true; main.hidden=false; window.scrollTo({top:0,behavior:'smooth'});
}
function bindHemeroteca(){
  $('#openHemerotecaBtn')?.addEventListener('click',openHemeroteca);
  $('#closeHemerotecaBtn')?.addEventListener('click',closeHemeroteca);
  $$('[data-hemeroteca-type]').forEach(btn=>btn.addEventListener('click',()=>{state.hemerotecaType=btn.dataset.hemerotecaType;renderHemeroteca();}));
}

let homeHeroTimer=null;
let homeHeroCurrentSrc='';
let homeHeroActiveLayer=0;
let homeHeroTransitionToken=0;
// v1.173 · Els quatre dígits inicials del nom determinen l'any del concert.
function musicArchiveYear(archive){
  const match=String(archive?.name||'').trim().match(/^(\d{4})(?=\s*[-–—]|\s|$)/);
  return match?Number(match[1]):-Infinity;
}
function sortHistoricMusicArchives(items,settings){
  const list=[...items];
  if(settings?.historicMusicArchiveSortMode==='manual'){
    const order=Array.isArray(settings.historicMusicArchiveOrder)?settings.historicMusicArchiveOrder.map(String):[];
    const positions=new Map(order.map((id,index)=>[id,index]));
    return list.sort((a,b)=>{
      const ia=positions.has(String(a.id))?positions.get(String(a.id)):Infinity;
      const ib=positions.has(String(b.id))?positions.get(String(b.id)):Infinity;
      return ia-ib || musicArchiveYear(b)-musicArchiveYear(a) || String(a.name||'').localeCompare(String(b.name||''),'ca');
    });
  }
  return list.sort((a,b)=>musicArchiveYear(b)-musicArchiveYear(a)||String(a.name||'').localeCompare(String(b.name||''),'ca'));
}

// v1.165 · Arxiu de mostres publicades: referències a playlists existents de DEMOS.
function visibleMusicArchives(){
  const settings=state.content?.settings||{};
  const ids=new Set(Array.isArray(settings.historicMusicArchiveIds)?settings.historicMusicArchiveIds.map(String):[]);
  const archives=Array.isArray(settings.demoArchives)?settings.demoArchives:[];
  return sortHistoricMusicArchives(archives.filter(item=>ids.has(String(item.id))),settings);
}
function renderMusicArchive(){
  const host=$('#musicArchiveList');if(!host)return;
  const archives=visibleMusicArchives();
  const total=archives.reduce((sum,item)=>sum+(Array.isArray(item.demos)?item.demos.length:0),0);
  const badge=$('#musicArchiveTotal');if(badge)badge.textContent=`${total} ${total===1?'MOSTRA':'MOSTRES'}`;
  host.innerHTML=archives.length?archives.map(archive=>{
    const demos=Array.isArray(archive.demos)?archive.demos:[];
    return `<details class="music-archive-entry"><summary><strong>${esc(archive.name||'CONCERT')}</strong><span>${demos.length} ${demos.length===1?'MOSTRA':'MOSTRES'}</span></summary><div class="music-archive-videos">${demos.map((demo,index)=>{
      const candidate=String(demo.videoId||'').trim()||youtubeVideoId(demo.url||'');
      const videoId=/^[a-zA-Z0-9_-]{11}$/.test(candidate)?candidate:'';
      const url=videoId?`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`:safeExternalUrl(demo.url||'');
      const label=esc(demo.title||`Mostra ${index+1}`);
      if(videoId)return `<div class="music-archive-video"><button type="button" data-music-video="${esc(videoId)}" aria-label="Reproduir ${label}"><img loading="lazy" src="https://img.youtube.com/vi/${esc(videoId)}/mqdefault.jpg" alt="" /><span class="music-archive-video-label">${index+1}. ${label}</span><b aria-hidden="true">▶</b></button><div class="music-archive-video-player" hidden></div></div>`;
      return url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><span>${index+1}. ${label}</span><span>↗</span></a>`:`<div class="music-archive-inactive">${index+1}. ${label}</div>`;
    }).join('')||'<p>Sense vídeos disponibles.</p>'}</div></details>`;
  }).join(''):'<div class="hemeroteca-empty panel">Encara no hi ha mostres publicades.</div>';
}
function openMusicArchive(){
  stopHistoryTour();
  const main=$('#historyMainContent'), hemeroteca=$('#hemerotecaPanel'), panel=$('#musicArchivePanel');
  if(!main||!panel)return;
  main.hidden=true;if(hemeroteca)hemeroteca.hidden=true;panel.hidden=false;
  renderMusicArchive();window.scrollTo({top:0,behavior:'smooth'});
}
function closeMusicArchive(){
  const main=$('#historyMainContent'),panel=$('#musicArchivePanel');
  if(!main||!panel)return;
  panel.hidden=true;main.hidden=false;window.scrollTo({top:0,behavior:'smooth'});
}
function bindMusicArchive(){
  $('#openMusicArchiveBtn')?.addEventListener('click',openMusicArchive);
  $('#closeMusicArchiveBtn')?.addEventListener('click',closeMusicArchive);
  $('#musicArchiveList')?.addEventListener('click',event=>{
    const btn=event.target.closest('[data-music-video]');if(!btn)return;
    const id=btn.dataset.musicVideo;
    if(!/^[a-zA-Z0-9_-]{11}$/.test(id))return;
    // Només es crea l'iframe en clicar, per no carregar totes les playlists d'entrada.
    const holder=btn.nextElementSibling;
    if(!holder)return;
    document.querySelectorAll('#musicArchiveList .music-archive-video-player').forEach(el=>{if(el!==holder){el.replaceChildren();el.hidden=true;}});
    if(!holder.hidden){holder.replaceChildren();holder.hidden=true;return;}
    const frame=document.createElement('iframe');
    frame.src=`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
    frame.allow='accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share';
    frame.allowFullscreen=true;frame.title=btn.textContent.trim();frame.loading='lazy';
    holder.appendChild(frame);holder.hidden=false;
  });
}

function homeHistoricHeroImages(){
  const out=[];
  const excluded=new Set((Array.isArray(state.content.settings?.homeHeroExcludedImages)?state.content.settings.homeHeroExcludedImages:[]).map(src=>String(src||'').trim()).filter(Boolean));
  (state.content.historicItems||[]).forEach(item=>{
    const images=getHistoricImages(item);
    const featured=String(item?.featuredImageSrc||'').trim();
    if(featured && !images.includes(featured)) images.unshift(featured);
    images.forEach(src=>{src=String(src||'').trim();if(src && !excluded.has(src) && !out.includes(src))out.push(src);});
  });
  return out;
}
function pickRandomHomeHero(images){
  if(!images.length)return '';
  if(images.length===1)return images[0];
  const candidates=images.filter(src=>src!==homeHeroCurrentSrc);
  return candidates[Math.floor(Math.random()*candidates.length)]||images[0];
}
function homeHeroLayers(){
  return [$('#heroBackgroundA'),$('#heroBackgroundB')].filter(Boolean);
}
function resetHomeHeroLayers(src){
  const layers=homeHeroLayers();
  if(!layers.length||!src)return;
  homeHeroTransitionToken++;
  homeHeroActiveLayer=0;
  layers.forEach((layer,index)=>{
    layer.onload=null;
    layer.onerror=null;
    layer.classList.toggle('is-active',index===0);
    if(index===0) layer.src=src;
  });
  homeHeroCurrentSrc=src;
}
function crossfadeHomeHero(src){
  const layers=homeHeroLayers();
  if(layers.length<2||!src||src===homeHeroCurrentSrc)return;
  const token=++homeHeroTransitionToken;
  const current=layers[homeHeroActiveLayer];
  const nextIndex=homeHeroActiveLayer===0?1:0;
  const next=layers[nextIndex];
  next.classList.remove('is-active');
  const startTransition=()=>{
    if(token!==homeHeroTransitionToken)return;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(token!==homeHeroTransitionToken)return;
      next.classList.add('is-active');
      current.classList.remove('is-active');
      homeHeroCurrentSrc=src;
      homeHeroActiveLayer=nextIndex;
    }));
  };
  next.onload=()=>{next.onload=null;startTransition();};
  next.onerror=()=>{next.onload=null;next.onerror=null;};
  next.src=src;
  if(next.complete && next.naturalWidth>0){
    next.onload=null;
    startTransition();
  }
}
function setHomeHeroSrc(src,{fade=false}={}){
  if(!src)return;
  if(!fade || !homeHeroCurrentSrc){resetHomeHeroLayers(src);return;}
  crossfadeHomeHero(src);
}
function applyHomeHero(){
  const layers=homeHeroLayers();
  if(!layers.length) return;
  if(homeHeroTimer){clearInterval(homeHeroTimer);homeHeroTimer=null;}
  const settings=state.content.settings||{};
  const mode=['random','logo','manual'].includes(settings.homeHeroMode) ? settings.homeHeroMode : (settings.homeHeroImage?'manual':'random');
  if(mode==='logo'){setHomeHeroSrc('assets/brand/imago-banda-de-la-cala.png');return;}
  if(mode==='manual' && settings.homeHeroImage){setHomeHeroSrc(settings.homeHeroImage);return;}
  const images=homeHistoricHeroImages();
  if(!images.length){setHomeHeroSrc('assets/brand/imago-banda-de-la-cala.png');return;}
  setHomeHeroSrc(pickRandomHomeHero(images));
  if(images.length>1){
    homeHeroTimer=setInterval(()=>{const next=pickRandomHomeHero(images);if(next)setHomeHeroSrc(next,{fade:true});},5000);
  }
}

const DRESSCODE_VIEW_ORDER=['shirt','bottom','socks','jacket','footwear','tie','coat'];
function appLegacyUnifiedDressItems(item){
  const current=Array.isArray(item?.items)?item.items:[];
  if(current.length) return current.map(x=>({...x,visible:x.visible!==false}));
  const boys=Array.isArray(item?.boysItems)?item.boysItems:[];
  const girls=Array.isArray(item?.girlsItems)?item.girlsItems:[];
  const find=(key)=>boys.find(x=>x.key===key)||girls.find(x=>x.key===key)||{};
  const bp=key=>boys.find(x=>x.key===key)?.preset||'';
  const gp=key=>girls.find(x=>x.key===key)?.preset||'';
  const denim=['jeans','denim_bottom'].includes(bp('bottom'))||['jeans','denim_bottom'].includes(gp('bottom'));
  const defaults={
    shirt:String(find('shirt').text||'Camisa blanca de màniga curta').trim(),
    bottom:denim?'Texans / Faldilla o pantaló texà (normal)':'Pantalons/Faldilla del tratge',
    socks:'Mitges/Mitjons negres',
    jacket:String(find('jacket').text||'Americana: no').trim(),
    footwear:String(find('footwear').text||'Calçat negre (no es permet esportiu ni Converse)').trim(),
    tie:String(find('tie').text||'Corbata + pinza: sí').trim(),
    coat:'Abric: no'
  };
  return DRESSCODE_VIEW_ORDER.map(key=>({key,text:defaults[key]||'',visible:key==='coat'?Boolean(item?.coatVisible):true}));
}
function renderDresscodeParameters(host,item){
  if(!host) return;
  const items=appLegacyUnifiedDressItems(item);
  const byKey=new Map(items.map(entry=>[entry.key,entry]));
  host.innerHTML=DRESSCODE_VIEW_ORDER.map(key=>{
    const entry=byKey.get(key); if(!entry||entry.visible===false) return '';
    const value=String(entry.text||entry.detail||'').trim(); if(!value) return '';
    return `<div class="dresscode-param-row"><span class="dresscode-garment-icon">${garmentIconSvg(key)}</span><strong>${esc(value)}</strong></div>`;
  }).join('') || '<div class="dresscode-param-row legacy"><strong>Sense informació.</strong></div>';
}
function openDresscode(id){
  const item=(state.content.dresscodes||[]).find(d=>d.id===id);
  if(!item) return;
  $('#dresscodeModalTitle').textContent=item.title||'Dress code';
  $('#dresscodeModalSubtitle').textContent=item.subtitle||'';
  renderDresscodeParameters($('#dresscodeUnifiedView'),item);
  const other=String(item.other||'').trim();
  const otherBlock=$('#dresscodeOtherViewBlock');
  if(otherBlock){ otherBlock.hidden=!other; $('#dresscodeOtherView').textContent=other; }
  const modal=$('#dresscodeModal'); modal.hidden=false; document.body.classList.add('modal-open');
}
function closeDresscode(){ $('#dresscodeModal').hidden=true; document.body.classList.remove('modal-open'); }
function bindDresscodeModal(){ $$('[data-close-dresscode]').forEach(el=>el.addEventListener('click',closeDresscode)); document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#dresscodeModal').hidden) closeDresscode();}); }

function bindCalendar(){
  $('#prevMonth').onclick = () => { state.calendarDate = new Date(state.calendarDate.getFullYear(),state.calendarDate.getMonth()-1,1); renderCalendar(); };
  $('#nextMonth').onclick = () => { state.calendarDate = new Date(state.calendarDate.getFullYear(),state.calendarDate.getMonth()+1,1); renderCalendar(); };
  $('#todayMonth').onclick = () => {
    const today = new Date();
    state.calendarDate = new Date(today.getFullYear(),today.getMonth(),1);
    state.selectedDate = isoDate(today.getFullYear(),today.getMonth(),today.getDate());
    selectDate(state.selectedDate);
  };
}

// v0.49 · Motor persistent fora del DOM, igual que Disturbing Player.
// Això desacobla la reproducció de la vista PLAYER i evita que cap re-render o
// canvi de secció pugui reemplaçar/alterar l'element d'àudio actiu.
const bandaPlayerAudioEngine=document.createElement('audio');
bandaPlayerAudioEngine.preload='auto';
bandaPlayerAudioEngine.setAttribute('aria-hidden','true');
const audio = () => bandaPlayerAudioEngine;

const TRACK_DURATION_CACHE_KEY='banda-track-durations-v041';
const trackDurationCache=new Map();
const trackDurationPromises=new Map();
try{ const saved=JSON.parse(localStorage.getItem(TRACK_DURATION_CACHE_KEY)||'{}'); Object.entries(saved).forEach(([src,value])=>{ const n=Number(value); if(src&&Number.isFinite(n)&&n>0) trackDurationCache.set(src,n); }); }catch(_error){}
function persistTrackDurations(){ try{ localStorage.setItem(TRACK_DURATION_CACHE_KEY,JSON.stringify(Object.fromEntries(trackDurationCache))); }catch(_error){} }
function trackDuration(track){ const direct=Number(track?.duration); if(Number.isFinite(direct)&&direct>0) return direct; return Number(trackDurationCache.get(String(track?.src||'')))||0; }
function totalTrackDuration(tracks){ return (tracks||[]).reduce((sum,track)=>sum+trackDuration(track),0); }
function formatTotalTrackDuration(value){if(!Number.isFinite(value)||value<0)return '00:00:00'; const seconds=Math.floor(value);return `${String(Math.floor(seconds/3600)).padStart(2,'0')}:${String(Math.floor(seconds%3600/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;}
function paintTrackDurations(tracks){
  (tracks||[]).forEach((track,index)=>{ const el=document.querySelector(`#trackList [data-duration-index="${index}"]`); if(el){ const seconds=trackDuration(track); el.textContent=seconds>0?formatTime(seconds):'--:--'; } });
  const total=$('#playlistTotalDuration');
  if(total){ const known=(tracks||[]).filter(track=>trackDuration(track)>0).length; const seconds=totalTrackDuration(tracks); total.textContent=`DURADA TOTAL · ${tracks.length&&known===tracks.length?formatTotalTrackDuration(seconds):'--:--:--'}`; }
}
function loadTrackDuration(track){
  const src=String(track?.src||'').trim(); if(!src) return Promise.resolve(0);
  const known=trackDuration(track); if(known>0) return Promise.resolve(known);
  if(trackDurationPromises.has(src)) return trackDurationPromises.get(src);
  const promise=new Promise(resolve=>{
    const probe=new Audio(); probe.preload='metadata';
    const finish=value=>{ const n=Number(value); if(Number.isFinite(n)&&n>0){ trackDurationCache.set(src,n); persistTrackDurations(); resolve(n); } else resolve(0); probe.removeAttribute('src'); try{probe.load();}catch(_error){} };
    probe.addEventListener('loadedmetadata',()=>finish(probe.duration),{once:true});
    probe.addEventListener('error',()=>finish(0),{once:true});
    probe.src=src; try{probe.load();}catch(_error){ finish(0); }
  }).finally(()=>trackDurationPromises.delete(src));
  trackDurationPromises.set(src,promise); return promise;
}
function refreshTrackDurations(tracks){
  paintTrackDurations(tracks);
  (tracks||[]).forEach(track=>loadTrackDuration(track).then(()=>paintTrackDurations(getTracks())).catch(()=>{}));
}
// v0.57 · Fons visual del PLAYER amb fotografies de l'HISTÒRIC.
// Només mantenim dues capes actives al DOM: una fotografia visible i la següent
// preparada per fer crossfade. L'àudio continua vivint fora del DOM i no es toca.
const PLAYER_VISUAL_DURATION=13000;
const PLAYER_VISUAL_STEP=10500;
const PLAYER_VISUAL_FADE=2200;
const playerVisualState={
  urls:[], signature:'', deck:[], deckIndex:0, lastUrl:'', activeLayer:0,
  timer:0, running:false, generation:0, animations:[null,null]
};

function getPlayerHistoricImages(){
  return homeHistoricHeroImages().slice();
}
function shufflePlayerVisualDeck(values){
  const deck=[...(values||[])];
  for(let i=deck.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  if(deck.length>1 && playerVisualState.lastUrl && deck[0]===playerVisualState.lastUrl){
    const swap=deck.findIndex((url,index)=>index>0 && url!==playerVisualState.lastUrl);
    if(swap>0) [deck[0],deck[swap]]=[deck[swap],deck[0]];
  }
  return deck;
}
function nextPlayerVisualUrl(){
  const urls=playerVisualState.urls;
  if(!urls.length) return '';
  if(urls.length===1){ playerVisualState.lastUrl=urls[0]; return urls[0]; }
  if(playerVisualState.deckIndex>=playerVisualState.deck.length){
    playerVisualState.deck=shufflePlayerVisualDeck(urls);
    playerVisualState.deckIndex=0;
  }
  let url=playerVisualState.deck[playerVisualState.deckIndex++] || '';
  if(url===playerVisualState.lastUrl){
    if(playerVisualState.deckIndex>=playerVisualState.deck.length){
      playerVisualState.deck=shufflePlayerVisualDeck(urls);
      playerVisualState.deckIndex=0;
    }
    const alternative=playerVisualState.deck[playerVisualState.deckIndex];
    if(alternative && alternative!==url){
      playerVisualState.deck[playerVisualState.deckIndex]=url;
      url=alternative;
      playerVisualState.deckIndex++;
    }
  }
  playerVisualState.lastUrl=url;
  return url;
}
function playerVisualLayers(){ return $$('#playerVisualBg .player-visual-layer'); }
function animatePlayerVisualPhoto(layer){
  const photo=layer?.querySelector('.player-visual-photo');
  if(!photo) return;
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const slot=playerVisualLayers().indexOf(layer);
  try{ playerVisualState.animations[slot]?.cancel?.(); }catch(_error){}
  if(reduced || typeof photo.animate!=='function'){
    photo.style.transform='translate(0,0) scale(1.15)';
    return;
  }
  const x0=(Math.random()*6-3).toFixed(2), y0=(Math.random()*6-3).toFixed(2);
  let x1=(Math.random()*14-7), y1=(Math.random()*14-7);
  if(Math.abs(x1-Number(x0))<3) x1+=(x1>=0?4:-4);
  if(Math.abs(y1-Number(y0))<3) y1+=(y1>=0?4:-4);
  const anim=photo.animate([
    {transform:`translate(${x0}%, ${y0}%) scale(1)`},
    {transform:`translate(${x1.toFixed(2)}%, ${y1.toFixed(2)}%) scale(1.30)`}
  ],{duration:PLAYER_VISUAL_DURATION,easing:'linear',fill:'forwards'});
  if(slot>=0) playerVisualState.animations[slot]=anim;
}
function setPlayerVisualLayer(layer,url,visible){
  const photo=layer?.querySelector('.player-visual-photo');
  if(!layer||!photo) return;
  photo.style.backgroundImage=url?`url(${JSON.stringify(url)})`:'';
  layer.classList.toggle('is-active',!!visible);
  if(url) animatePlayerVisualPhoto(layer);
}
function schedulePlayerVisualAdvance(delay=PLAYER_VISUAL_STEP){
  clearTimeout(playerVisualState.timer);
  if(!playerVisualState.running) return;
  playerVisualState.timer=setTimeout(advancePlayerVisual,delay);
}
function advancePlayerVisual(){
  if(!playerVisualState.running || !playerVisualState.urls.length) return;
  if(playerVisualState.urls.length===1){
    const layer=playerVisualLayers()[playerVisualState.activeLayer];
    if(layer) animatePlayerVisualPhoto(layer);
    schedulePlayerVisualAdvance(PLAYER_VISUAL_DURATION);
    return;
  }
  const url=nextPlayerVisualUrl();
  if(!url){ schedulePlayerVisualAdvance(); return; }
  const generation=playerVisualState.generation;
  const nextIndex=playerVisualState.activeLayer===0?1:0;
  const layers=playerVisualLayers();
  const nextLayer=layers[nextIndex], oldLayer=layers[playerVisualState.activeLayer];
  const commit=()=>{
    if(!playerVisualState.running || generation!==playerVisualState.generation) return;
    setPlayerVisualLayer(nextLayer,url,true);
    oldLayer?.classList.remove('is-active');
    playerVisualState.activeLayer=nextIndex;
    schedulePlayerVisualAdvance();
  };
  const preload=new Image();
  let settled=false;
  const finish=ok=>{ if(settled)return; settled=true; ok?commit():schedulePlayerVisualAdvance(1200); };
  preload.onload=()=>finish(true);
  preload.onerror=()=>finish(false);
  preload.src=url;
  if(preload.complete && preload.naturalWidth) finish(true);
}
function startPlayerVisualCarousel(){
  const bg=$('#playerVisualBg'), card=$('#playerCard');
  if(!bg||!card) return;
  const urls=getPlayerHistoricImages();
  const signature=urls.join('\n');
  const changed=signature!==playerVisualState.signature;
  if(changed){
    playerVisualState.urls=urls;
    playerVisualState.signature=signature;
    playerVisualState.deck=[]; playerVisualState.deckIndex=0; playerVisualState.lastUrl='';
    playerVisualState.generation++;
  }
  card.classList.toggle('has-player-visual',urls.length>0);
  if(!urls.length){ stopPlayerVisualCarousel({clear:true}); return; }
  if(playerVisualState.running && !changed) return;
  clearTimeout(playerVisualState.timer);
  playerVisualState.running=true;
  playerVisualState.generation++;
  const layers=playerVisualLayers();
  layers.forEach(layer=>layer.classList.remove('is-active'));
  const first=nextPlayerVisualUrl();
  playerVisualState.activeLayer=0;
  setPlayerVisualLayer(layers[0],first,true);
  if(layers[1]) setPlayerVisualLayer(layers[1],'',false);
  schedulePlayerVisualAdvance();
}
function stopPlayerVisualCarousel({clear=false}={}){
  clearTimeout(playerVisualState.timer); playerVisualState.timer=0;
  playerVisualState.running=false; playerVisualState.generation++;
  playerVisualState.animations.forEach(anim=>{try{anim?.cancel?.();}catch(_error){}});
  playerVisualState.animations=[null,null];
  if(clear){
    playerVisualLayers().forEach(layer=>setPlayerVisualLayer(layer,'',false));
    $('#playerCard')?.classList.remove('has-player-visual');
  }
}
function syncPlayerVisualCarousel(){
  const active=state.currentView==='playlist' || isPlayerFullscreenActive();
  if(active) startPlayerVisualCarousel();
  else stopPlayerVisualCarousel();
}


let playerFullscreenWakeLock=null;

function playerIsActivelyPlaying(){
  const player=audio();
  return Boolean(
    player &&
    player.dataset.playlistTrack==='1' &&
    state.currentTrack>=0 &&
    !player.paused &&
    !player.ended
  );
}
async function requestPlayerFullscreenWakeLock(){
  if(!isPlayerFullscreenActive() || !playerIsActivelyPlaying() || document.visibilityState!=='visible' || !('wakeLock' in navigator)) return;
  try{
    if(playerFullscreenWakeLock && !playerFullscreenWakeLock.released) return;
    playerFullscreenWakeLock=await navigator.wakeLock.request('screen');
    playerFullscreenWakeLock.addEventListener('release',()=>{playerFullscreenWakeLock=null;},{once:true});
  }catch(error){
    console.info('PLAYER: wake lock no disponible',error);
  }
}
async function releasePlayerFullscreenWakeLock(){
  const lock=playerFullscreenWakeLock;
  playerFullscreenWakeLock=null;
  if(lock && !lock.released){
    try{ await lock.release(); }catch(_error){}
  }
}
function syncPlayerFullscreenWakeLock(){
  if(isPlayerFullscreenActive() && playerIsActivelyPlaying()) requestPlayerFullscreenWakeLock();
  else releasePlayerFullscreenWakeLock();
}

function isPlayerFullscreenActive(){
  const card=$('#playerCard');
  if(!card) return false;
  return document.fullscreenElement===card || card.classList.contains('player-fallback-fullscreen');
}
function updatePlayerFullscreenUi(){
  const active=isPlayerFullscreenActive();
  const card=$('#playerCard'), btn=$('#playerFullscreenBtn'), close=$('#playerFullscreenClose');
  card?.classList.toggle('is-player-fullscreen',active);
  document.body.classList.toggle('player-fullscreen-open',active);
  if(btn){
    btn.setAttribute('aria-pressed',active?'true':'false');
    btn.setAttribute('aria-label',active?'Sortir de pantalla completa':'Obrir el reproductor a pantalla completa');
    const label=btn.querySelector('span'); if(label) label.textContent=active?'SORTIR':'PANTALLA COMPLETA';
  }
  if(close) close.hidden=!active;
  if(active) startPlayerVisualCarousel();
  syncPlayerFullscreenWakeLock();
}
async function openPlayerFullscreen(){
  const card=$('#playerCard'); if(!card) return;
  if(isPlayerFullscreenActive()) return;
  try{
    if(typeof card.requestFullscreen==='function'){
      await card.requestFullscreen();
      updatePlayerFullscreenUi();
      return;
    }
  }catch(_error){}
  card.classList.add('player-fallback-fullscreen');
  updatePlayerFullscreenUi();
}
async function closePlayerFullscreen(){
  const card=$('#playerCard'); if(!card) return;
  if(document.fullscreenElement===card){
    try{ await document.exitFullscreen(); }catch(_error){}
  }
  card.classList.remove('player-fallback-fullscreen');
  updatePlayerFullscreenUi();
}
function togglePlayerFullscreen(){ return isPlayerFullscreenActive()?closePlayerFullscreen():openPlayerFullscreen(); }
function bindPlayerFullscreen(){
  $('#playerFullscreenBtn')?.addEventListener('click',togglePlayerFullscreen);
  $('#playerFullscreenClose')?.addEventListener('click',closePlayerFullscreen);
  document.addEventListener('fullscreenchange',()=>{
    const card=$('#playerCard');
    if(card && document.fullscreenElement!==card) card.classList.remove('player-fallback-fullscreen');
    updatePlayerFullscreenUi();
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && $('#playerCard')?.classList.contains('player-fallback-fullscreen')) closePlayerFullscreen();
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible') syncPlayerFullscreenWakeLock();
    else releasePlayerFullscreenWakeLock();
  });
  updatePlayerFullscreenUi();
}

function renderTracks(){
  const tracks = getTracks();
  if(state.currentTrack >= tracks.length) state.currentTrack = -1;
  $('#trackCount').textContent = `${tracks.length} ${tracks.length===1?'pista':'pistes'}`;
  $('#trackList').innerHTML = tracks.length ? tracks.map((track,index) => `<button class="track-row ${index===state.currentTrack?'active':''}" data-track="${index}"><span class="track-index">${String(index+1).padStart(2,'0')}</span><span class="track-main"><strong>${esc(track.title)}</strong><small>${esc(track.meta || 'Banda de la Cala')}</small></span><span class="track-length" data-duration-index="${index}">--:--</span></button>`).join('') : '<p class="empty-copy">Encara no hi ha pistes publicades.</p>';
  $$('#trackList [data-track]').forEach(btn => btn.addEventListener('click', () => loadTrack(+btn.dataset.track,true)));
  refreshTrackDurations(tracks);
}

// v0.50 · Continuïtat del PLAYER: patró Disturbing + fallback validat al laboratori.
// `ended` és el camí normal. Si Chromium retorna MEDIA_ERR_DECODE (code 3)
// en lloc d'`ended`, el fallback el tracta com un final tècnic de pista.
// En canvi automàtic NO forcem audio.load(): canviem src i cridem play() directament.
function loadTrack(index, autoplay = false){
  const tracks = getTracks();
  const player = audio();
  if(!player || !tracks.length) return;

  state.currentTrack = (index + tracks.length) % tracks.length;
  const track = tracks[state.currentTrack];
  const changed = player.dataset.track !== String(state.currentTrack) || player.dataset.trackSrc !== String(track.src||'');

  player.dataset.playlistTrack='1';
  player.preload='auto';
  if(changed){
    player.dataset.track=String(state.currentTrack);
    player.dataset.trackSrc=String(track.src||'');
    player.src=track.src;
    // Mateix patró que Disturbing Player: només load() quan NO volem autoplay.
    if(!autoplay){ try{ player.load(); }catch(_error){} }
  }

  state.playlistAudioPlaying=false;
  syncPlayerEqualizers(false);
  $('#nowPlayingTitle').textContent = track.title;
  $('#nowPlayingMeta').textContent = track.meta || 'Banda de la Cala';
  $('#miniTitle').textContent = track.title;
  $('#miniMeta').textContent = track.meta || 'PLAYER';
  $('#miniPlayer').classList.add('visible');
  $('#miniPlayer').hidden = false;
  $('#appShell')?.classList.add('has-mini-player');
  renderTracks();

  if(autoplay){
    const promise=player.play();
    if(promise && typeof promise.catch==='function') promise.catch(()=>{});
  }
}

function playerHandleEnded(){
  const player=audio();
  const tracks=getTracks();
  if(!player || !tracks.length) return;

  state.playlistAudioPlaying=false;
  syncPlayerEqualizers(false);
  syncPlayerFullscreenWakeLock();

  if(state.playbackMode==='one'){
    player.currentTime=0;
    const promise=player.play();
    if(promise && typeof promise.catch==='function') promise.catch(()=>{});
    return;
  }
  if(state.playbackMode==='random'){
    loadTrack(randomTrackIndex(tracks),true);
    return;
  }
  if(state.currentTrack < tracks.length-1){
    loadTrack(state.currentTrack+1,true);
    return;
  }
  if(state.playbackMode==='all'){
    loadTrack(0,true);
    return;
  }

  player.currentTime=0;
  setPlayIcon();
}

// v0.50 · Fallback probado en PLAYER_TEST_BANDA_v2.
// Algunas versiones de Chromium/Symphonia pueden terminar ciertos MP3 con
// MEDIA_ERR_DECODE (code 3) en lugar de emitir `ended`. En ese caso tratamos
// el error como un final técnico de pista y ejecutamos exactamente la misma
// transición del PLAYER. El lock impide un doble salto si llegan varios eventos.
let playerDecodeFallbackLock=false;
function playerHandleDecodeFallback(){
  const player=audio();
  const tracks=getTracks();
  const failedTrack=state.currentTrack;
  const mediaError=player?.error;
  if(!player || !tracks.length || mediaError?.code!==3 || failedTrack<0 || playerDecodeFallbackLock) return;

  playerDecodeFallbackLock=true;
  state.playlistAudioPlaying=false;
  syncPlayerEqualizers(false);
  setPlayIcon();

  setTimeout(()=>{
    // Solo avanzamos si seguimos en la misma pista que produjo el error.
    if(state.currentTrack===failedTrack) playerHandleEnded();
    setTimeout(()=>{ playerDecodeFallbackLock=false; },250);
  },80);
}

function playlistAudioIsAudible(){
  const player=audio();
  if(!player || player.dataset.playlistTrack!=='1' || state.currentTrack<0) return false;
  const hasAudioData = player.readyState >= 2; // HAVE_CURRENT_DATA
  return !player.paused && !player.ended && hasAudioData && !state.globalMuted && !player.muted && player.volume>0;
}

/*
 * v0.36 · Animació robusta de les barres del PLAYER.
 *
 * Les versions 0.34/0.35 activaven correctament la classe is-playing,
 * però un transform:scaleY(1)!important del CSS bloquejava el transform
 * dels keyframes. Per evitar qualsevol conflicte de cascada CSS (i donar
 * el mateix comportament a TOTS els iconos PLAYER), ara animem directament
 * la geometria SVG (y + height) amb requestAnimationFrame.
 */
let playerBarsAnimationFrame = 0;
const PLAYER_BAR_PHASES = [0.0, 1.35, 2.55, 3.8, 5.05];
const PLAYER_BAR_SPEEDS = [1.70, 1.18, 1.48, 1.02, 1.34];

function initPlayerBarGeometry(bar){
  if(bar.dataset.baseHeight) return;
  const y=Number(bar.getAttribute('y'));
  const height=Number(bar.getAttribute('height'));
  if(!Number.isFinite(y) || !Number.isFinite(height)) return;
  bar.dataset.baseY=String(y);
  bar.dataset.baseHeight=String(height);
  bar.dataset.baseBottom=String(y+height);
}

function resetPlayerBars(){
  document.querySelectorAll('.icon-playlist .bar').forEach(bar=>{
    initPlayerBarGeometry(bar);
    const y=Number(bar.dataset.baseY);
    const height=Number(bar.dataset.baseHeight);
    if(Number.isFinite(y)) bar.setAttribute('y',String(y));
    if(Number.isFinite(height)) bar.setAttribute('height',String(height));
  });
}

function animatePlayerBars(timestamp){
  if(!playlistAudioIsAudible()){
    playerBarsAnimationFrame=0;
    resetPlayerBars();
    return;
  }
  const time=timestamp/1000;
  document.querySelectorAll('.icon-playlist .bar').forEach((bar,index)=>{
    initPlayerBarGeometry(bar);
    const baseHeight=Number(bar.dataset.baseHeight);
    const bottom=Number(bar.dataset.baseBottom);
    if(!Number.isFinite(baseHeight) || !Number.isFinite(bottom)) return;
    const match=String(bar.getAttribute('class')||'').match(/\bb([1-5])\b/);
    const slot=match ? Number(match[1])-1 : index%5;
    const wave=(Math.sin((time*PLAYER_BAR_SPEEDS[slot]*Math.PI*2)+PLAYER_BAR_PHASES[slot])+1)/2;
    const scale=.28 + (.72*wave);
    const height=Math.max(2.2,baseHeight*scale);
    const y=bottom-height;
    bar.setAttribute('height',height.toFixed(3));
    bar.setAttribute('y',y.toFixed(3));
  });
  playerBarsAnimationFrame=requestAnimationFrame(animatePlayerBars);
}

function syncPlayerEqualizers(forcePlaying=null){
  const playing=forcePlaying===null ? playlistAudioIsAudible() : !!forcePlaying;
  document.querySelectorAll('.icon-playlist').forEach(icon=>icon.classList.toggle('is-playing',playing));
  document.documentElement.classList.toggle('playlist-audio-playing',playing);
  if(playing){
    if(!playerBarsAnimationFrame) playerBarsAnimationFrame=requestAnimationFrame(animatePlayerBars);
  }else{
    if(playerBarsAnimationFrame) cancelAnimationFrame(playerBarsAnimationFrame);
    playerBarsAnimationFrame=0;
    resetPlayerBars();
  }
}

function setPlayIcon(){
  const player=audio();
  const playing = !!player && player.dataset.playlistTrack==='1' && !player.paused && !player.ended && state.currentTrack >= 0;
  const markup=playing?'<span class="pause-glyph" aria-hidden="true"><i></i><i></i></span>':'<span class="play-glyph" aria-hidden="true"></span>';
  $('#playPause').innerHTML=markup;
  $('#miniPlay').innerHTML=markup;
  $('#playPause').setAttribute('aria-label',playing?'Pausar':'Reproduir');
  $('#miniPlay').setAttribute('aria-label',playing?'Pausar':'Reproduir');
  syncPlayerEqualizers();
}

function formatTime(seconds){
  if(!Number.isFinite(seconds)) return '0:00';
  const minutes = Math.floor(seconds/60);
  const secs = Math.floor(seconds%60);
  return `${minutes}:${String(secs).padStart(2,'0')}`;
}

function updatePlaybackModeButtons(){
  const map={one:'#repeatOneBtn',all:'#repeatAllBtn',random:'#randomBtn'};
  Object.entries(map).forEach(([mode,selector])=>{
    const btn=$(selector); if(!btn) return;
    const active=state.playbackMode===mode;
    btn.classList.toggle('active',active);
    btn.setAttribute('aria-pressed',active?'true':'false');
  });
}
function setPlaybackMode(mode){
  state.playbackMode = state.playbackMode===mode ? 'normal' : mode;
  updatePlaybackModeButtons();
}
function randomTrackIndex(tracks){
  if(tracks.length<=1) return 0;
  let next=state.currentTrack;
  while(next===state.currentTrack) next=Math.floor(Math.random()*tracks.length);
  return next;
}
function playNextFromMode(){ playerHandleEnded(); }
function bindPlayer(){
  const player = audio();
  if(!player) return;
  player.preload='auto';

  const toggle = () => {
    const tracks = getTracks();
    if(!tracks.length) return;
    if(state.currentTrack < 0) loadTrack(0,false);
    if(player.paused){
      const promise=player.play();
      if(promise && typeof promise.catch==='function') promise.catch(()=>{});
    }else{
      player.pause();
    }
  };

  $('#playPause').onclick = toggle;
  $('#miniPlay').onclick = toggle;
  $('#prevTrack').onclick = () => { const tracks=getTracks(); if(tracks.length) loadTrack(state.currentTrack<=0 ? tracks.length-1 : state.currentTrack-1,true); };
  $('#nextTrack').onclick = () => { const tracks=getTracks(); if(!tracks.length)return; state.playbackMode==='random'?loadTrack(randomTrackIndex(tracks),true):loadTrack((state.currentTrack+1)%tracks.length,true); };
  $('#repeatOneBtn').onclick=()=>setPlaybackMode('one');
  $('#repeatAllBtn').onclick=()=>setPlaybackMode('all');
  $('#randomBtn').onclick=()=>setPlaybackMode('random');
  updatePlaybackModeButtons();
  setPlayIcon();

  player.addEventListener('timeupdate',()=>{
    const progress = player.duration ? (player.currentTime/player.duration)*100 : 0;
    $('#seekBar').value = progress;
    $('#currentTime').textContent = formatTime(player.currentTime);
    $('#miniProgress').style.width = `${progress}%`;
  });
  player.addEventListener('loadedmetadata',()=>{
    $('#durationTime').textContent = formatTime(player.duration);
  });
  player.addEventListener('play',()=>{
    state.playlistAudioPlaying=true;
    syncPlayerEqualizers();
    setPlayIcon();
    syncPlayerFullscreenWakeLock();
  });
  player.addEventListener('playing',()=>{
    state.playlistAudioPlaying=true;
    syncPlayerEqualizers();
    setPlayIcon();
    syncPlayerFullscreenWakeLock();
  });
  player.addEventListener('pause',()=>{
    state.playlistAudioPlaying=false;
    syncPlayerEqualizers(false);
    setPlayIcon();
    syncPlayerFullscreenWakeLock();
  });
  player.addEventListener('waiting',()=>{ state.playlistAudioPlaying=false; syncPlayerEqualizers(false); syncPlayerFullscreenWakeLock(); });
  player.addEventListener('stalled',()=>{ state.playlistAudioPlaying=false; syncPlayerEqualizers(false); syncPlayerFullscreenWakeLock(); });
  player.addEventListener('canplay',()=>{ syncPlayerEqualizers(); });
  player.addEventListener('seeked',()=>{ syncPlayerEqualizers(); });
  player.addEventListener('volumechange',()=>{ syncPlayerEqualizers(); });
  player.addEventListener('emptied',()=>{ state.playlistAudioPlaying=false; setPlayIcon(); syncPlayerFullscreenWakeLock(); });
  player.addEventListener('error',()=>{
    state.playlistAudioPlaying=false;
    syncPlayerEqualizers(false);
    setPlayIcon();
    syncPlayerFullscreenWakeLock();
    playerHandleDecodeFallback();
  });

  // Final normal de pista; MEDIA_ERR_DECODE es resol al listener `error` de dalt.
  player.addEventListener('ended',playerHandleEnded);

  $('#seekBar').addEventListener('input',event => { if(player.duration) player.currentTime = (+event.target.value/100)*player.duration; });
}

function applyGlobalMute(){
  document.querySelectorAll('audio').forEach(el => { el.muted = state.globalMuted; });
  try{ bandaPlayerAudioEngine.muted=state.globalMuted; }catch(_error){}
  const btn = $('#muteBtn');
  if(btn){
    btn.classList.toggle('is-muted', state.globalMuted);
    btn.setAttribute('aria-pressed', state.globalMuted ? 'true' : 'false');
    btn.setAttribute('aria-label', state.globalMuted ? "Activar tot l'àudio de l'app" : "Silenciar tot l'àudio de l'app");
    btn.title = state.globalMuted ? "Activar tot l'àudio de l'app" : "Silenciar tot l'àudio de l'app";

  }
  syncPlayerEqualizers();
  sendToOpenMinigame({type:'BANDA_DE_LA_CALA_MINIGAME_MUTE',game:state.minigameId||'QUINA_NOTA_ES',muted:state.globalMuted});
}
function toggleGlobalMute(){
  state.globalMuted = !state.globalMuted;
  try{ localStorage.setItem('banda-de-la-cala-muted', state.globalMuted ? '1' : '0'); }catch(error){}
  applyGlobalMute();
}
function publicOnlyCopy(source){
  const clean=BandaStore.normalize(source||BandaStore.defaults());
  clean.events=(clean.events||[]).filter(event=>String(event?.type||'').toUpperCase()==='CONCERT').map(event=>({
    id:event.id||'', type:'CONCERT', title:event.title||'', date:event.date||'', time:event.time||'', place:event.place||''
  }));
  clean.dresscodes=[];
  return clean;
}
async function refreshPublishedFromNetwork(){
  if(!window.BandaStore?.fetchPublished || BandaStore.isLocalPreview?.()) return;
  const latest = await BandaStore.fetchPublished();
  refreshContent(state.authenticated?latest:publicOnlyCopy(latest));
}

function refreshContent(next){
  state.content = next || BandaStore.load();
  applyHomeHero();
  renderCalendar();
  if(state.selectedDate) selectDate(state.selectedDate);
  renderTracks();
  renderHistory();
  renderHemeroteca();
  renderMusicArchive();
  renderGames();
  if(state.authenticated) renderUserDemos();
  if(state.authenticated) renderUserPassacarrers();
  syncPlayerVisualCarousel();
}

function bindContentUpdates(){
  if(window.BandaStore?.isLocalPreview?.()){
    window.addEventListener('banda-content-changed',event=>refreshContent(event.detail));
  }
}


function remoteContentReady(content){
  if(!content) return false;
  if(content.settings?.supabaseInitialized) return true;
  return ['events','tracks','dresscodes','historicItems','hemerotecaItems'].some(key=>Array.isArray(content[key]) && content[key].length>0) || !!content.settings?.homeHeroImage;
}

async function initSupabaseContent(){
  if(!window.BandaSupabase?.enabled){
    await refreshPublishedFromNetwork();
    return;
  }
  try{
    const remote=await BandaSupabase.loadContent({publicOnly:!state.authenticated});
    if(remoteContentReady(remote)){
      BandaStore.cacheRemote?.(remote);
      refreshContent(remote);
    }else{
      await refreshPublishedFromNetwork();
    }
    BandaSupabase.subscribeContent(next=>{
      if(!remoteContentReady(next)) return;
      BandaStore.cacheRemote?.(next);
      refreshContent(next);
    },{publicOnly:!state.authenticated});
  }catch(error){
    console.warn('Supabase no disponible; utilitzant caché/publicat.',error);
    await refreshPublishedFromNetwork();
  }
}

function roleLabel(role){
  return ({admin:'USER ADMIN',gestor:'USER GESTOR',standard:'USER STANDARD'})[role] || 'USER';
}

function renderUserAvatar(){
  const key=currentAvatarKey();
  const avatar=AVAILABLE_AVATARS.find(item=>item.key===key) || avatarFromKey(key);
  const img=$('#userProfileAvatar'), fallback=$('#userProfileAvatarFallback');
  if(!img||!fallback) return;
  if(!avatar){ img.hidden=true; img.removeAttribute('src'); fallback.hidden=false; return; }
  img.hidden=false; fallback.hidden=true;
  img.onerror=()=>{img.hidden=true;fallback.hidden=false;};
  img.onload=()=>{img.hidden=false;fallback.hidden=true;};
  img.src=avatar.src;
}

function renderAvatarChoices(){
  const host=$('#avatarChoices'); if(!host) return;
  const selected=currentAvatarKey();
  host.innerHTML=AVAILABLE_AVATARS.map(avatar=>`<label class="avatar-choice"><input type="radio" name="profileAvatar" value="${esc(avatar.key)}" ${selected===avatar.key?'checked':''}/><span class="avatar-choice-frame"><img src="${esc(avatar.src)}" alt="${esc(avatar.label)}" onerror="this.classList.add('avatar-missing')" /><span>${esc(avatar.label)}</span></span></label>`).join('');
}

function youtubeVideoId(url){
  const raw=String(url||'').trim();
  if(!raw) return '';
  try{
    const parsed=new URL(raw,/^https?:/i.test(raw)?undefined:'https://www.youtube.com');
    const host=parsed.hostname.replace(/^www\./,'').toLowerCase();
    if(host==='youtu.be') return parsed.pathname.split('/').filter(Boolean)[0]||'';
    if(host.endsWith('youtube.com')){
      if(parsed.searchParams.get('v')) return parsed.searchParams.get('v')||'';
      const parts=parsed.pathname.split('/').filter(Boolean);
      if(['shorts','embed','live'].includes(parts[0])) return parts[1]||'';
    }
  }catch(_error){}
  return '';
}

let demoYoutubeApiPromise=null;
let demoYoutubePlayer=null;
let demoWakeLock=null;
let demoVideoIsPlaying=false;

function demoThumbnail(videoId){
  return videoId?`https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`:'';
}
function loadYoutubeIframeApi(){
  if(window.YT?.Player) return Promise.resolve(window.YT);
  if(demoYoutubeApiPromise) return demoYoutubeApiPromise;
  demoYoutubeApiPromise=new Promise((resolve,reject)=>{
    const previous=window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady=()=>{
      try{ if(typeof previous==='function') previous(); }catch(_error){}
      resolve(window.YT);
    };
    const existing=document.querySelector('script[data-band-youtube-api]');
    if(existing){
      const started=Date.now();
      const timer=setInterval(()=>{
        if(window.YT?.Player){ clearInterval(timer); resolve(window.YT); }
        else if(Date.now()-started>12000){ clearInterval(timer); reject(new Error('YOUTUBE_API_TIMEOUT')); }
      },100);
      return;
    }
    const script=document.createElement('script');
    script.src='https://www.youtube.com/iframe_api';
    script.async=true;
    script.dataset.bandYoutubeApi='1';
    script.onerror=()=>reject(new Error('YOUTUBE_API_LOAD'));
    document.head.appendChild(script);
  });
  return demoYoutubeApiPromise;
}
async function requestDemoWakeLock(){
  if(!demoVideoIsPlaying || document.visibilityState!=='visible' || !('wakeLock' in navigator)) return;
  try{
    if(demoWakeLock && !demoWakeLock.released) return;
    demoWakeLock=await navigator.wakeLock.request('screen');
    demoWakeLock.addEventListener('release',()=>{demoWakeLock=null;},{once:true});
  }catch(error){
    console.info('DEMOS: wake lock no disponible',error);
  }
}
async function releaseDemoWakeLock(){
  const lock=demoWakeLock;
  demoWakeLock=null;
  if(lock && !lock.released){
    try{ await lock.release(); }catch(_error){}
  }
}
function handleDemoPlayerState(event){
  const stateValue=event?.data;
  const YT=window.YT;
  if(!YT?.PlayerState) return;
  if(stateValue===YT.PlayerState.PLAYING){
    demoVideoIsPlaying=true;
    requestDemoWakeLock();
  }else if(stateValue===YT.PlayerState.PAUSED || stateValue===YT.PlayerState.ENDED || stateValue===YT.PlayerState.CUED || stateValue===YT.PlayerState.UNSTARTED){
    demoVideoIsPlaying=false;
    releaseDemoWakeLock();
  }
}
async function openDemoPlayer(videoId,title=''){
  const modal=$('#demoPlayerModal'), host=$('#demoPlayerHost'), titleEl=$('#demoPlayerTitle');
  if(!modal||!host||!videoId) return;
  modal.hidden=false;
  document.body.classList.add('demo-video-open');
  if(titleEl) titleEl.textContent=String(title||'').trim()||'DEMO';
  host.innerHTML='<div class="demo-player-loading">CARREGANT VÍDEO…</div>';
  demoVideoIsPlaying=false;
  await releaseDemoWakeLock();
  try{
    const YT=await loadYoutubeIframeApi();
    if(demoYoutubePlayer?.destroy){ try{demoYoutubePlayer.destroy();}catch(_error){} }
    host.innerHTML='<div id="demoYoutubePlayer"></div>';
    demoYoutubePlayer=new YT.Player('demoYoutubePlayer',{
      videoId,
      width:'100%',
      height:'100%',
      playerVars:{playsinline:1,rel:0,modestbranding:1},
      events:{
        onStateChange:handleDemoPlayerState,
        onError:()=>{ const loading=$('#demoPlayerHost'); if(loading) loading.innerHTML='<div class="demo-player-error">No s’ha pogut reproduir aquest vídeo.</div>'; }
      }
    });
  }catch(error){
    console.warn('DEMOS: no s’ha pogut carregar el reproductor',error);
    host.innerHTML='<div class="demo-player-error">No s’ha pogut carregar el reproductor de YouTube.</div>';
  }
}
async function closeDemoPlayer(){
  demoVideoIsPlaying=false;
  await releaseDemoWakeLock();
  if(demoYoutubePlayer?.destroy){ try{demoYoutubePlayer.destroy();}catch(_error){} }
  demoYoutubePlayer=null;
  const host=$('#demoPlayerHost'); if(host) host.innerHTML='';
  const modal=$('#demoPlayerModal'); if(modal) modal.hidden=true;
  document.body.classList.remove('demo-video-open');
}

// v1.160: repertori de passacarrers gestionat des de l'EDITOR i publicat a Supabase.
function renderUserPassacarrers(){
  const host=$('#userPassacarrersList');
  if(!host) return;
  const fallback=['Amparito Roca','Patumaire','Xàbia','No lo olvido','El Bequetero','Pepe el fester'];
  const configured=state.content?.settings?.passacarrers;
  // La propietat absent indica una instal·lació anterior; la cadena buida és una llista buidada expressament.
  const text=typeof configured==='string'?configured:fallback.join('\n');
  const pieces=text.split(/\r?\n/).map(piece=>piece.trim()).filter(Boolean);
  host.replaceChildren();
  for(const piece of pieces){
    const line=document.createElement('div');
    line.textContent=piece;
    host.append(line);
  }
}

function renderUserDemos(){
  const host=$('#userDemosList'), box=$('#userDemosBox'); if(!host||!box) return;
  const visible=state.content?.settings?.demosVisible !== false;
  box.hidden=!visible;
  if(!visible){ box.open=false; host.innerHTML=''; return; }
  const concertName=String(state.content?.settings?.demosConcertName||'').trim().toLocaleUpperCase('ca-ES');
  const heading=$('#userDemosHeading');
  if(heading){
    heading.innerHTML=`<span class="user-demos-heading-label">DEMOS PROPER CONCERT:</span>${concertName?`<span class="user-demos-heading-concert">${esc(concertName)}</span>`:''}`;
  }
  const demos=(state.content?.demos||[]).filter(item=>item?.url);
  host.innerHTML=demos.length?demos.map((item,index)=>{
    const videoId=item.videoId||youtubeVideoId(item.url);
    if(!videoId) return '';
    const title=String(item.title||'').trim();
    const label=title||`Demo ${index+1}`;
    const thumb=demoThumbnail(videoId);
    return `<button class="user-demo-item" type="button" data-demo-play="${esc(videoId)}" data-demo-title="${esc(label)}" aria-label="Reproduir ${esc(label)}">${title?`<strong class="user-demo-title">${esc(title)}</strong>`:''}<span class="user-demo-thumb">${thumb?`<img loading="lazy" src="${esc(thumb)}" alt="" />`:''}<span class="user-demo-play" aria-hidden="true">▶</span></span></button>`;
  }).join(''):'<p class="user-demos-empty">Encara no hi ha demos preparades per al proper concert.</p>';
  $$('[data-demo-play]').forEach(btn=>btn.addEventListener('click',()=>openDemoPlayer(btn.dataset.demoPlay||'',btn.dataset.demoTitle||'')));
}


function bindDemoPlayer(){
  $('#closeDemoPlayerBtn')?.addEventListener('click',closeDemoPlayer);
  $('#demoPlayerBackdrop')?.addEventListener('click',closeDemoPlayer);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && !$('#demoPlayerModal')?.hidden) closeDemoPlayer();
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible' && demoVideoIsPlaying) requestDemoWakeLock();
  });
}

// v1.175 · Correu públic d'aportacions. Sense registre ni dades escrites a Supabase.
const guestMediaCopyEmailBtn=$('#guestMediaCopyEmailBtn');
guestMediaCopyEmailBtn?.addEventListener('click',async ()=>{
  const email='viandavisual@gmail.com';
  const status=$('#guestMediaCopyStatus');
  let copied=false;
  try{
    if(navigator.clipboard?.writeText){
      await navigator.clipboard.writeText(email);
      copied=true;
    }
  }catch(_error){}
  if(!copied){
    const field=document.createElement('textarea');
    field.value=email;
    field.setAttribute('readonly','');
    field.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(field);
    field.focus();field.select();
    try{copied=document.execCommand('copy')}catch(_error){}
    field.remove();
  }
  if(status)status.textContent=copied?'EMAIL COPIAT!':'Selecciona i copia el correu que apareix a la caixa.';
  if(!copied)document.querySelector('.guest-media-email')?.focus();
});

function renderUserSection(){
  const login=$('#userLoginCard'), profile=$('#userProfileCard');
  if(!login||!profile) return;
  login.hidden=state.authenticated;
  const guestMedia=$('#guestMediaContributionCard');
  if(guestMedia) guestMedia.hidden=state.authenticated;
  profile.hidden=!state.authenticated;
  if(!state.authenticated) return;
  $('#userProfileName').textContent=currentUserDisplayName();
  $('#userProfileEmail').textContent=state.session?.user?.email || state.profile?.email || '';
  $('#userProfileRole').textContent=roleLabel(state.profile?.role);
  const nameInput=$('#profileDisplayName'); if(nameInput) nameInput.value=currentUserDisplayName();
  const suggestionUser=$('#suggestionUserName'); if(suggestionUser) suggestionUser.value=currentUserDisplayName();
  const selectedGender=currentUserGender();
  $$('[data-profile-gender]').forEach(btn=>{ const active=btn.dataset.profileGender===selectedGender; btn.classList.toggle('selected',active); btn.setAttribute('aria-pressed',active?'true':'false'); });
  renderAvatarChoices();
  renderUserAvatar();
  renderUserDemos();
  renderUserPassacarrers();
  const needsPassword=onboardingRequiresPassword();
  const temp=$('#onboardingOpenBtn');
  if(temp){
    // v1.178: no mostrar una invitació errònia fins a conèixer la subscripció REAL.
    // El permís 'granted' no equival a una subscripció PUSH registrada.
    temp.hidden=true;
    temp.textContent=needsPassword
      ?'HAS DE COMPLETAR EL TEU REGISTRE. PREM AQUÍ.'
      :'CONFIGURA LES NOTIFICACIONS I LA INSTAL·LACIÓ. PREM AQUÍ.';
    if(!passwordRecoveryRequested()){
      if(needsPassword){
        temp.hidden=false;
      }else{
        const expectedUserId=onboardingUserId();
        const isCurrent=()=>state.authenticated && onboardingUserId()===expectedUserId;
        // Si les notificacions ja s'han activat en aquest navegador/dispositiu,
        // no cal mostrar cap assistent, fins i tot si el mode instal·lat no és
        // detectable amb display-mode (casos d'APK/TWA i navegadors externs).
        const currentCheck=(window.BandaPush?.hasActiveSubscription?.() ?? Promise.resolve(false));
        Promise.resolve(currentCheck).then(active=>{
          if(!isCurrent())return;
          // Si hi ha subscripció PUSH vàlida, no oferim el procés una altra vegada.
          // Si no n'hi ha, oferim l'assistent (mai la caixa PUSH antiga).
          temp.hidden=!!active;
        }).catch(()=>{if(isCurrent())temp.hidden=false;});
      }
    }
  }
  const passwordDetails=$('#passwordDetails');
  // El canvi de contrasenya ordinari continua disponible, però ja no s'obre automàticament.
  const driveBox=$('#userDriveBox');
  if(driveBox) driveBox.hidden=needsPassword;
}

async function reloadAuthAwareContent(){
  renderNavigation();
  renderHome();
  renderUserSection();
  await initSupabaseContent();
}

async function establishAppSession(session){
  state.session=session||null;
  state.authenticated=!!session;
  state.profile=null;
  if(session){
    try{ state.profile=await BandaSupabase.getMyProfile(); }catch(error){ console.warn('No s’ha pogut carregar el perfil',error); }
  }
  await reloadAuthAwareContent();
}

function passwordRecoveryRequested(){
  const params=new URLSearchParams(location.search);
  return params.get('recovery')==='password';
}

function passwordRecoveryRedirectUrl(){
  const url=new URL(location.href);
  url.search='';
  url.hash='';
  url.searchParams.set('view','user');
  url.searchParams.set('recovery','password');
  return url.href;
}

function clearPasswordRecoveryUrl(){
  try{
    const url=new URL(location.href);
    url.searchParams.delete('recovery');
    url.searchParams.set('view','user');
    history.replaceState({},'',url.href);
  }catch(_error){}
}

function bindUserAuth(){
  $('#openPasswordRecoveryBtn')?.addEventListener('click',()=>{
    const box=$('#passwordRecoveryBox');
    const email=$('#passwordRecoveryEmail');
    const loginEmail=$('#userLoginEmail')?.value?.trim() || '';
    if(email) email.value=loginEmail;
    if(box) box.hidden=false;
    $('#passwordRecoveryStatus').textContent='';
    setTimeout(()=>email?.focus(),0);
  });
  $('#closePasswordRecoveryBtn')?.addEventListener('click',()=>{
    const box=$('#passwordRecoveryBox');
    if(box) box.hidden=true;
    $('#passwordRecoveryStatus').textContent='';
  });
  $('#passwordRecoveryForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const status=$('#passwordRecoveryStatus');
    const email=$('#passwordRecoveryEmail').value.trim();
    if(!email){ status.textContent='Cal indicar un email.'; return; }
    status.textContent='Enviant…';
    try{
      await BandaSupabase.requestPasswordReset(email,passwordRecoveryRedirectUrl());
      status.textContent='Si aquest email correspon a un USER registrat, rebràs un missatge amb l’enllaç per recuperar l’accés.';
    }catch(error){
      console.error(error);
      status.textContent='No s’ha pogut enviar la sol·licitud. Torna-ho a provar d’aquí a uns minuts.';
    }
  });
  $('#userLoginForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const status=$('#userLoginStatus');
    const email=$('#userLoginEmail').value.trim();
    const password=$('#userLoginPassword').value;
    status.textContent='Entrant…';
    try{
      const session=await BandaSupabase.signIn(email,password);
      $('#userLoginPassword').value='';
      await establishAppSession(session);
      status.textContent='';
      switchView('user',false);
      if(onboardingRequiresPassword()) openOnboardingWizard();
    }catch(error){
      console.error(error);
      status.textContent='Email o contrasenya incorrectes, o el compte encara no està validat.';
    }
  });
  $('#userLogoutBtn')?.addEventListener('click',async()=>{
    if(window.BandaTuner?.isOpen?.()) await window.BandaTuner.close();
    if(window.BandaMetronome?.isOpen?.()) await window.BandaMetronome.close();
    try{ await window.BandaPush?.releaseCurrentDevice?.(); }catch(_error){}
    try{ await BandaSupabase.signOut(); }catch(_error){}
    state.session=null; state.profile=null; state.authenticated=false;
    state.currentView='home'; state.viewHistory=[];
    await reloadAuthAwareContent();
    $$('.view').forEach(view=>view.classList.toggle('active',view.dataset.view==='home'));
    updateHeader('home');
  });
  $('#avatarProfileForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const status=$('#avatarProfileStatus');
    const avatarKey=document.querySelector('input[name="profileAvatar"]:checked')?.value || '';
    status.textContent='Desant avatar…';
    try{
      state.profile=await BandaSupabase.updateOwnProfile({name:currentUserDisplayName(),avatarKey});
      renderNavigation(); renderHome(); renderUserSection(); updateHeader(state.currentView);
      const avatarDetails=$('#avatarProfileDetails'); if(avatarDetails) avatarDetails.open=false;
      status.textContent='Avatar actualitzat.';
    }catch(error){ console.error(error); status.textContent='No s’ha pogut actualitzar l’avatar.'; }
  });
  $('#nameProfileForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const status=$('#nameProfileStatus');
    const name=$('#profileDisplayName').value.trim().toLocaleUpperCase('ca-ES');
    if(!name){ status.textContent='Cal indicar un nom.'; return; }
    status.textContent='Desant nom…';
    try{
      state.profile=await BandaSupabase.updateOwnProfile({name,avatarKey:currentAvatarKey()});
      renderNavigation(); renderHome(); renderUserSection();
      status.textContent='Nom actualitzat.';
    }catch(error){ console.error(error); status.textContent='No s’ha pogut actualitzar el nom.'; }
  });
  $$('[data-profile-gender]').forEach(btn=>btn.addEventListener('click',async()=>{
    const status=$('#genderProfileStatus');
    const gender=btn.dataset.profileGender;
    if(!state.authenticated || !['male','female','other'].includes(gender)) return;
    if(status) status.textContent='Desant…';
    try{
      await BandaSupabase.updateOwnGender(gender);
      state.session=await BandaSupabase.session();
      renderHome(); renderUserSection();
      if(status) status.textContent='Preferència actualitzada.';
    }catch(error){ console.error(error); if(status) status.textContent='No s’ha pogut actualitzar la preferència.'; }
  }));
  $('#changePasswordForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const status=$('#changePasswordStatus');
    const password=$('#newUserPassword').value;
    const repeat=$('#repeatUserPassword').value;
    if(password.length<8){status.textContent='La contrasenya ha de tenir almenys 8 caràcters.';return;}
    if(password!==repeat){status.textContent='Les dues contrasenyes no coincideixen.';return;}
    const initialSetup=!!state.profile?.must_change_password;
    const recovery=passwordRecoveryRequested();
    status.textContent=recovery?'Restablint la contrasenya…':(initialSetup?'Configurant la teva contrasenya…':'Canviant contrasenya…');
    try{
      await BandaSupabase.updatePassword(password);
      $('#newUserPassword').value=''; $('#repeatUserPassword').value='';
      state.profile=await BandaSupabase.getMyProfile();
      // v0.95 · En completar el registre, COMPTE NOU ha de desaparèixer immediatament.
      // La RPC ja persisteix el canvi; aquest fallback evita que una resposta de perfil
      // momentàniament desfasada mantingui l'avís visible en la mateixa sessió.
      if(initialSetup && state.profile) state.profile.must_change_password=false;
      try{localStorage.setItem('banda-password-completed:'+String(state.session?.user?.id||''),'yes')}catch(_){}
      renderUserSection();
      const details=$('#passwordDetails'); if(details) details.open=false;
      if(recovery) clearPasswordRecoveryUrl();
      status.textContent=recovery?'Contrasenya restablerta correctament. Conserves el mateix compte i tot el teu progrés.':(initialSetup?'Contrasenya creada correctament. El teu compte ja està preparat.':'Contrasenya actualitzada correctament.');
    }catch(error){ console.error(error); status.textContent='No s’ha pogut canviar la contrasenya.'; }
  });

  function scrollElementBelowTopbar(element, extraOffset = 12){
    if(!element) return;
    const topbar=document.querySelector('.topbar');
    const topbarHeight=topbar ? topbar.getBoundingClientRect().height : 0;
    const styles=topbar ? getComputedStyle(topbar) : null;
    const stickyOffset=topbarHeight + (styles ? (Number.parseFloat(styles.marginBottom||'0')||0) : 0) + extraOffset;
    const absoluteTop=window.scrollY + element.getBoundingClientRect().top;
    const target=Math.max(0, absoluteTop - stickyOffset);
    window.scrollTo({top:target, behavior:'smooth'});
  }

  function closeUserRow3Panels(exceptId=''){
    [
      {box:'#archiveUploadBox',btn:'#openArchiveUploadBtn'},
      {box:'#userOptionsBox',btn:'#openUserOptionsBtn'},
      {box:'#suggestionBox',btn:'#openSuggestionBoxBtn'}
    ].forEach(item=>{
      if(item.box===exceptId) return;
      const box=$(item.box), btn=$(item.btn);
      if(box) box.hidden=true;
      if(btn) btn.setAttribute('aria-expanded','false');
    });
  }

  function anchorUserRow3(){
    const row=document.querySelector('.user-tools-grid-secondary');
    if(row) requestAnimationFrame(()=>scrollElementBelowTopbar(row,14));
  }

  $('#openSuggestionBoxBtn')?.addEventListener('click',()=>{
    const box=$('#suggestionBox'), btn=$('#openSuggestionBoxBtn'); if(!box) return;
    closeUserRow3Panels('#suggestionBox');
    const willOpen=box.hidden; box.hidden=!willOpen;
    if(btn) btn.setAttribute('aria-expanded',willOpen?'true':'false');
    const status=$('#suggestionStatus'); if(status) status.textContent='';
    const user=$('#suggestionUserName'); if(user) user.value=currentUserDisplayName();
    if(willOpen) anchorUserRow3();
  });
  $('#closeSuggestionBoxBtn')?.addEventListener('click',()=>{
    const box=$('#suggestionBox'), btn=$('#openSuggestionBoxBtn'); if(box) box.hidden=true;
    if(btn) btn.setAttribute('aria-expanded','false');
    const status=$('#suggestionStatus'); if(status) status.textContent='';
  });
  $('#suggestionForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const form=event.currentTarget, status=$('#suggestionStatus');
    const text=String($('#suggestionText')?.value||'').trim();
    if(!state.authenticated){ if(status) status.textContent='Cal iniciar sessió.'; return; }
    if(!text){ if(status) status.textContent='Escriu un suggeriment abans d’enviar-lo.'; return; }
    const submitBtn=form?.querySelector('button[type="submit"]'); if(submitBtn) submitBtn.disabled=true;
    if(status) status.textContent='Enviant suggeriment…';
    try{
      await BandaSupabase.createSuggestion(text);
      form?.reset();
      const user=$('#suggestionUserName'); if(user) user.value=currentUserDisplayName();
      if(status) status.textContent='Suggeriment enviat correctament. Gràcies!';
    }catch(error){
      console.error(error);
      if(status) status.textContent=String(error?.message||'')==='SUGGESTION_TOO_LONG'?'El suggeriment és massa llarg.':'No s’ha pogut enviar el suggeriment. Comprova que s’ha aplicat l’actualització v0.88 de Supabase.';
    }finally{ if(submitBtn) submitBtn.disabled=false; }
  });

  $('#openArchiveUploadBtn')?.addEventListener('click',()=>{
    const box=$('#archiveUploadBox'), btn=$('#openArchiveUploadBtn'); if(!box) return;
    closeUserRow3Panels('#archiveUploadBox');
    const willOpen=box.hidden; box.hidden=!willOpen;
    if(btn) btn.setAttribute('aria-expanded',willOpen?'true':'false');
    $('#archiveUploadStatus').textContent='';
    if(willOpen) anchorUserRow3();
  });
  $('#closeArchiveUploadBtn')?.addEventListener('click',()=>{
    const box=$('#archiveUploadBox'), btn=$('#openArchiveUploadBtn'); if(box) box.hidden=true;
    if(btn) btn.setAttribute('aria-expanded','false');
    $('#archiveUploadStatus').textContent='';
  });

  $('#openUserOptionsBtn')?.addEventListener('click',()=>{
    const box=$('#userOptionsBox'), btn=$('#openUserOptionsBtn'); if(!box) return;
    closeUserRow3Panels('#userOptionsBox');
    const willOpen=box.hidden; box.hidden=!willOpen;
    if(btn) btn.setAttribute('aria-expanded',willOpen?'true':'false');
    if(willOpen) anchorUserRow3();
  });
  $('#closeUserOptionsBtn')?.addEventListener('click',()=>{
    const box=$('#userOptionsBox'), btn=$('#openUserOptionsBtn'); if(box) box.hidden=true;
    if(btn) btn.setAttribute('aria-expanded','false');
  });
  const syncArchiveTypeButtons=()=>{
    const current=$('#archiveUploadType')?.value||'photo';
    document.querySelectorAll('[data-archive-type]').forEach(btn=>{
      const active=btn.getAttribute('data-archive-type')===current;
      btn.classList.toggle('is-active',active);
      btn.setAttribute('aria-pressed',active?'true':'false');
    });
  };
  document.querySelectorAll('[data-archive-type]').forEach(btn=>btn.addEventListener('click',()=>{
    const select=$('#archiveUploadType');
    if(select) select.value=btn.getAttribute('data-archive-type')||'photo';
    syncArchiveTypeButtons();
  }));
  $('#archiveUploadType')?.addEventListener('change',syncArchiveTypeButtons);
  syncArchiveTypeButtons();

  $('#archiveUploadFile')?.addEventListener('change',event=>{
    const preview=$('#archiveUploadPreview');
    const file=event.target.files?.[0];
    const fileName=$('#archiveUploadFileName');
    if(!preview) return;
    if(preview.dataset.objectUrl){ try{URL.revokeObjectURL(preview.dataset.objectUrl);}catch(_error){} preview.dataset.objectUrl=''; }
    if(!file){
      if(fileName) fileName.textContent='Encara no has seleccionat cap arxiu.';
      preview.hidden=true; preview.innerHTML=''; return;
    }
    if(fileName) fileName.textContent=`${file.name} · ${Math.max(.1,file.size/1024/1024).toFixed(1)} MB`;
    const url=URL.createObjectURL(file); preview.dataset.objectUrl=url;
    preview.innerHTML=`<img src="${esc(url)}" alt="Previsualització del material" /><small>${esc(file.name)} · ${Math.max(.1,file.size/1024/1024).toFixed(1)} MB</small>`;
    preview.hidden=false;
  });
  $('#archiveUploadForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const status=$('#archiveUploadStatus');
    if(!state.authenticated){ status.textContent='Cal iniciar sessió.'; return; }
    const file=$('#archiveUploadFile')?.files?.[0];
    const year=Number.parseInt($('#archiveUploadYear')?.value,10);
    const month=Number.parseInt($('#archiveUploadMonth')?.value,10)||'';
    const day=Number.parseInt($('#archiveUploadDay')?.value,10)||'';
    if(!file){ status.textContent='Selecciona una imatge.'; return; }
    if(!Number.isInteger(year)){ status.textContent='L’any és obligatori.'; return; }
    if(month!==''&&(month<1||month>12)){ status.textContent='El mes no és vàlid.'; return; }
    if(day!==''&&(day<1||day>31)){ status.textContent='El dia no és vàlid.'; return; }
    if(day!==''&&month===''){ status.textContent='Per indicar el dia, selecciona també el mes.'; return; }
    if(month!==''&&day!==''){
      const check=new Date(year,month-1,day);
      if(check.getFullYear()!==year||check.getMonth()!==month-1||check.getDate()!==day){ status.textContent='La data indicada no existeix.'; return; }
    }
    status.textContent='Enviant material…';
    // Guardem la referència al formulari abans de qualsevol await. En un listener async,
    // Event.currentTarget pot passar a null quan es reprèn l'execució després de l'await.
    const form=event.currentTarget;
    const submitBtn=form?.querySelector('button[type="submit"]'); if(submitBtn) submitBtn.disabled=true;
    try{
      await BandaSupabase.createArchiveSubmission(file,{
        mediaType:$('#archiveUploadType').value,year,month,day,
        title:$('#archiveUploadTitle').value,
        description:$('#archiveUploadDescription').value,
        authorSource:$('#archiveUploadAuthor').value
      });
      const preview=$('#archiveUploadPreview');
      if(preview?.dataset.objectUrl){ try{URL.revokeObjectURL(preview.dataset.objectUrl);}catch(_error){} }
      form?.reset();
      if(preview){preview.hidden=true;preview.innerHTML='';preview.dataset.objectUrl='';}
      const fileName=$('#archiveUploadFileName'); if(fileName) fileName.textContent='Encara no has seleccionat cap arxiu.';
      syncArchiveTypeButtons();
      status.textContent='Material enviat correctament. Queda pendent de revisió per un GESTOR o ADMIN.';
    }catch(error){
      console.error(error);
      const code=String(error?.message||'');
      status.textContent=code==='FILE_TOO_LARGE'?'La imatge supera el límit de 20 MB.':(code==='IMAGE_REQUIRED'?'Només es poden enviar imatges.':'No s’ha pogut enviar el material. Torna-ho a provar.');
    }finally{ if(submitBtn) submitBtn.disabled=false; }
  });
}

// v1.177 · Assistència d'alta: progressió per rol/estat real del perfil.
// La marca local només reflecteix la configuració anterior; mai no crea comptes.
let onboardingVisible=false;
let onboardingStep='';
let onboardingPromptedForUser='';
let onboardingStartedWithPassword=false;
let onboardingPushRetryAvailable=false;
let onboardingPushVerified=false;
function onboardingUserId(){return String(state.session?.user?.id||'');}
function onboardingRequiresPassword(){
  const id=onboardingUserId();
  if(!id||!state.authenticated||passwordRecoveryRequested())return false;
  let done=false;try{done=localStorage.getItem('banda-password-completed:'+id)==='yes'}catch(_error){}
  return !!state.profile?.must_change_password && !done && String(state.profile?.role||'').toLowerCase()!=='admin';
}
function onboardingPushSupported(){return window.isSecureContext && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;}
function onboardingPushIsActive(){return onboardingPushSupported() && Notification.permission==='granted';}
function onboardingNeedsInstallBeforePush(){
  return appDeviceInfo().ios && !appIsStandalone();
}
function onboardingWizardStep(step){
  onboardingStep=step;
  for(const name of ['Password','Notifications','Install']){
    const el=$('#onboarding'+name+'Step');if(el)el.hidden=name.toLowerCase()!==step;
  }
  const title=$('#onboardingTitle'), progress=$('#onboardingProgress');
  if(progress)progress.textContent=onboardingStartedWithPassword?(step==='password'?'PAS 1 / 3':step==='notifications'?'PAS 2 / 3':'PAS 3 / 3'):(step==='notifications'?'PAS 1 / 2':'PAS 2 / 2');
  if(title)title.textContent=step==='password'?'JA QUASI HO TENS!':step==='notifications'?'NOTIFICACIONS':'INSTAL·LA L’APP';
  if(step==='notifications'){
    onboardingPushRetryAvailable=false;
    onboardingPushVerified=false;
    refreshOnboardingNotificationStatus();
    window.BandaPush?.hasActiveSubscription?.().then(active=>{
      if(!onboardingVisible||onboardingStep!=='notifications')return;
      onboardingPushVerified=!!active;refreshOnboardingNotificationStatus();
    }).catch(()=>{});
  }
  if(step==='install'){
    const install=$('#onboardingInstallBtn');if(install)install.hidden=appIsStandalone();
  }
}
function refreshOnboardingNotificationStatus(){
  const info=$('#onboardingNotificationsInfo'),button=$('#onboardingEnablePush'),next=$('#onboardingNotificationsNext');
  if(!info||!button||!next)return;
  let text='';let showNext=false;
  if(onboardingPushVerified){
    text='Les notificacions estan activades en aquest dispositiu. Pots continuar.';showNext=true;
  }else if(onboardingNeedsInstallBeforePush()){
    text='A iPhone cal instal·lar primer l’APP a la pantalla d’inici. Podràs activar els avisos des d’USUARI quan l’obris instal·lada.';
    showNext=true;
  }else if(!onboardingPushSupported()){
    text='Aquest navegador no permet activar notificacions ara mateix. Podràs fer-ho més endavant des d’USUARI si utilitzes un dispositiu compatible.';
    showNext=true;
  }else if(Notification.permission==='denied'){
    text='El permís està bloquejat. Pots canviar-lo als ajustos del dispositiu i activar-lo després des d’USUARI.';
    showNext=true;
  }else if(onboardingPushRetryAvailable){
    text='No s’han pogut activar ara mateix. Podràs tornar-ho a provar des d’USUARI més endavant.';showNext=true;
  }else if(Notification.permission==='granted' && window.BandaPush?.hasConfiguredVapid?.()===false){
    text='El navegador ja ha autoritzat les notificacions, però falta configurar la clau pública PUSH al projecte. L’administrador haurà de completar aquesta configuració abans que funcionin els avisos remots.';
    showNext=true; // No bloquegem el registre per un problema del servidor.
  }else{
    text=Notification.permission==='granted'?'El permís del sistema està concedit; falta acabar de registrar aquest dispositiu per rebre avisos.':'Prem el botó per autoritzar els avisos d’assaigs i concerts.';
  }
  info.textContent=text;
  button.hidden=showNext;
  next.hidden=!showNext;
}
function openOnboardingWizard(){
  if(!state.authenticated||!onboardingUserId()||passwordRecoveryRequested())return;
  const overlay=$('#onboardingOverlay');if(!overlay)return;
  const needsPassword=onboardingRequiresPassword();
  // L'estat PUSH es comprova en obrir el pas; no bloquegem el botó amb permisos antics.
  onboardingVisible=true;
  onboardingStartedWithPassword=needsPassword;
  overlay.hidden=false;overlay.setAttribute('aria-hidden','false');
  document.body.classList.add('onboarding-active');
  $('#onboardingPasswordSuccess').hidden=true;
  $('#onboardingPasswordForm').hidden=false;
  $('#onboardingPasswordIntro').hidden=false;
  $('#onboardingPasswordStatus').textContent='';
  onboardingWizardStep(needsPassword?'password':'notifications');
}
function closeOnboardingWizard(){
  onboardingVisible=false;
  const overlay=$('#onboardingOverlay');if(overlay){overlay.hidden=true;overlay.setAttribute('aria-hidden','true');}
  document.body.classList.remove('onboarding-active');
  try{localStorage.setItem('banda-onboarding-viewed:'+onboardingUserId(),'yes')}catch(_error){}
  window.BandaPush?.refresh?.();
  renderUserSection();
}
function maybeLaunchOnboardingAfterIntro(){
  if(!state.authenticated||!onboardingRequiresPassword()||passwordRecoveryRequested())return;
  const id=onboardingUserId();
  if(!id||onboardingPromptedForUser===id)return;
  onboardingPromptedForUser=id;
  openOnboardingWizard();
}
function bindOnboardingWizard(){
  $('#onboardingOpenBtn')?.addEventListener('click',openOnboardingWizard);
  $('#onboardingPasswordForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!onboardingRequiresPassword())return;
    const status=$('#onboardingPasswordStatus');const save=$('#onboardingSavePassword');
    const pass=$('#onboardingPassword').value,repeat=$('#onboardingRepeat').value;
    if(pass.length<8){status.textContent='La contrasenya ha de tenir almenys 8 caràcters.';return;}
    if(pass!==repeat){status.textContent='Les dues contrasenyes no coincideixen.';return;}
    save.disabled=true;status.textContent='Desant i comprovant el compte…';
    try{
      await BandaSupabase.updatePassword(pass);
      const verified=await BandaSupabase.getMyProfile();
      // Si falla la RPC del servidor, no considerem el registre complet.
      if(!verified || verified.must_change_password){
        status.textContent='Contrasenya desada, però encara falta confirmar l’estat del compte al servidor. Torna-ho a provar o contacta amb un gestor.';
        return;
      }
      state.profile=verified;
      try{localStorage.setItem('banda-password-completed:'+onboardingUserId(),'yes')}catch(_error){}
      $('#onboardingPassword').value='';$('#onboardingRepeat').value='';
      $('#onboardingPasswordForm').hidden=true;
      $('#onboardingPasswordIntro').hidden=true;
      $('#onboardingPasswordSuccess').hidden=false;
      renderUserSection();
    }catch(error){console.error('ONBOARDING_PASSWORD',error);status.textContent='No s’ha pogut validar la contrasenya. Revisa la connexió i torna-ho a provar.';}
    finally{save.disabled=false;}
  });
  $('#onboardingFromPasswordNext')?.addEventListener('click',()=>onboardingWizardStep('notifications'));
  $('#onboardingEnablePush')?.addEventListener('click',async()=>{
    const button=$('#onboardingEnablePush'),status=$('#onboardingPushStatus');
    button.disabled=true;status.textContent='Sol·licitant permisos de notificacions…';
    try{
      const success=await window.BandaPush?.activate?.();
      onboardingPushVerified=!!success;onboardingPushRetryAvailable=!success;
      if(success)renderUserSection();
      status.textContent=success?'Notificacions activades!':'No s’han pogut activar encara. Pots fer-ho després des d’USUARI.';
    }catch(error){onboardingPushRetryAvailable=true;status.textContent='No s’han pogut activar: '+String(error?.message||'error');}
    finally{button.disabled=false;refreshOnboardingNotificationStatus();}
  });
  $('#onboardingNotificationsNext')?.addEventListener('click',()=>onboardingWizardStep('install'));
  $('#onboardingInstallBtn')?.addEventListener('click',()=>promptAppInstall());
  $('#onboardingFinishBtn')?.addEventListener('click',closeOnboardingWizard);
  $('#onboardingSkipInstallBtn')?.addEventListener('click',closeOnboardingWizard);
  window.addEventListener('appinstalled',()=>{if(onboardingVisible&&onboardingStep==='install')$('#onboardingInstallBtn').hidden=true;renderUserSection()});
}

async function initAppAuth(){
  if(!window.BandaSupabase?.enabled){ state.content=publicOnlyCopy(state.content); renderNavigation(); renderHome(); renderUserSection(); return; }
  try{
    const session=await BandaSupabase.session();
    await establishAppSession(session);
  }catch(error){
    console.warn('No s’ha pogut iniciar la sessió',error);
    state.session=null; state.profile=null; state.authenticated=false;
    await reloadAuthAwareContent();
  }
}


function appIsStandalone(){
  try{
    return window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches ||
      window.navigator.standalone === true;
  }catch(_error){
    return window.navigator.standalone === true;
  }
}

function appDeviceInfo(){
  const ua=String(navigator.userAgent||'');
  const ios=/iphone|ipad|ipod/i.test(ua) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  const android=/android/i.test(ua);
  const windows=/windows nt/i.test(ua);
  const mac=!ios && /macintosh|mac os x/i.test(ua);
  const samsung=/samsungbrowser/i.test(ua);
  const edge=/edg\//i.test(ua);
  const firefox=/firefox\//i.test(ua) || /fxios/i.test(ua);
  const chrome=!edge && !samsung && (/chrome\//i.test(ua) || /crios/i.test(ua));
  const safari=!chrome && !edge && !firefox && /safari\//i.test(ua);
  const os=android?'Android':ios?'iOS / iPadOS':windows?'Windows':mac?'macOS':'Dispositiu';
  const browser=samsung?'Samsung Internet':edge?'Microsoft Edge':chrome?'Chrome':firefox?'Firefox':safari?'Safari':'Navegador';
  return {ua,ios,android,windows,mac,samsung,edge,firefox,chrome,safari,os,browser};
}

async function appInstalledRelatedApps(){
  if(typeof navigator.getInstalledRelatedApps!=='function') return {supported:false,apps:[]};
  try{
    const apps=await navigator.getInstalledRelatedApps();
    return {supported:true,apps:Array.isArray(apps)?apps:[]};
  }catch(_error){ return {supported:true,apps:[]}; }
}

async function appInstallSignals(){
  const related=await appInstalledRelatedApps();
  let swControlled=!!navigator.serviceWorker?.controller, swReady=false, manifestOk=false;
  try{
    if('serviceWorker' in navigator){
      const regs=await navigator.serviceWorker.getRegistrations();
      const expectedScope=new URL('./',location.href).href;
      swReady=regs.some(reg=>String(reg.scope||'')===expectedScope);
    }
  }catch(_error){}
  try{
    const manifest=document.querySelector('link[rel="manifest"]')?.href;
    if(manifest){ const response=await fetch(manifest,{cache:'no-store'}); manifestOk=response.ok; }
  }catch(_error){}
  return {
    standalone:appIsStandalone(),
    nativeReady:!!appInstallPrompt,
    relatedSupported:related.supported,
    relatedApps:related.apps,
    relatedInstalled:related.apps.some(item=>item?.platform==='webapp' || String(item?.id||'')==='/banda-de-la-cala-app'),
    swControlled,swReady,manifestOk,secure:window.isSecureContext===true
  };
}

function appInstallTechMarkup(signals){
  const yn=value=>value?'SÍ':'NO';
  const related=signals.relatedSupported?(signals.relatedInstalled?'INSTAL·LACIÓ DETECTADA':'CAP INSTAL·LACIÓ DETECTADA'):'NO DISPONIBLE EN AQUEST NAVEGADOR';
  return `<dl><div><dt>Mode APP real</dt><dd>${yn(signals.standalone)}</dd></div><div><dt>Diàleg natiu</dt><dd>${signals.nativeReady?'DISPONIBLE':'NO DISPONIBLE'}</dd></div><div><dt>Instal·lació relacionada</dt><dd>${related}</dd></div><div><dt>Manifest</dt><dd>${signals.manifestOk?'OK':'NO VERIFICAT'}</dd></div><div><dt>Service Worker</dt><dd>${signals.swReady||signals.swControlled?'OK':'NO VERIFICAT'}</dd></div><div><dt>HTTPS</dt><dd>${yn(signals.secure)}</dd></div></dl>`;
}

function appInstallHelpMarkup(reason='manual',signals={}){
  const d=appDeviceInfo();
  let title='Instal·lar BANDA DE LA CALA',html='',action='',label='';
  if(signals.standalone){
    title='APP ja instal·lada';
    html='<p>Ja estàs fent servir <strong>BANDA DE LA CALA</strong> com a aplicació.</p>';
  }else if(signals.relatedInstalled){
    title='APP ja instal·lada';
    html='<p>Hem detectat que ja tens l’APP instal·lada. Obre <strong>BANDA DE LA CALA</strong> des de la pantalla d’inici o des de les aplicacions del teu dispositiu.</p>';
  }else if(d.ios){
    html=d.safari?'<p>A Safari, prem <strong>Compartir</strong> i després <strong>Afegir a la pantalla d’inici</strong>.</p>':'<p>Obre aquesta pàgina amb <strong>Safari</strong> i selecciona <strong>Compartir → Afegir a la pantalla d’inici</strong>.</p>';
  }else if(signals.nativeReady){
    html='<p>Ja pots instal·lar l’APP en aquest dispositiu.</p>';
    action='native';label='INSTAL·LAR ARA';
  }else if(d.android){
    title='CONTINUA DES DEL NAVEGADOR';
    html='<p>Aquest mòbil no ofereix ara la instal·lació automàtica. <strong>Pots provar d’instal·lar-la com una app Android</strong> amb el botó de sota, o continuar aquí sense instal·lar res.</p><p>Si tries la descàrrega, Android pot demanar permís per instal·lar l’arxiu. És opcional: <strong>no cal canviar cap permís per fer servir l’APP</strong>.</p><p>També pots desar aquesta pàgina als <strong>Marcadors</strong> de Chrome (menú ⋮ → estrella).</p>';
    action='continue';label='CONTINUAR A L’APP';
  }else if(d.windows||d.mac){
    title='CONTINUA DES DEL NAVEGADOR';
    html='<p>No podem instal·lar l’APP des d’aquest navegador ara mateix, però pots continuar utilitzant-la amb totes les seves funcions.</p><p class="install-browser-tip">Consell: desa aquesta pàgina als preferits per accedir-hi fàcilment.</p>';
    action='continue';label='CONTINUAR A L’APP';
  }else{
    title='CONTINUA DES DEL NAVEGADOR';
    html='<p>No hi ha una instal·lació disponible en aquest navegador ara mateix. Pots continuar utilitzant l’APP des d’aquí.</p>';
    action='continue';label='CONTINUAR A L’APP';
  }
  return {title,html,action,label,device:''};
}

async function showAppInstallHelp(reason='manual'){
  if(appInstallCompleted) return;
  const modal=$('#appInstallHelp'); if(!modal) return;
  const title=$('#appInstallHelpTitle'),device=$('#appInstallHelpDevice'),text=$('#appInstallHelpText'),primary=$('#appInstallPrimaryAction'),tech=$('#appInstallTech');
  if(title) title.textContent='Comprovant instal·lació…';
  if(device) device.textContent='Un moment…';
  if(text) text.innerHTML='<p>Estem revisant automàticament aquest dispositiu.</p>';
  if(primary) primary.hidden=true;
  const copyLink=$('#appInstallCopyLink');
  if(copyLink) copyLink.hidden=true;
  const androidApk=$('#appInstallAndroidApk');
  if(androidApk) androidApk.hidden=true;
  modal.hidden=false;
  const signals=await appInstallSignals();
  if(appInstallCompleted) return;
  const info=appInstallHelpMarkup(reason,signals);
  if(title) title.textContent=info.title;
  if(device) device.textContent=info.device;
  if(text) text.innerHTML=info.html;
  if(copyLink){copyLink.hidden=info.action!=='continue';copyLink.textContent='COPIAR ENLLAÇ DE L’APP';}
  if(androidApk){androidApk.hidden=!(appDeviceInfo().android && !signals.standalone && !signals.nativeReady && !signals.relatedInstalled);}
  if(tech) tech.innerHTML=appInstallTechMarkup(signals);
  if(primary){
    primary.hidden=!info.action;
    primary.disabled=false;
    primary.textContent=info.label||'CONTINUAR';
    primary.dataset.action=info.action||'';
  }
}
function closeAppInstallHelp(){ const modal=$('#appInstallHelp'); if(modal) modal.hidden=true; }
function showAppInstallSuccess(){
  appInstallCompleted=true;
  closeAppInstallHelp();
  const toast=$('#appInstallSuccess');
  if(!toast) return;
  toast.hidden=false;
  if(appInstallSuccessTimer) clearTimeout(appInstallSuccessTimer);
  appInstallSuccessTimer=setTimeout(()=>{toast.hidden=true;appInstallSuccessTimer=null;},3000);
}

function syncAppInstallUI(){
  const buttons=[$('#homeFooterInstallBtn')].filter(Boolean);
  const installed=appIsStandalone();
  document.documentElement.classList.toggle('app-is-installed', installed);
  buttons.forEach(btn=>{
    btn.hidden=false;
    btn.disabled=false;
    btn.classList.toggle('install-ready',!!appInstallPrompt && !installed);
    btn.textContent='INSTAL·LAR APP';
    btn.title=installed?'APP instal·lada':(appInstallPrompt?'Instal·lació disponible':'Obrir assistent d’instal·lació');
  });
}

async function waitForNativeAppInstallPrompt(timeout=1500){
  if(appInstallPrompt) return appInstallPrompt;
  return await new Promise(resolve=>{
    let done=false,timer=0;
    const finish=value=>{
      if(done) return;
      done=true; clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt',onPrompt);
      resolve(value || appInstallPrompt || null);
    };
    const onPrompt=event=>{ event.preventDefault(); appInstallPrompt=event; syncAppInstallUI(); finish(event); };
    window.addEventListener('beforeinstallprompt',onPrompt,{once:true});
    timer=setTimeout(()=>finish(appInstallPrompt),timeout);
  });
}

async function requestNativeAppInstall(){
  const prompt=appInstallPrompt || await waitForNativeAppInstallPrompt();
  if(!prompt) return false;
  try{
    prompt.prompt();
    const choice=await prompt.userChoice;
    if(appInstallPrompt===prompt) appInstallPrompt=null;
    syncAppInstallUI();
    if(choice?.outcome==='accepted') closeAppInstallHelp();
    return choice?.outcome==='accepted';
  }catch(error){ console.warn('APP install',error); return false; }
}

async function repairAppInstallEnvironment(){
  const primary=$('#appInstallPrimaryAction');
  if(primary){ primary.disabled=true; primary.textContent='PREPARANT…'; }
  try{
    if('serviceWorker' in navigator){
      const regs=await navigator.serviceWorker.getRegistrations();
      const expectedScope=new URL('./',location.href).href;
      for(const reg of regs){ if(String(reg.scope||'')===expectedScope){ try{ await reg.update(); }catch(_error){} } }
    }
    if('caches' in window){
      const keys=await caches.keys();
      await Promise.all(keys.filter(key=>key.startsWith('banda-de-la-cala-app-') && key!=='banda-de-la-cala-app-v0.110').map(key=>caches.delete(key)));
    }
  }catch(_error){}
  const prompt=await waitForNativeAppInstallPrompt(1800);
  if(prompt){ await showAppInstallHelp('native-ready'); return; }
  try{ sessionStorage.setItem('bdc-app-install-assistant','1'); }catch(_error){}
  location.reload();
}

async function handleAppInstallPrimary(){
  const action=$('#appInstallPrimaryAction')?.dataset.action||'';
  if(action==='native'){
    const accepted=await requestNativeAppInstall();
    if(!accepted && !appInstallCompleted) await showAppInstallHelp('manual');
  }else if(action==='continue'){
    closeAppInstallHelp();
  }else if(action==='alternative'){
    closeAppInstallHelp();
  }else if(action==='repair'){
    await repairAppInstallEnvironment();
  }else if(action==='recheck'){
    const prompt=await waitForNativeAppInstallPrompt(1200);
    await showAppInstallHelp(prompt?'native-ready':'after-repair');
  }
}

async function promptAppInstall(){
  if(appIsStandalone()){ await showAppInstallHelp('installed'); return; }
  const related=await appInstalledRelatedApps();
  if(related.apps.some(item=>item?.platform==='webapp' || String(item?.id||'')==='/banda-de-la-cala-app')){ await showAppInstallHelp('installed'); return; }
  const d=appDeviceInfo();
  if(d.ios){ await showAppInstallHelp('ios'); return; }
  if(appInstallPrompt){
    const accepted=await requestNativeAppInstall();
    if(!accepted && !appInstallCompleted) await showAppInstallHelp('manual');
    return;
  }
  const prompt=await waitForNativeAppInstallPrompt(1600);
  if(prompt){
    const accepted=await requestNativeAppInstall();
    if(!accepted && !appInstallCompleted) await showAppInstallHelp('manual');
    return;
  }
  await showAppInstallHelp('manual');
}

function bindPwaInstall(){
  syncAppInstallUI();
  $('#homeFooterInstallBtn')?.addEventListener('click',promptAppInstall);
  $('#appInstallPrimaryAction')?.addEventListener('click',handleAppInstallPrimary);
  $('#appInstallCopyLink')?.addEventListener('click',async()=>{
    const btn=$('#appInstallCopyLink');
    const link=new URL('./',location.href).href;
    try{
      await navigator.clipboard.writeText(link);
      if(btn) btn.textContent='ENLLAÇ COPIAT';
    }catch(_error){
      if(btn) btn.textContent='NO S’HA POGUT COPIAR';
    }
  });
  $('#closeAppInstallHelp')?.addEventListener('click',closeAppInstallHelp);
  $('#appInstallHelpBackdrop')?.addEventListener('click',closeAppInstallHelp);
  window.addEventListener('appinstalled',()=>{
    appInstallPrompt=null;
    syncAppInstallUI();
    if($('#pwaStatus')) $('#pwaStatus').textContent='PWA instal·lada';
    showAppInstallSuccess();
  });
  ['standalone','fullscreen','minimal-ui','window-controls-overlay'].forEach(mode=>{
    window.matchMedia?.(`(display-mode: ${mode})`)?.addEventListener?.('change',syncAppInstallUI);
  });
  window.addEventListener('pageshow',syncAppInstallUI);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) syncAppInstallUI(); });
  try{
    if(sessionStorage.getItem('bdc-app-install-assistant')==='1'){
      sessionStorage.removeItem('bdc-app-install-assistant');
      setTimeout(()=>showAppInstallHelp('after-repair'),900);
    }
  }catch(_error){}
}

async function registerSW(){
  if(location.protocol==='file:'){
    if($('#pwaStatus')) $('#pwaStatus').textContent='Mode local · la instal·lació PWA necessita HTTPS';
    return;
  }
  if(!('serviceWorker' in navigator)){
    if($('#pwaStatus')) $('#pwaStatus').textContent='Aquest navegador no admet Service Worker';
    return;
  }
  try{
    const root=new URL('../',location.href);
    const swUrl=new URL('app/sw.js?v=0.152',root).href;
    const scopeUrl=new URL('app/',root).href;
    const reg=await navigator.serviceWorker.register(swUrl,{scope:scopeUrl,updateViaCache:'none'});
    try{ await reg.update(); }catch(_error){}
    if($('#pwaStatus')) $('#pwaStatus').textContent='PWA preparada';
  }catch(error){
    console.warn('APP SW',error);
    if($('#pwaStatus')) $('#pwaStatus').textContent='No s’ha pogut activar el Service Worker';
  }
}

async function init(){
  const startBtn = $('#startBtn');
  const startIconBtn = $('#startIconBtn');
  if(startBtn) startBtn.onclick = startIntro;
  if(startIconBtn) startIconBtn.onclick = startIntro;
  bootIdentity();
  discoverAvailableAvatars().catch(()=>{});
  restoreHistoryCollapsed();
  renderStandaloneSectionIcons();
  applyHomeHero();
  updateHeader('home');
  renderCalendar();
  renderHistory();
  $('#historyTourBtn')?.addEventListener('click',beginHistoryTour);
  renderHemeroteca();
  renderMusicArchive();
  renderGames();
  bindMinigameBridge();
  bindHemeroteca();
  bindMusicArchive();
  bindCalendar();
  bindDresscodeModal();
  bindDemoPlayer();
  bindHistoryImageModal();
  renderTracks();
  bindPlayer();
  bindPlayerFullscreen();
  syncPlayerVisualCarousel();
  applyGlobalMute();
  const muteBtn = $('#muteBtn');
  if(muteBtn) muteBtn.onclick = toggleGlobalMute;
  bindContentUpdates();
  bindUserAuth();
  bindOnboardingWizard();
  window.BandaTuner?.init?.();
  window.BandaMetronome?.init?.();
  bindPwaInstall();
  registerSW();
  await initAppAuth();
  const requestedView=new URLSearchParams(location.search).get('view');
  if(requestedView==='user'||requestedView==='calendar')showApp();
  renderNavigation(); renderHome(); renderUserSection();
  if(requestedView==='user'){
    state.currentView='home';switchView('user',false);
    if(new URLSearchParams(location.search).get('inbox')==='1'){
      const inbox=$('#userNotificationsBox');if(inbox){inbox.open=true; inbox.setAttribute('aria-expanded','true'); window.BandaNotificationsInbox?.render?.();}
    }
  }
  if(requestedView==='calendar'){
    state.currentView='home';switchView('calendar',false);
    const params=new URLSearchParams(location.search);const date=params.get('date');
    if(date && /^\d{4}-\d{2}-\d{2}$/.test(date)){
      const d=new Date(date+'T12:00:00');if(!Number.isNaN(d.getTime())){
        state.calendarDate=new Date(d.getFullYear(),d.getMonth(),1);
        selectDate(date);
        const id=params.get('event');
        if(id){const card=$$('#eventList .event-card').find(el=>el.dataset.eventId===id);if(card){card.classList.add('notification-destination');setTimeout(()=>card.scrollIntoView({behavior:'smooth',block:'center'}),250)}}
        else setTimeout(()=>$('#eventList')?.scrollIntoView({behavior:'smooth',block:'center'}),250);
      }
    }
  }
  if(passwordRecoveryRequested() && state.authenticated){
    const details=$('#passwordDetails');
    if(details) details.open=true;

    const status=$('#changePasswordStatus');
    if(status) status.textContent='Has accedit des de l’enllaç de recuperació.';
    setTimeout(()=>$('#newUserPassword')?.focus(),100);
  }
  navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='BANDA_OPEN_INBOX'){showApp();switchView('user',false);window.BandaNotificationsInbox?.openInbox?.('start');}});
  const backBtn = $('#backBtn');
  if(backBtn) backBtn.onclick = goBack;
}


init();
