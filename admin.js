/* admin.js: live dashboard (KPIs + Chart.js), user management table, desktop top bar and collapsible sidebar. */
export function initAdmin({ db, F, $, esc, fmt, toast, ask, askText, go, me, setCleanup }) {
  const { collection, onSnapshot, doc, updateDoc, deleteDoc } = F;
  const ts = r => r.createdAt?.toMillis?.() ?? Date.now();
  const watch = (cols, cb) => {
    const d = {}, offs = cols.map(c => onSnapshot(collection(db, c), s => { d[c] = s.docs.map(x => ({ id: x.id, ...x.data() })); cb(d); }, () => { d[c] ||= []; cb(d); }));
    return () => offs.forEach(f => f());
  };
  const tween = (b, n) => { const a = +b.dataset.v || 0, t0 = performance.now(); b.dataset.v = n; (function f(t) { const p = Math.min(1, (t - t0) / 700); b.textContent = Math.round(a + (n - a) * (1 - (1 - p) ** 3)); p < 1 && requestAnimationFrame(f); })(t0); };
  const GR = 'rgba(140,152,180,.18)', TX = 'rgba(140,152,180,.95)', COL = ['#3b82f6', '#8b5cf6', '#f43f5e', '#22d3ee', '#f59e0b', '#10b981'];
  const base = { responsive: true, maintainAspectRatio: false, animation: { duration: 900, easing: 'easeOutQuart' }, plugins: { legend: { labels: { color: TX, usePointStyle: true, boxWidth: 8 } }, tooltip: { backgroundColor: 'rgba(8,14,32,.92)', padding: 10, cornerRadius: 10 } } };
  const axes = { x: { grid: { display: false }, ticks: { color: TX } }, y: { beginAtZero: true, grid: { color: GR }, ticks: { color: TX, precision: 0 } } };

  function dash(el) {
    el.innerHTML = `<h2>Dashboard</h2><div class="stats" id="st"></div><div class="charts"><div class="card cc wide"><h3>Activity, last 14 days</h3><div class="cv"><canvas id="c1"></canvas></div></div><div class="card cc"><h3>Monthly comparison</h3><div class="cv"><canvas id="c2"></canvas></div></div><div class="card cc"><h3>Requests by type</h3><div class="cv"><canvas id="c3"></canvas></div></div></div>`;
    if (!window.Chart) el.querySelectorAll('.cv').forEach(c => c.innerHTML = '<p class="muted">Charts need an internet connection the first time.</p>');
    const ch = {}, K = [['Residents', 'residents'], ['Requests', 'requests'], ['Filed today', 'requests'], ['Open cases', 'complaints']];
    $('#st').innerHTML = K.map(k => `<div class="stat go" role="button" tabindex="0" data-go="${k[1]}"><i class="chev">›</i><b data-v="0">0</b>${k[0]}</div>`).join('');
    const put = (id, type, labels, sets, opt = {}) => {
      if (!window.Chart || !$('#' + id)) return; const c = ch[id];
      if (!c) { ch[id] = new Chart($('#' + id), { type, data: { labels, datasets: sets }, options: { ...base, ...opt } }); return; }
      c.data.labels = labels; sets.forEach((s, i) => c.data.datasets[i] ? Object.assign(c.data.datasets[i], s) : c.data.datasets.push(s)); c.data.datasets.length = sets.length; c.update();
    };
    const off = watch(['users', 'requests', 'complaints', 'alerts'], d => {
      if (!$('#st')) return;
      const U = d.users || [], R = d.requests || [], C = d.complaints || [], A = d.alerts || [], D = 864e5, d0 = new Date().setHours(0, 0, 0, 0);
      const v = [U.filter(u => u.role === 'resident').length, R.length, [...R, ...C, ...A].filter(x => ts(x) >= d0).length, R.filter(r => r.status === 'Pending').length + C.filter(c => c.status !== 'Resolved').length];
      document.querySelectorAll('#st b').forEach((b, i) => +b.dataset.v !== v[i] && tween(b, v[i]));
      const days = Array.from({ length: 14 }, (_, i) => d0 - (13 - i) * D), per = L => { const a = Array(14).fill(0); L.forEach(x => { const i = Math.floor((ts(x) - days[0]) / D); i >= 0 && i < 14 && a[i]++; }); return a; };
      const ln = (label, data, c) => ({ label, data, borderColor: c, backgroundColor: c + '22', fill: true, tension: .4, pointRadius: 2, pointHoverRadius: 5, borderWidth: 2 });
      put('c1', 'line', days.map(t => new Date(t).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })), [ln('Requests', per(R), COL[0]), ln('Complaints', per(C), COL[1]), ln('SOS alerts', per(A), COL[2])], { scales: axes, interaction: { mode: 'index', intersect: false } });
      const now = new Date(), ms = Array.from({ length: 6 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 5 + i, 1));
      const mi = L => { const a = Array(6).fill(0); L.forEach(x => { const t = new Date(ts(x)), i = ms.findIndex(m => m.getFullYear() === t.getFullYear() && m.getMonth() === t.getMonth()); i >= 0 && a[i]++; }); return a; };
      const bar = (label, data, c) => ({ label, data, backgroundColor: c, borderRadius: 8, borderSkipped: false, maxBarThickness: 28 });
      put('c2', 'bar', ms.map(m => m.toLocaleString('en-PH', { month: 'short' })), [bar('Requests', mi(R), COL[0]), bar('Complaints', mi(C), COL[1])], { scales: axes });
      const t = {}; R.forEach(r => { const k = r.title || 'Other'; t[k] = (t[k] || 0) + 1; }); const ks = Object.keys(t);
      put('c3', 'doughnut', ks.length ? ks : ['No requests yet'], [{ data: ks.length ? ks.map(k => t[k]) : [1], backgroundColor: ks.length ? COL : ['rgba(140,152,180,.3)'], borderWidth: 0, hoverOffset: 8 }], { cutout: '68%' });
    });
    setCleanup(() => { off(); Object.values(ch).forEach(c => c.destroy()); });
  }

  const COLS = [['name', 'Name'], ['purok', 'Purok'], ['role', 'Role'], ['verified', 'Status'], ['createdAt', 'Joined']];
  function users(el) {
    let all = [], q = '', f = 'all', s = ['name', 1];
    el.innerHTML = `<h2>User management</h2><div class="card ut"><div class="tools"><input id="uq" placeholder="Search name, purok or email" aria-label="Search users"><select id="uf" aria-label="Filter users"><option value="all">All users</option><option value="resident">Residents</option><option value="official">Officials</option><option value="ok">Verified</option><option value="no">Not verified</option></select></div><div class="tw"><table><thead><tr>${COLS.map(c => `<th data-s="${c[0]}">${c[1]}<i></i></th>`).join('')}<th></th></tr></thead><tbody id="tb"></tbody></table></div></div>`;
    const val = (u, k) => k === 'createdAt' ? ts(u) : k === 'verified' ? +!!u.verified : String(u[k] || '').toLowerCase();
    const draw = () => {
      const rows = all.filter(u => (f === 'all' || u.role === f || (f === 'ok' && u.verified) || (f === 'no' && !u.verified)) && JSON.stringify([u.name, u.purok, u.email, u.phone]).toLowerCase().includes(q)).sort((a, b) => (val(a, s[0]) > val(b, s[0]) ? 1 : val(a, s[0]) < val(b, s[0]) ? -1 : 0) * s[1]);
      $('#tb').innerHTML = rows.map(u => `<tr><td><b>${esc(u.name)}</b><small>${esc(u.email)}</small></td><td>${esc(u.purok) || '–'}</td><td><span class="badge ${u.role === 'official' ? 'Released' : 'Reported'}">${esc(u.role)}</span></td><td><span class="badge ${u.verified ? 'Approved' : 'Pending'}">${u.verified ? 'Verified' : 'Not verified'}</span></td><td>${esc(fmt(u.createdAt))}</td><td class="act"><button class="btn sm gold" data-a="e" data-id="${u.id}">Edit</button><button class="btn sm gold" data-a="v" data-id="${u.id}">${u.verified ? 'Unverify' : 'Verify'}</button><button class="btn sm red" data-a="d" data-id="${u.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No matching users.</td></tr>';
      el.querySelectorAll('th[data-s]').forEach(h => h.setAttribute('aria-sort', h.dataset.s === s[0] ? (s[1] > 0 ? 'ascending' : 'descending') : 'none'));
    };
    $('#uq').oninput = e => { q = e.target.value.toLowerCase(); draw(); };
    $('#uf').onchange = e => { f = e.target.value; draw(); };
    el.querySelector('thead').onclick = e => { const h = e.target.closest('th[data-s]'); if (!h) return; s = [h.dataset.s, s[0] === h.dataset.s ? -s[1] : 1]; draw(); };
    $('#tb').onclick = async e => {
      const b = e.target.closest('button'), u = b && all.find(x => x.id === b.dataset.id); if (!u) return;
      if (b.dataset.a === 'e') { const v = await askText('Edit user', [['Name', u.name || ''], ['Purok', u.purok || ''], ['Mobile', u.phone || '']]); if (!v || !v[0].trim()) return; await updateDoc(doc(db, 'users', u.id), { name: v[0].trim(), purok: v[1].trim(), phone: v[2].trim() }); toast('User updated'); }
      else if (b.dataset.a === 'v') { await updateDoc(doc(db, 'users', u.id), { verified: !u.verified }); toast(u.verified ? 'Verification removed' : 'User verified'); }
      else if (u.id === me().uid) toast('You cannot delete your own profile');
      else if (await ask(`Delete the profile of ${u.name}? Their sign-in account stays in Firebase Authentication until you remove it there.`, 'Delete')) { await deleteDoc(doc(db, 'users', u.id)); toast('Profile deleted'); }
    };
    setCleanup(watch(['users'], d => { all = d.users || []; draw(); }));
  }

  function chrome() {
    let t = $('.tb');
    if (!t) {
      t = document.createElement('div'); t.className = 'tb';
      t.innerHTML = '<button type="button" data-t="s" aria-label="Search">🔍<span>Search</span><kbd>Ctrl K</kbd></button><button type="button" data-t="n" aria-label="Notifications">🔔</button><button type="button" data-t="p" class="av3" aria-label="My profile"></button>';
      t.onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.t; if (k === 's') dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); else go(k === 'n' ? (me().role === 'official' ? 'alerts' : 'notes') : 'profile'); };
      $('#app').append(t);
      const sb = document.createElement('button'); sb.type = 'button'; sb.className = 'sbt'; sb.setAttribute('aria-label', 'Collapse menu'); sb.textContent = '‹';
      sb.onclick = () => { const o = $('#app').classList.toggle('mini'); sb.textContent = o ? '›' : '‹'; try { localStorage.mini = o ? 1 : ''; } catch (_) { } };
      $('.brand').append(sb); try { localStorage.mini && sb.click(); } catch (_) { }
    }
    t.querySelector('.av3').textContent = (me().name || '?')[0].toUpperCase();
  }
  return { dash, users, chrome };
}
