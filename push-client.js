/* BANDA DE LA CALA v0.138 · APP Web Push. No inicia permisos sense un gest. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const status = () => $('pushSetupStatus');
  const say = message => {if (status()) status().textContent = message;};
  const button = () => $('pushEnableButton');
  const trial = () => $('pushTestButton');
  const closeBtn = () => $('pushCloseButton');
  // La decisió de tancar la caixa és independent de la sincronització PUSH.
  const visibilityKey = userId => 'banda-push-closed-v0135:'+userId; // Compatible amb les versions anteriors.
  let activeUserId = null;
  const box = () => $('pushSetupBox');
  const closed = userId => {
    try { return localStorage.getItem(visibilityKey(userId)) === 'yes'; }
    catch (_) { return false; }
  };
  const rememberClosed = userId => {
    try { localStorage.setItem(visibilityKey(userId), 'yes'); } catch (_) {}
  };
  const launcher = () => $('openNotificationsHubBtn');
  const showBox = () => { if(box()) { box().hidden=false; box().style.display='grid'; } if(launcher()) launcher().setAttribute('aria-expanded','true'); };
  const hideBox = () => { if(box()) { box().hidden=true; box().style.display='none'; } if(launcher()) launcher().setAttribute('aria-expanded','false'); };
  const activatedUI = isActive => {
    if(button()) button().hidden = !!isActive;
    if(closeBtn()) closeBtn().hidden = !isActive;
    if(trial()) trial().hidden = !isActive;
    if(activeUserId && closed(activeUserId)) hideBox();
    else showBox();
  };
  const supported = () => ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext);
  const key = String(window.BANDA_CONFIG?.push?.vapidPublicKey || '').trim();
  function decodeKey(k) {
    const pad = '='.repeat((4-k.length%4)%4);
    const raw = atob((k+pad).replace(/-/g,'+').replace(/_/g,'/'));
    return Uint8Array.from([...raw].map(x=>x.charCodeAt(0)));
  }
  async function sessionUser() {
    const client = window.BandaSupabase?.getClient?.();
    if (!client) return null;
    const {data,error} = await client.auth.getUser();
    if (error) return null;
    return data?.user || null;
  }
  async function registration() {
    const root = new URL('app/',document.baseURI);
    return navigator.serviceWorker.register(new URL('sw.js',root),{scope:root.pathname,updateViaCache:'none'});
  }
  // v1.180 · Una subscripció PushManager pertany al dispositiu, no al perfil.
  // La RPC comprova la possessió (endpoint+p256dh+auth) i reassocia la fila
  // amb l'usuari autenticat, sense obrir permisos RLS globals.
  async function syncSubscription(subscription, user) {
    const client = window.BandaSupabase?.getClient?.();
    if (!client || !user) throw new Error('Cal iniciar sessió.');
    const json=subscription.toJSON();
    if(!json.endpoint||!json.keys?.p256dh||!json.keys?.auth){
      throw new Error('La subscripció del navegador és incompleta.');
    }
    const {data,error}=await client.rpc('banda_claim_push_subscription',{
      p_endpoint:json.endpoint,
      p_p256dh:json.keys.p256dh,
      p_auth:json.keys.auth,
      p_user_agent:navigator.userAgent.slice(0,300)
    });
    if(error){
      console.warn('PUSH_CLAIM_RPC_ERROR',error.code||'',error.message||'');
      throw new Error('No s’ha pogut vincular el dispositiu al compte. Comprova que el SQL v1.180 està aplicat.');
    }
    if(data!==true){
      throw new Error('La subscripció ja existeix però les claus no coincideixen. No s’ha modificat cap subscripció.');
    }
    return true;
  }
  // Cridar-la mentre encara hi ha una sessió vàlida, abans del signOut().
  // Si el servidor falla, no bloquegem el tancament de sessió.
  async function releaseCurrentDevice(){
    const client=window.BandaSupabase?.getClient?.();
    if(!client||!supported())return false;
    try{
      const reg=await registration();
      const sub=await reg.pushManager.getSubscription();
      const json=sub?.toJSON();
      if(!json?.endpoint||!json.keys?.p256dh||!json.keys?.auth)return false;
      const {data,error}=await client.rpc('banda_release_push_subscription',{
        p_endpoint:json.endpoint,p_p256dh:json.keys.p256dh,p_auth:json.keys.auth
      });
      if(error)throw error;
      return data===true;
    }catch(error){
      console.warn('PUSH_RELEASE_RETRY',error?.message||error);
      return false;
    }
  }
  // Només la comprovació explícita dels permisos pot obrir una caixa ja tancada.
  // Ni els errors de xarxa, ni el canvi de sessió, ni l'absència temporal de
  // subscripció revoquen la preferència de l'usuari.
  // v1.179: l'única entrada a la configuració és el botó de l'assistent.
  // La caixa PUSH antiga s'amaga sempre, per no duplicar avisos tècnics.
  // El permís concedit NO és suficient: cal una subscripció PUSH real.
  async function refresh() {
    hideBox();
    const user=await sessionUser();
    if(!user){activeUserId=null;return false;}
    activeUserId=user.id;
    if(!supported() || Notification.permission!=='granted')return false;
    try{
      const reg=await registration();
      let sub=await reg.pushManager.getSubscription();
      if(!sub && key){
        // Només intentem recuperar-la si ja existia consentiment explícit.
        // No invoca requestPermission ni activa cap permís per sorpresa.
        sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(key)});
      }
      if(!sub)return false;
      try{await syncSubscription(sub,user);}
      catch(err){console.warn('PUSH_SYNC_RETRY_LATER',err?.message||err);return false;}
      rememberClosed(user.id);
      return true;
    }catch(err){console.warn('PUSH_CHECK',err?.message||err);return false;}
  }
  async function activate() {
    if(!supported())return false;
    const userPromise=sessionUser();
    try {
      const permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
      const user=await userPromise;if(!user){say('Cal iniciar sessió.');return false;}
      if(permission!=='granted'){await refresh();return false;}
      const reg=await registration();
      let sub=await reg.pushManager.getSubscription();
      if(!sub && !key){
        say('No es poden activar avisos remots: falta configurar la clau pública PUSH al projecte. Contacta amb l’administrador.');
        return false;
      }
      if(!sub) sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(key)});
      await syncSubscription(sub,user);
      activeUserId=user.id;
      say('Notificacions PUSH activades en aquest dispositiu.');
      rememberClosed(user.id);
      hideBox();
      return true;
    } catch(err){say('No s’ha pogut activar: '+err.message);return false;}
  }
  async function test() {
    if(Notification.permission!=='granted')return;
    try {
      const reg=await registration();
      await reg.showNotification('🎼 BANDA DE LA CALA · PROVA',{
        body:'Aquesta és una notificació de prova local.',
        icon:new URL('app/icons/icon-192.png',document.baseURI).href,
        data:{url:new URL('app/',document.baseURI).href},
        actions:[{action:'info',title:'+INFO'}]
      });
      say('Notificació local enviada. La prova PUSH remota necessita configurar el servidor.');
    } catch(err){say('Error en la prova local: '+err.message);}
  }
  async function hasActiveSubscription(){
    if(!supported() || Notification.permission!=='granted')return false;
    try{
      const reg=await registration();
      const sub=await reg.pushManager.getSubscription();
      if(!sub)return false;
      const user=await sessionUser();
      if(!user)return false;
      await syncSubscription(sub,user);
      rememberClosed(user.id);
      hideBox();
      return true;
    }catch(error){console.warn('PUSH_SUBSCRIPTION_VERIFY',error?.message||error);return false;}
  }
  window.BandaPush=Object.freeze({activate,refresh,supported,hasActiveSubscription,releaseCurrentDevice,hasConfiguredVapid:()=>!!key});
  document.addEventListener('DOMContentLoaded',()=>{
    button()?.addEventListener('click',activate);
    trial()?.addEventListener('click',test);
    closeBtn()?.addEventListener('click',()=>{
      if(activeUserId && button()?.hidden){
        rememberClosed(activeUserId);
      }
      hideBox();
    });
    hideBox();
    const profile=$('userProfileCard');
    if(profile && 'MutationObserver' in window){new MutationObserver(()=>{if(!profile.hidden)refresh();}).observe(profile,{attributes:true,attributeFilter:['hidden']});}
    refresh();
  });
})();
