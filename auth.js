const TL = (() => {
  'use strict';
  const base = "https://nvtblobbzhdwewosxtdz.supabase.co", key = "sb_publishable_lUMCrs3soe23UfpVXkTe7g_rczahvqE", sessionKey='tourline-db-v2-session';
  let session=null, me=null, bookings=[], favorites=[], departures=[], loadError=null;
  const get = k => {try{return JSON.parse(sessionStorage.getItem(k))}catch{return null}};
  function put(s){session=s;try{if(s)sessionStorage.setItem(sessionKey,JSON.stringify(s));else sessionStorage.removeItem(sessionKey)}catch{}}
  function err(e){return {ok:false,error:e?.message||String(e)}}
  async function api(path,options={},withAuth=true){
    const headers={apikey:key,'Content-Type':'application/json',...options.headers};
    if(withAuth&&session?.access_token)headers.Authorization='Bearer '+session.access_token;
    const res=await fetch(base+path,{...options,headers});const text=await res.text();
    let data;try{data=text?JSON.parse(text):null}catch{data=null}
    if(!res.ok)throw Error(data?.msg||data?.message||data?.error_description||('Ошибка сервера '+res.status));
    return data;
  }
  async function catalog(){
    const rows=await api('/rest/v1/departure?select=id,start_date,price,capacity,tour(id,slug,title,duration_days,season,destination(name,country(name)))&order=id',{},false);
    departures=rows;
    const orig=window.TOURS||{}, merged={};
    for(const d of rows){const t=d.tour,old=orig[t.slug];if(!old)continue;merged[t.slug]={...old,title:t.title,region:t.destination.name,country:t.destination.country.name,price:Number(d.price),season:t.season,dbId:t.id,departureId:d.id,departureDate:d.start_date};}
    if(window.TOURS)window.TOURS=merged;
    return rows;
  }
  async function profile(u){
    let rows=await api('/rest/v1/user_account?select=id,auth_id,role_id,full_name,phone,created_at&auth_id=eq.'+encodeURIComponent(u.id));
    if(!rows.length)rows=await api('/rest/v1/user_account?select=id,auth_id,role_id,full_name,phone,created_at',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({auth_id:u.id,full_name:String(u.user_metadata?.full_name||'Учебный клиент').slice(0,100)})});
    const p=rows[0];me={id:p.id,name:p.full_name,email:u.email||'',phone:p.phone||'',role:p.role_id===2?'admin':'user',createdAt:p.created_at};
    await Promise.all([loadBookings(),loadFavorites()]);
  }
  async function loadBookings(){
    if(!me)return [];
    const rows=await api('/rest/v1/booking?select=id,user_id,created_at,status,guests,departure(start_date,tour(slug,title))&user_id=eq.'+me.id+'&order=created_at.desc');
    bookings=rows.map(b=>({id:b.id,userId:b.user_id,tourId:b.departure?.tour?.slug,tourTitle:b.departure?.tour?.title,dates:b.departure?.start_date,guests:b.guests+' чел.',status:b.status,createdAt:b.created_at}));return bookings;
  }
  async function loadFavorites(){if(!me)return [];const rows=await api('/rest/v1/favorite?select=tour_id,tour(slug,title)&user_id=eq.'+me.id);
    favorites=rows.map(x=>{const t=window.TOURS?.[x.tour.slug];return {userId:me.id,tourId:x.tour.slug,tourTitle:x.tour.title,shortDesc:t?.shortDesc||'',image:t?.image||'',price:t?.price||0,dbId:x.tour_id}});return favorites}
  const ready=(async()=>{
    try{await catalog()}catch(e){loadError=e.message;if(window.TOURS)window.TOURS={};}
    const s=get(sessionKey); if(!s?.access_token)return;
    put(s);
    try{if(s.expires_at && s.expires_at<Date.now()/1000+60){const refreshed=await api('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:s.refresh_token})},false);put(refreshed)}const u=await api('/auth/v1/user');await profile(u)}
    catch(e){put(null);me=null;bookings=[];favorites=[]}
  })();
  async function login({email,password}){try{const d=await api('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})},false);put(d);await profile(d.user);return {ok:true,user:me,isAdmin:me.role==='admin'}}catch(e){put(null);me=null;return err(e)}}
  async function register({name,email,password}){try{const d=await api('/auth/v1/signup',{method:'POST',body:JSON.stringify({email,password,data:{full_name:name}})},false);if(!d.access_token)return {ok:true,confirmation:true};put(d);await profile(d.user);return {ok:true,user:me}}catch(e){return err(e)}}
  async function logout(){try{if(session)await api('/auth/v1/logout',{method:'POST'})}catch{}put(null);me=null;bookings=[];favorites=[]}
  async function update(updates){if(!me)return {ok:false,error:'Требуется вход'};try{
    if(updates.password){await api('/auth/v1/user',{method:'PUT',body:JSON.stringify({password:updates.password})})}
    else{await api('/rest/v1/user_account?id=eq.'+me.id,{method:'PATCH',body:JSON.stringify({full_name:String(updates.name||me.name).trim(),phone:String(updates.phone??me.phone).trim()})});me.name=updates.name||me.name;me.phone=updates.phone??me.phone}
    return {ok:true}
  }catch(e){return err(e)}}
  async function booking(departureId,guests){if(!me)throw Error('Войдите в личный кабинет');if(!departures.some(x=>x.id===Number(departureId)))throw Error('Выберите доступный учебный выезд');const data=await api('/rest/v1/booking?select=id',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({departure_id:Number(departureId),user_id:me.id,guests:Number(guests)})});await loadBookings();return data[0].id}
  async function inquiry(kind,message){if(!me)throw Error('Войдите в личный кабинет');const data=await api('/rest/v1/inquiry?select=id',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({user_id:me.id,kind,message})});return data[0].id}
  async function toggleFavorite(slug){if(!me)throw Error('Войдите в личный кабинет');const t=window.TOURS?.[slug];if(!t)throw Error('Тур недоступен');const exists=favorites.some(x=>x.tourId===slug);if(exists)await api('/rest/v1/favorite?user_id=eq.'+me.id+'&tour_id=eq.'+t.dbId,{method:'DELETE'});else await api('/rest/v1/favorite',{method:'POST',body:JSON.stringify({user_id:me.id,tour_id:t.dbId})});await loadFavorites();return !exists}
  return {ready,api,login,register,logout,update,booking,inquiry,toggleFavorite,loadBookings,loadFavorites,get me(){return me},get bookings(){return bookings},get favorites(){return favorites},get departures(){return departures},get loadError(){return loadError}};
})();
function getCurrentUser(){return TL.me}
function getUsers(){return TL.me?[TL.me]:[]}
function getBookings(){return TL.bookings}
function getFavorites(){return TL.favorites}
function isCurrentUserAdmin(){return TL.me?.role==='admin'}
function loginUser(obj){return TL.login(obj)}
function registerUser(obj){return TL.register(obj)}
function updateProfile(obj){return TL.update(obj)}
function logoutUser(){return TL.logout()}

function userInitials(n) {
  return (n || '').trim().split(/\s+/).map(w => w[0] || '').slice(0, 2).join('').toUpperCase();
}
function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderAuthButton() {
  const containers = document.querySelectorAll('[data-auth-slot]');
  if (!containers.length) return;

  const user = getCurrentUser();

  containers.forEach(container => {
    if (!user) {
      container.innerHTML = `
        <a href="auth.html" class="auth-btn">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          Войти
        </a>
      `;
        } else {
      const isAdmin = user.role === 'admin';

      const menuItems = isAdmin
        ? `
          <a href="admin.html" class="user-dropdown-admin">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <rect width="18" height="11" x="3" y="11" rx="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
            Админ-панель
          </a>
          <div class="divider"></div>
          <button type="button" data-logout>
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" x2="9" y1="12" y2="12"/>
            </svg>
            Выйти
          </button>
        `
        : `
          <a href="account.html">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            Личный кабинет
          </a>
          <a href="account.html#bookings">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
            Мои заявки
          </a>
          <a href="account.html#favorites">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
            Избранное
          </a>
          <div class="divider"></div>
          <button type="button" data-logout>
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
            Выйти
          </button>
        `;

      container.innerHTML = `
        <div class="user-menu" data-user-menu>
          <button class="user-trigger" type="button" data-user-trigger>
            <span class="user-avatar ${isAdmin ? 'user-avatar-admin' : ''}">${escapeHtml(userInitials(user.name))}</span>
            <span>${escapeHtml(user.name.split(' ')[0] || 'Профиль')}</span>
            <svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="stroke:var(--text-muted);"><polyline points="6 9 12 15 18 9"/></svg>
          </button>
          <div class="user-dropdown" data-user-dropdown>
            ${menuItems}
          </div>
        </div>
      `;
    }
  });

  document.querySelectorAll('[data-user-trigger]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const dd = btn.nextElementSibling;
      document.querySelectorAll('.user-dropdown.open').forEach(d => {
        if (d !== dd) d.classList.remove('open');
      });
      dd.classList.toggle('open');
    });
  });

  document.querySelectorAll('[data-logout]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await logoutUser();
      if (typeof showToast === 'function') showToast('Вы вышли из аккаунта');
      setTimeout(() => window.location.href = 'index.html', 500);
    });
  });
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.user-menu')) {
    document.querySelectorAll('.user-dropdown.open').forEach(d => d.classList.remove('open'));
  }
});

TL.ready.then(renderAuthButton);
