/* บัญชีและที่เก็บข้อมูล: ทำหน้าที่แทนระบบเดิมของแอป แอปเรียกผ่าน claude.use('db') และ claude.use('user') เหมือนเดิม */
(() => {
  const C = window.SITE || {}, on = /^https:\/\/|^http:\/\/localhost/.test(C.url || '') && !!C.key;
  const badKey = /^sb_secret_/.test(C.key || '') || (() => { try { return JSON.parse(atob(C.key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role' } catch { return false } })();
  const sb = on && !badKey ? supabase.createClient(C.url, C.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'nb-auth' } }) : null;
  const $ = i => document.getElementById(i), get = k => { try { return localStorage.getItem(k) } catch { return null } }, set = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch {} };
  let user = null, go, ready = new Promise(r => go = r);
  const fail = e => { const m = (e && e.message) || ''; const x = new Error(m); x.code = /quota_exceeded|docs_size/.test(m) ? 'quota_exceeded' : (e && e.code) || 'network'; return x };
  const box = p => { const s = p.split('/'); return s[3] === 'lists' ? { box: 'bk', id: s[5] } : { box: 'main', id: s[3] } };
  const snap = r => ({ id: r.id, exists: true, data: () => r.data });
  async function all(b) {
    const out = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await sb.from('docs').select('id,data,updated_at').eq('box', b).order('id').range(i, i + 999);
      if (error) throw fail(error); out.push(...data); if (data.length < 1000) return out;
    }
  }
  const sign = async () => {
    const { data, count, error } = await sb.from('docs').select('updated_at', { count: 'exact' }).eq('box', 'main').order('updated_at', { ascending: false }).limit(1);
    if (error) throw fail(error); return count + '|' + (data[0]?.updated_at || '');
  };
  let writes = 0;
  const doc = path => {
    const { box: b, id } = box(path);
    return {
      id,
      async set(data) { writes++; const { error } = await sb.from('docs').upsert({ user_id: user.id, box: b, id, data }, { onConflict: 'user_id,box,id' }); writes++; if (error) throw fail(error) },
      async delete() { writes++; const { error } = await sb.from('docs').delete().eq('user_id', user.id).eq('box', b).eq('id', id); writes++; if (error) throw fail(error) }
    };
  };
  const collection = path => {
    const b = path.includes('/lists/') ? 'bk' : 'main'; let o, dir = 1, n = 1e9;
    const q = {
      doc: i => doc(path + '/' + i), orderBy: (f, d) => { o = f; dir = d === 'desc' ? -1 : 1; return q }, limit: k => { n = k; return q },
      async get() { let r = await all(b); if (o) r.sort((x, y) => ((x.data[o] || 0) - (y.data[o] || 0)) * dir); return { docs: r.slice(0, n).map(snap) } },
      onSnapshot(cb, err) {
        let last = null, busy = false, stop = false;
        const pull = async first => {
          if (busy || stop) return; busy = true;
          try {
            for (let i = 0; i < 4; i++) {
              const w = writes, s = await sign(); if (s === last) break;
              const r = await all(b); if (w !== writes) { await new Promise(z => setTimeout(z, 400)); continue }
              last = s; cb({ docs: r.map(snap), metadata: { fromCache: false } }); break;
            }
          } catch (e) { if (first) err && err(e) }
          busy = false;
        };
        pull(true); const again = () => { if (!document.hidden) pull(false) };
        document.addEventListener('visibilitychange', again); addEventListener('online', () => last === null ? location.reload() : again()); const t = setInterval(again, 60000);
        return () => { stop = true; clearInterval(t) };
      }
    };
    return q;
  };
  window.claude = {
    async use(n) {
      await ready; if (!user) return null;
      if (n === 'db') return { doc, collection };
      if (n === 'user') return { id: async () => user.id, isOwner: async () => { const { data } = await sb.from('admins').select('user_id').limit(1); return !!(data && data.length) } };
      return null;
    }
  };

  /* หน้าเข้าสู่ระบบ */
  const TH = e => { const m = ((e && (e.code || '')) + ' ' + (e && e.message)).toLowerCase();
    return /invalid_credentials|invalid login/.test(m) ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : /already|user_already_exists/.test(m) ? 'อีเมลนี้สมัครไว้แล้ว ลองเข้าสู่ระบบแทน' : /weak_password|password should/.test(m) ? 'รหัสผ่านเดาง่ายไป ใช้อย่างน้อย 8 ตัว และอย่าใช้รหัสที่ใช้บ่อย' : /not_confirmed|not confirmed/.test(m) ? 'ยังไม่ได้ยืนยันอีเมล เปิดลิงก์ในอีเมลก่อน' : /not authorized|email_address_not_authorized/.test(m) ? 'เว็บนี้ยังส่งอีเมลไม่ได้ บอกเจ้าของเว็บให้ปิด Confirm email' : /rate/.test(m) ? 'ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่' : /signup.*disabled|signups not allowed/.test(m) ? 'ตอนนี้ปิดรับสมัครอยู่' : /invalid.*email|email_address_invalid|validate email/.test(m) ? 'อีเมลไม่ถูกต้อง' : /same_password|different from the old/.test(m) ? 'รหัสผ่านใหม่ต้องไม่เหมือนเดิม' : /fetch|network|failed to/.test(m) ? 'ต่ออินเทอร์เน็ตไม่ได้ ลองใหม่อีกครั้ง' : 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง' };
  let mode = get('nbseen') ? 'in' : 'up', way = null;
  const inApp = /\bLine\/|FBAN|FBAV|Instagram|TikTok|musical_ly/i.test(navigator.userAgent);
  /* ถาม Supabase ว่าเปิดทางเข้าไหนไว้บ้าง ปุ่ม Google จะขึ้นเองเมื่อเปิดใน Supabase */
  async function ways() {
    if (way || !sb) return; try { const x = await (await fetch(C.url + '/auth/v1/settings', { headers: { apikey: C.key } })).json(); way = { google: !!x.external?.google, email: x.external?.email !== false } } catch { way = { google: true, email: false } }
    if ($('gate')) gate($('ger')?.textContent || '');
  }
  const GG = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 2.9-2.2 5.4-4.7 7.1l7.6 5.9c4.4-4.1 6.9-10.200 6.900-17.500z"/><path fill="#FBBC05" d="M10.500 28.700c-.5-1.500-.8-3.000-.8-4.700s.3-3.200.8-4.700l-7.900-6.100C1 16.500 0 20.100 0 24s1 7.500 2.600 10.800l7.900-6.100z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.600-5.900c-2.100 1.400-4.900 2.300-8.300 2.300-6.300 0-11.600-4.200-13.500-9.900l-7.900 6.100C6.500 42.600 14.600 48 24 48z"/></svg>';
  const close = () => { $('gate')?.remove(); document.documentElement.classList.remove('gated') };
  function gate(note) {
    let g = $('gate'); if (!g) { g = document.createElement('div'); g.id = 'gate'; document.body.append(g) } document.documentElement.classList.add('gated');
    const up = mode === 'up', fg = mode === 'forgot', nw = mode === 'new', keep = $('gem')?.value || '', kn = $('gnk')?.value || '';
    g.innerHTML = `<div class="gsc" aria-hidden="true"><img class="ggr" src="img/b_meadow.webp" alt=""><img class="gtr" src="img/t_sakura_c.webp" alt=""><img class="gca" src="img/p_cat-orange_s.webp" alt=""><img class="gdo" src="img/p_dog-shiba_s.webp" alt=""></div>
    <form class="gbx" novalidate><h1>ใต้ร่มไม้</h1><p class="dim">${nw ? 'ตั้งรหัสผ่านใหม่' : fg ? 'ใส่อีเมลที่สมัครไว้ เราจะส่งลิงก์ตั้งรหัสใหม่ให้' : 'วางแผน จับเวลา แล้วปลูกสวนไปด้วยกัน'}</p>
    ${!on || badKey ? `<p class="gerr" role="alert">${badKey ? 'ใส่คีย์ผิดชนิด ต้องใช้ Publishable key หรือ anon key ลบคีย์นี้ออกจากเว็บ แล้วเปลี่ยนคีย์ใหม่ใน Supabase ทันที' : 'ระบบสมาชิกกำลังเตรียมอยู่ ตอนนี้กดลองใช้ก่อนได้เลย'}</p>` : `
    ${!way ? '<p class="dim" style="margin-top:18px">กำลังโหลด…</p>' : way.google && !way.email && !nw ? `<div class="gtab" role="group"><button type="button" data-g="in" aria-pressed="${!up}">เข้าสู่ระบบ</button><button type="button" data-g="up" aria-pressed="${up}">สมัครสมาชิก</button></div>
    ${up ? `<label>ชื่อที่อยากให้เรียก<input id="gnk" maxlength="24" autocomplete="nickname" placeholder="เช่น ต้นกล้า"></label>` : '<p style="margin-top:16px">ยินดีต้อนรับกลับมา สวนของคุณรออยู่</p>'}
    <button type="button" class="gbt" data-g="google">${GG}<span>${up ? 'สมัครด้วย Google' : 'เข้าสู่ระบบด้วย Google'}</span></button>
    ${inApp ? '<p class="gerr">ถ้า Google ไม่ให้เข้า ให้เปิดลิงก์นี้ใน Safari หรือ Chrome แทน</p>' : ''}<p class="gerr" id="ger" role="alert">${note || ''}</p>
    <p class="dim gsm">${up ? 'ใช้บัญชี Google ยืนยันตัวตน ไม่ต้องตั้งรหัสผ่าน<br>การสมัครถือว่ารับทราบ <a href="privacy.html" target="_blank" rel="noopener">วิธีเก็บและใช้ข้อมูล</a>' : 'ยังไม่มีบัญชี กดแท็บสมัครสมาชิกด้านบน'}</p>` : way.google && !nw && !fg ? `<button type="button" class="gbt" data-g="google">${GG}<span>เข้าด้วย Google</span></button><p class="dim gsm">หรือใช้อีเมล</p>` : ''}${!way || way.google && !way.email && !nw ? '' : `
    ${fg || nw ? '' : `<div class="gtab" role="group"><button type="button" data-g="in" aria-pressed="${!up}">เข้าสู่ระบบ</button><button type="button" data-g="up" aria-pressed="${up}">สมัคร</button></div>`}
    ${nw ? '' : '<label>อีเมล<input id="gem" type="email" autocomplete="email" inputmode="email" required></label>'}
    ${fg ? '' : `<label>รหัสผ่าน${up || nw ? ' อย่างน้อย 8 ตัว' : ''}<input id="gpw" type="password" autocomplete="${up || nw ? 'new-password' : 'current-password'}" minlength="8" required></label><label class="gsh"><input type="checkbox" id="gse"> แสดงรหัสผ่าน</label>`}
    <p class="gerr" id="ger" role="alert">${note || ''}</p>
    <button class="go" id="ggo">${nw ? 'บันทึกรหัสใหม่' : fg ? 'ส่งลิงก์' : up ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</button>
    ${up ? '<p class="dim gsm">การสมัครถือว่ารับทราบ <a href="privacy.html" target="_blank" rel="noopener">วิธีเก็บและใช้ข้อมูล</a></p>' : fg ? '<button type="button" class="txt" data-g="in">กลับ</button>' : !nw && C.resetEmail ? '<button type="button" class="txt" data-g="forgot">ลืมรหัสผ่าน</button>' : ''}`}`}
    ${nw || fg ? '' : `<button type="button" class="${sb ? 'txt' : 'go'}" data-g="guest">ลองใช้ก่อน ยังไม่สมัคร</button>`+'<p class="dim gsm">ข้อมูลจะอยู่ในเครื่องนี้ก่อน สมัครทีหลังแล้วย้ายขึ้นบัญชีให้</p>'}</form>`;
    if ($('gem')) $('gem').value = keep; if ($('gnk')) $('gnk').value = kn; ways();
  }
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-g]'); if (!b) return; if (b.dataset.g === 'google') { const nk = $('gnk')?.value.trim(); if (mode === 'up' && $('gnk') && !nk) { $('ger').textContent = 'ใส่ชื่อที่อยากให้เรียกก่อนนะ'; $('gnk').focus(); return } b.disabled = true; set('nb-guest', null); set('nb-nick', nk || null); sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } }).then(({ error }) => { if (error) { b.disabled = false; $('ger').textContent = TH(error) } }); return } if (b.dataset.g === 'guest') { set('nb-guest', '1'); close(); go(); return } mode = b.dataset.g; gate() });
  document.addEventListener('change', e => { if (e.target.id === 'gse') $('gpw').type = e.target.checked ? 'text' : 'password' });
  document.addEventListener('submit', async e => {
    if (!e.target.classList.contains('gbx')) return; e.preventDefault(); if (!sb) return; if (!$('ggo')) { document.querySelector('.gbt')?.click(); return }
    const err = t => $('ger').textContent = t, em = $('gem')?.value.trim(), pw = $('gpw')?.value, b = $('ggo');
    if ($('gem') && !/^\S+@\S+\.\S+$/.test(em)) return err('ใส่อีเมลให้ถูกต้องก่อนนะ');
    if ($('gpw') && !pw) return err('ใส่รหัสผ่านก่อนนะ'); if ((mode === 'up' || mode === 'new') && pw.length < 8) return err('รหัสผ่านต้องยาวอย่างน้อย 8 ตัว');
    b.disabled = true; err('');
    try {
      const back = location.origin + location.pathname;
      const { data, error } = mode === 'up' ? await sb.auth.signUp({ email: em, password: pw, options: { emailRedirectTo: back } }) : mode === 'forgot' ? await sb.auth.resetPasswordForEmail(em, { redirectTo: back }) : mode === 'new' ? await sb.auth.updateUser({ password: pw }) : await sb.auth.signInWithPassword({ email: em, password: pw });
      if (error) throw error;
      if (mode === 'forgot') { mode = 'in'; return gate('ถ้าอีเมลนี้สมัครไว้ จะได้รับลิงก์ในไม่กี่นาที') }
      if (mode === 'up' && !data.session) { mode = 'in'; return gate('ส่งอีเมลยืนยันให้แล้ว เปิดลิงก์ในอีเมลก่อน แล้วค่อยเข้าสู่ระบบ') }
      set('nb-guest', null); location.replace(back);
    } catch (x) { err(TH(x)); b.disabled = false }
  });

  async function start() {
    if (get('nb-guest') && !get('nb-auth')) return go();
    if (!sb) return gate();
    let rec = false; sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') { rec = true; mode = 'new'; gate() } });
    const { data, error } = await sb.auth.getSession();
    if (rec) return;
    if (data?.session) { user = data.session.user; set('nbseen', '1'); return go() }
    /* ออฟไลน์แต่เคยเข้าแล้ว: ใช้ข้อมูลในเครื่องไปก่อน */
    if (get('study.uid') && (error?.name === 'AuthRetryableFetchError' || !navigator.onLine)) return go();
    const er = new URLSearchParams(location.search + '&' + location.hash.slice(1)).get('error_description');
    if (er) { history.replaceState(null, '', location.pathname); return gate(/denied|cancel/i.test(er) ? 'ยกเลิกการเข้าด้วย Google แล้ว' : 'เข้าด้วย Google ไม่สำเร็จ ลองใหม่อีกครั้ง') }
    gate(get('study.uid') ? 'หมดเวลาเข้าสู่ระบบ เข้าใหม่อีกครั้ง ข้อมูลยังอยู่' : '');
  }
  const wipe = () => { try { for (const k of Object.keys(localStorage)) if (k.startsWith('study.') || k.startsWith('nb-')) localStorage.removeItem(k) } catch {} };
  window.WEB = {
    on: !!sb, email: () => user?.email || '', since: () => user?.created_at || '', google: () => user?.app_metadata?.provider === 'google', login: m => { mode = m || 'in'; gate() }, nick: () => { const n = get('nb-nick'); set('nb-nick', null); return n }, err: TH,
    async out() { try { await sb.auth.signOut({ scope: 'local' }) } catch {} wipe(); location.reload() },
    async pass(p) { const { error } = await sb.auth.updateUser({ password: p }); if (error) throw error },
    async remove() { const { error } = await sb.rpc('delete_me'); if (error) throw error; try { await sb.auth.signOut({ scope: 'local' }) } catch {} wipe(); location.reload() }
  };
  start();
})();
