/* บัญชีและที่เก็บข้อมูล: ทำหน้าที่แทนระบบเดิมของแอป แอปเรียกผ่าน claude.use('db') และ claude.use('user') เหมือนเดิม */
(() => {
  const C = window.SITE || {}, on = /^https:\/\/|^http:\/\/localhost/.test(C.url || '') && !!C.key;
  const badKey = /^sb_secret_/.test(C.key || '') || (() => { try { return JSON.parse(atob(C.key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role' } catch { return false } })();
  /* จดจำฉัน: ปกติเก็บการเข้าสู่ระบบไว้ในเครื่อง ถ้าไม่ติ๊กจะเก็บแค่จนปิดแอป */
  const keepMe = () => { try { return localStorage.getItem('nb-mem') !== '0' } catch { return true } }, box2 = () => keepMe() ? localStorage : sessionStorage;
  const jar = { getItem: k => { try { return box2().getItem(k) } catch { return null } }, setItem: (k, v) => { try { box2().setItem(k, v) } catch {} }, removeItem: k => { try { localStorage.removeItem(k); sessionStorage.removeItem(k) } catch {} } };
  const sb = on && !badKey ? supabase.createClient(C.url, C.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'nb-auth', storage: jar } }) : null;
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
        document.addEventListener('visibilitychange', again); addEventListener('online', () => last === null ? location.reload() : again()); const t = setInterval(again, 25000);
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
    return /banned/.test(m) ? 'บัญชีนี้ถูกระงับอยู่ ติดต่อเจ้าของเว็บถ้าคิดว่าเข้าใจผิด' : /username_taken/.test(m) ? 'ชื่อนี้มีคนใช้แล้ว ลองชื่ออื่น' : /username_bad/.test(m) ? 'ใช้ a-z ตัวเล็ก ตัวเลข หรือ _ ความยาว 3–20 ตัว และขึ้นต้นด้วยตัวอักษร' : /too_many/.test(m) ? 'ลองผิดหลายครั้งเกินไป รอ 15 นาที หรือเข้าด้วย Google ได้เลย' : /google_only/.test(m) ? 'ต้องสมัครด้วย Google เท่านั้น' : /reauth/.test(m) ? 'ออกจากระบบแล้วเข้าด้วย Google ใหม่ก่อน ค่อยตั้งรหัส' : /invalid_credentials|invalid login/.test(m) ? '@username หรือรหัสผ่านไม่ถูกต้อง' : /already|user_already_exists/.test(m) ? 'อีเมลนี้สมัครไว้แล้ว ลองเข้าสู่ระบบแทน' : /weak_password|password should/.test(m) ? 'รหัสผ่านเดาง่ายไป ใช้อย่างน้อย 8 ตัว และอย่าใช้รหัสที่ใช้บ่อย' : /not_confirmed|not confirmed/.test(m) ? 'ยังไม่ได้ยืนยันอีเมล เปิดลิงก์ในอีเมลก่อน' : /not authorized|email_address_not_authorized/.test(m) ? 'เว็บนี้ยังส่งอีเมลไม่ได้ บอกเจ้าของเว็บให้ปิด Confirm email' : /rate/.test(m) ? 'ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่' : /signup.*disabled|signups not allowed/.test(m) ? 'ตอนนี้ปิดรับสมัครอยู่' : /invalid.*email|email_address_invalid|validate email/.test(m) ? 'อีเมลไม่ถูกต้อง' : /same_password|different from the old/.test(m) ? 'รหัสผ่านใหม่ต้องไม่เหมือนเดิม' : /fetch|network|failed to/.test(m) ? 'ต่ออินเทอร์เน็ตไม่ได้ ลองใหม่อีกครั้ง' : 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง' };
  let note0 = '', mode = get('nbseen') ? 'in' : 'up', way = null;
  const inApp = /\bLine\/|FBAN|FBAV|Instagram|TikTok|musical_ly/i.test(navigator.userAgent);
  /* ถาม Supabase ว่าเปิดทางเข้าไหนไว้บ้าง ปุ่ม Google จะขึ้นเองเมื่อเปิดใน Supabase */
  async function ways() {
    if (way || !sb) return; try { const x = await (await fetch(C.url + '/auth/v1/settings', { headers: { apikey: C.key } })).json(); way = { google: !!x.external?.google, email: x.external?.email !== false } } catch { way = { google: true, email: false } }
    if ($('gate')) gate($('ger')?.textContent || note0);
  }
  const GG = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 2.9-2.2 5.4-4.7 7.1l7.6 5.9c4.4-4.1 6.9-10.200 6.900-17.500z"/><path fill="#FBBC05" d="M10.500 28.700c-.5-1.500-.8-3.000-.8-4.700s.3-3.200.8-4.700l-7.900-6.100C1 16.500 0 20.100 0 24s1 7.500 2.600 10.800l7.900-6.100z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.600-5.900c-2.100 1.400-4.900 2.300-8.300 2.300-6.300 0-11.600-4.200-13.500-9.900l-7.900 6.100C6.500 42.600 14.600 48 24 48z"/></svg>';
  const close = () => { $('gate')?.remove(); document.documentElement.classList.remove('gated') };
  function gate(note) {
    if (note) note0 = note; else note0 = '';
    let g = $('gate'); if (!g) { g = document.createElement('div'); g.id = 'gate'; document.body.append(g) } document.documentElement.classList.add('gated');
    const up = mode === 'up', kn = $('gnk')?.value || '', ku = $('gun')?.value || '', kp = $('gpw')?.value || '';
    const goog = t => `<button type="button" class="gbt" data-g="google">${GG}<span>${t}</span></button>${inApp ? '<p class="gerr">ถ้า Google ไม่ให้เข้า ให้เปิดลิงก์นี้ใน Safari หรือ Chrome แทน</p>' : ''}`, mem = `<label class="gsh"><input type="checkbox" id="gme" ${keepMe() ? 'checked' : ''}><span>จดจำฉันไว้ในเครื่องนี้</span></label>`, err = `<p class="gerr" id="ger" role="alert">${note || ''}</p>`;
    g.innerHTML = `<div class="gsc" aria-hidden="true"><img class="ggr" src="img/b_meadow.webp" alt=""><img class="gtr" src="img/t_sakura_c.webp" alt=""><img class="gca" src="img/p_cat-orange_s.webp" alt=""><img class="gdo" src="img/p_dog-shiba_s.webp" alt=""></div>
    <form class="gbx" novalidate><h1>ใต้ร่มไม้</h1><p class="dim">วางแผน จับเวลา แล้วปลูกสวนไปด้วยกัน</p>${okUn(get('nb-add')) ? `<p class="ginv"><b>@${get('nb-add')}</b> ชวนคุณมาอ่านด้วยกัน<br><span class="dim">สมัครหรือเข้าสู่ระบบ แล้วเพิ่มเป็นเพื่อนได้เลย</span></p>` : ''}
    ${!on || badKey ? `<p class="gerr" role="alert">${badKey ? 'ใส่คีย์ผิดชนิด ต้องใช้ Publishable key หรือ anon key ลบคีย์นี้ออกจากเว็บ แล้วเปลี่ยนคีย์ใหม่ใน Supabase ทันที' : 'ระบบสมาชิกกำลังเตรียมอยู่ ตอนนี้กดลองใช้ก่อนได้เลย'}</p>` : !way ? '<p class="dim" style="margin-top:18px">กำลังโหลด…</p>' : `<div class="gtab" role="group"><button type="button" data-g="in" aria-pressed="${!up}">เข้าสู่ระบบ</button><button type="button" data-g="up" aria-pressed="${up}">สมัครสมาชิก</button></div>
    ${up ? `<label>ชื่อที่อยากให้เรียก<input id="gnk" maxlength="24" autocomplete="nickname" placeholder="เช่น ต้นกล้า"></label>${goog('สมัครด้วย Google')}${err}<p class="dim gsm">ใช้บัญชี Google ยืนยันตัวตน${way.email ? ' แล้วตั้ง @username กับรหัสผ่านในขั้นต่อไป' : ' ไม่ต้องตั้งรหัสผ่าน'}<br>การสมัครถือว่ารับทราบ <a href="privacy.html" target="_blank" rel="noopener">วิธีเก็บและใช้ข้อมูล</a></p>`
      : way.email ? `<label>@username<input id="gun" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="21" placeholder="เช่น @tonkla"></label><label>รหัสผ่าน<input id="gpw" type="password" autocomplete="current-password" maxlength="72"></label><label class="gsh"><input type="checkbox" id="gse"> แสดงรหัสผ่าน</label>${mem}${err}<button class="go" id="ggo">เข้าสู่ระบบ</button><p class="dim gsm" style="margin-top:14px">หรือ</p>${goog('เข้าสู่ระบบด้วย Google')}<p class="dim gsm">ลืมรหัสผ่าน เข้าด้วย Google แล้วตั้งใหม่ได้ที่ ตั้งค่า > จัดการบัญชี</p>`
      : `<p style="margin-top:16px">ยินดีต้อนรับกลับมา สวนของคุณรออยู่</p>${mem}${goog('เข้าสู่ระบบด้วย Google')}${err}<p class="dim gsm">ยังไม่มีบัญชี กดแท็บสมัครสมาชิกด้านบน</p>`}`}
    <button type="button" class="${sb ? 'txt' : 'go'}" data-g="guest">ลองใช้ก่อน ยังไม่สมัคร</button><p class="dim gsm">ข้อมูลจะอยู่ในเครื่องนี้ก่อน สมัครทีหลังแล้วย้ายขึ้นบัญชีให้</p></form>`;
    if ($('gnk')) $('gnk').value = kn; if ($('gun')) { $('gun').value = ku; $('gpw').value = kp } ways();
  }
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-g]'); if (!b) return; if (b.dataset.g === 'google') { const nk = $('gnk')?.value.trim(); if (mode === 'up' && $('gnk') && !nk) { $('ger').textContent = 'ใส่ชื่อที่อยากให้เรียกก่อนนะ'; $('gnk').focus(); return } b.disabled = true; set('nb-guest', null); set('nb-nick', nk || null); sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } }).then(({ error }) => { if (error) { b.disabled = false; $('ger').textContent = TH(error) } }); return } if (b.dataset.g === 'guest') { set('nb-guest', '1'); close(); go(); return } mode = b.dataset.g; gate() });
  document.addEventListener('change', e => { if (e.target.id === 'gme') set('nb-mem', e.target.checked ? null : '0'); if (e.target.id === 'gse') $('gpw').type = e.target.checked ? 'text' : 'password' });
  document.addEventListener('submit', async e => {
    if (!e.target.classList.contains('gbx')) return; e.preventDefault(); if (!sb) return; if (!$('ggo')) { document.querySelector('.gbt')?.click(); return }
    const err = t => $('ger').textContent = t, un = $('gun').value.trim().replace(/^@/, '').toLowerCase(), pw = $('gpw').value, b = $('ggo');
    if (un.includes('@')) return err('ใส่ @username ไม่ใช่อีเมลนะ'); if (!un || !pw) return err('ใส่ @username กับรหัสผ่านก่อนนะ');
    b.disabled = true; err('');
    try {
      const { data, error } = await sb.rpc('username_login', { name: un, pass: pw }); if (error) throw error;
      if (!data?.email) throw { message: data?.error === 'too_many' ? 'too_many' : 'invalid login' };
      const r = await sb.auth.signInWithPassword({ email: data.email, password: pw }); if (r.error) throw r.error;
      set('nb-guest', null); location.replace(location.origin + location.pathname);
    } catch (x) { err(TH(x)); b.disabled = false }
  });

  const wipe = () => { try { for (const k of Object.keys(localStorage)) if (k.startsWith('study.') || k.startsWith('nb-')) localStorage.removeItem(k); jar.removeItem('nb-auth') } catch {} };
  /* ลิงก์ชวนเพื่อน ?add=ชื่อ จำไว้จนกว่าจะเข้าสู่ระบบเสร็จ */
  const okUn = n => /^[a-z][a-z0-9_]{2,19}$/.test(n || ''); let inv0 = '';
  try { const u = new URL(location.href), n = (u.searchParams.get('add') || '').replace(/^@/, '').toLowerCase(); if (okUn(n) && get('nb-noadd') !== n) inv0 = n; if (u.searchParams.has('add')) { u.searchParams.delete('add'); u.searchParams.delete('openExternalBrowser'); history.replaceState(null, '', u.pathname + u.search + u.hash) } } catch {}
  /* มือถือและแท็บเล็ต: ให้เพิ่มลงหน้าจอโฮมก่อนใช้ เปิดจากไอคอนแล้วจะไม่ขึ้นอีก */
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || /Macintosh/.test(ua) && navigator.maxTouchPoints > 1, droid = /Android/.test(ua);
  const homed = () => navigator.standalone === true || matchMedia('(display-mode: standalone),(display-mode: fullscreen),(display-mode: minimal-ui)').matches;
  const ses = (k, v) => { try { return v === undefined ? sessionStorage.getItem(k) : sessionStorage.setItem(k, v) } catch { return null } };
  let ask = null;
  function a2h(done) {
    let d = $('a2h'); if (!done && (homed() || !(ios || droid) || ses('nb-web') || /[?&](code|error)=/.test(location.search) || get('study.T') && get('study.T') !== 'null')) return d?.remove();
    /* ไอโฟนจำลิงก์ชวนเพื่อนไว้กับไอคอนด้วย */
    if (ios && inv0) { document.querySelector('link[rel=manifest]')?.remove(); try { history.replaceState(null, '', location.pathname + '?add=' + inv0) } catch {} }
    if (!d) { d = document.createElement('div'); d.id = 'a2h'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'a2t'); document.body.append(d) }
    const sh = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>', pl = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.500v7M8.500 12h7"/></svg>', li = (i, t) => `<li>${i}<span>${t}</span></li>`;
    const steps = inApp ? li(sh, 'กดเมนู แล้วเลือก<b>เปิดในเบราว์เซอร์</b> (Safari หรือ Chrome)') + li(pl, 'เปิดแล้วจะมีวิธีเพิ่มลงหน้าจอโฮมให้')
      : ios ? li(sh, 'กดปุ่ม<b>แชร์</b> ถ้าไม่เห็น ให้กด <b>•••</b> ก่อน') + li(pl, 'เลื่อนลงแล้วเลือก<b>เพิ่มไปยังหน้าจอโฮม</b> กดเพิ่ม') + li('<img src="icon5-180.png" alt="">', 'เปิดจากไอคอน<b>ใต้ร่มไม้</b> แล้วเข้าสู่ระบบที่นั่น')
      : ask ? '' : li('<b class="d3">⋮</b>', 'กดเมนู <b>⋮</b> มุมขวาบนของ Chrome') + li(pl, 'เลือก<b>เพิ่มลงในหน้าจอหลัก</b> หรือ<b>ติดตั้งแอป</b>') + li('<img src="icon5-180.png" alt="">', 'เปิดจากไอคอน<b>ใต้ร่มไม้</b>');
    d.innerHTML = `<div class="abx"><img class="aic" src="icon5-180.png" alt=""><h1 id="a2t">${done ? 'เพิ่มแล้ว' : 'เพิ่มลงหน้าจอโฮมก่อนนะ'}</h1><p class="dim">${done ? 'ปิดหน้านี้ แล้วเปิดจากไอคอนใต้ร่มไม้บนหน้าจอโฮมได้เลย' : 'เปิดได้เต็มจอเหมือนแอปจริง ไม่ต้องหาลิงก์ และไม่ต้องโหลดจากสโตร์'}</p>${done ? '' : `${steps ? `<ol>${steps}</ol>` : ''}${ask ? '<button type="button" class="go" data-a2="add">เพิ่มลงหน้าจอหลัก</button>' : ''}`}<button type="button" class="txt" data-a2="skip">${done ? 'ใช้ในหน้านี้ต่อ' : 'เครื่องนี้เพิ่มไม่ได้ ใช้ในเบราว์เซอร์'}</button></div>`;
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; if ($('a2h')) a2h() });
  addEventListener('appinstalled', () => { ask = null; if ($('a2h')) a2h(true) });
  document.addEventListener('click', async e => { const b = e.target.closest?.('[data-a2]'); if (!b) return; if (b.dataset.a2 === 'skip') { ses('nb-web', '1'); return $('a2h')?.remove() } if (ask) { const q = ask; ask = null; q.prompt(); const r = await q.userChoice.catch(() => null); if (r?.outcome !== 'accepted') a2h() } });
  a2h();
  async function start() {
    if (!keepMe() && !jar.getItem('nb-auth') && !/[?&]code=/.test(location.search)) { let q = {}; try { q = JSON.parse(get('study.Q') || '{}') } catch {} if (!Object.keys(q).length && get('study.uid')) { wipe(); set('nbseen', '1'); set('nb-mem', '0') } }
    if (inv0) set('nb-add', inv0);
    if (get('nb-guest') && !jar.getItem('nb-auth') && !inv0) return go();
    if (!sb) return gate();
    const { data, error } = await sb.auth.getSession();
    if (data?.session) { user = data.session.user; set('nbseen', '1'); if (keepMe()) try { navigator.storage?.persist?.().catch(() => {}) } catch {} return go() }
    /* ออฟไลน์แต่เคยเข้าแล้ว: ใช้ข้อมูลในเครื่องไปก่อน */
    if (get('study.uid') && (error?.name === 'AuthRetryableFetchError' || !navigator.onLine)) return go();
    const er = new URLSearchParams(location.search + '&' + location.hash.slice(1)).get('error_description');
    if (er) { history.replaceState(null, '', location.pathname); return gate(/banned/i.test(er) ? TH({ message: er }) : /denied|cancel/i.test(er) ? 'ยกเลิกการเข้าด้วย Google แล้ว' : 'เข้าด้วย Google ไม่สำเร็จ ลองใหม่อีกครั้ง') }
    gate(get('study.uid') ? 'หมดเวลาเข้าสู่ระบบ เข้าใหม่อีกครั้ง ข้อมูลยังอยู่' : '');
  }
  window.WEB = {
    on: !!sb, email: () => user?.email || '', since: () => user?.created_at || '', google: () => user?.app_metadata?.provider === 'google', login: m => { mode = m || 'in'; gate() }, nick: () => { const n = get('nb-nick'); set('nb-nick', null); return n }, err: TH, inv: x => { if (x === 'no') set('nb-noadd', get('nb-add')); if (x) return set('nb-add', null); const n = get('nb-add'); return okUn(n) ? n : '' },
    async out() { try { await sb.auth.signOut({ scope: 'local' }) } catch {} wipe(); location.reload() },
    async rpc(f, a) { const { data, error } = await sb.rpc(f, a || {}); if (error) throw error; return data },
    async uname() { const { data, error } = await sb.from('profiles').select('username').maybeSingle(); if (error) throw error; return data?.username || '' },
    async claim(n) { const { data, error } = await sb.rpc('claim_username', { name: n }); if (error) throw error; return data }, async free(n) { const { data, error } = await sb.rpc('username_free', { name: n }); if (error) throw error; return data },
    async pass(p) { const { error } = await sb.auth.updateUser({ password: p }); if (error) throw error },
    async remove() { const { error } = await sb.rpc('delete_me'); if (error) throw error; try { await sb.auth.signOut({ scope: 'local' }) } catch {} wipe(); location.reload() }
  };
  start();
})();
