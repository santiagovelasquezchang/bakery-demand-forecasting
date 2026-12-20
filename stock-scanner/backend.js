/*
 * Potato Scan · connection to Supabase.
 * Every request goes to one database function, public.potato_scan (see supabase/setup.sql).
 * Settings come from config.js.
 */
(function(){
  'use strict';
  const C = window.POTATO_CONFIG || {};
  const url = String(C.SUPABASE_URL || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');   // accept the URL with or without /rest/v1
  const key = String(C.SUPABASE_KEY || '').trim();
  const access = String(C.ACCESS_CODE || '').trim();
  const connected = !!(url && key);

  // Network trouble or a server error throws, so the phone keeps the scan and retries later.
  // A clear "no" from the database (wrong code, bad data) comes back as {ok:false, error}.
  async function post(body){
    if(!connected) throw new Error('Not connected');
    const headers = {'Content-Type':'application/json', 'apikey':key};
    if(!key.startsWith('sb_')) headers.Authorization = 'Bearer ' + key;   // older anon keys are JWTs
    const r = await fetch(url + '/rest/v1/rpc/potato_scan', {
      method:'POST', headers, body: JSON.stringify({payload: Object.assign({accessCode: access}, body)})
    });
    if(r.status >= 500 || r.status === 429) throw new Error('Database busy (' + r.status + ')');
    if(!r.ok){
      let msg = 'Database error (' + r.status + ')';
      try{ const e = await r.json(); if(e && e.message) msg = e.message; }catch(_){}
      if(r.status === 404) msg = 'Database not set up. Run supabase/setup.sql in Supabase.';
      if(r.status === 401) msg = 'Wrong SUPABASE_KEY in config.js.';
      return {ok:false, error:msg};
    }
    return r.json();
  }
  window.PotatoBackend = {connected, post};
})();
