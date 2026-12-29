const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const page = document.body.dataset.page;

async function api(url, opts) {
  const res = await fetch('/api/' + url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let msg = 'Something went wrong. Please try again.';
    if (typeof data.detail === 'string') msg = data.detail;
    else if (Array.isArray(data.detail) && data.detail.length) {
      const d = data.detail[0];
      const field = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : 'field';
      msg = `${field}: ${d.msg || 'is not valid'}`;
    }
    throw new Error(msg);
  }
  return data;
}

const links = [['find', 'Find items'], ['post', 'Post item'], ['index.html#about', 'About us']];
document.body.insertAdjacentHTML('afterbegin', `<nav><a class="brand" href="index.html">Lost &amp; Found</a>${links.map(([h, t]) =>
  `<a href="${h.includes('.') ? h : h + '.html'}" ${h === page ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`);

const card = i => `<a class="tag" href="details.html?id=${i.id}">${i.image_url ? `<img src="${esc(i.image_url)}" alt="">` : ''}
  <span class="badge">${i.kind === 'lost' ? 'Lost' : 'Found'}</span><h3>${esc(i.title)}</h3><p>${esc(i.place)}</p></a>`;

async function showList() {
  const list = $('#list');
  try {
    const p = new URLSearchParams({ q: $('#q')?.value || '' });
    if ($('#kind')?.value) p.set('kind', $('#kind').value);
    const items = await api('items?' + p);
    list.innerHTML = (page === 'index' ? items.slice(0, 4) : items).map(card).join('') || '<p>No items match. Try fewer words, or post your own.</p>';
  } catch { list.textContent = 'Items could not be loaded. Refresh to try again.'; }
}
if ($('#list')) showList();
let timer;
$('.tools')?.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(showList, 300); });

if (page === 'details') api('items/' + encodeURIComponent(new URLSearchParams(location.search).get('id'))).then(i => {
  $('#item').innerHTML = `<div class="detail">${i.image_url ? `<img src="${esc(i.image_url)}" alt="">` : ''}
    <span class="badge">${i.kind === 'lost' ? 'Lost' : 'Found'}</span><h1>${esc(i.title)}</h1><p>${esc(i.description)}</p>
    <p><b>Place:</b> ${esc(i.place)}</p><p><b>Posted by:</b> ${esc(i.name)}</p>
    <div class="actions"><a class="btn" href="tel:${esc(i.phone)}">Call</a><a class="btn ghost" href="mailto:${esc(i.email)}">Email</a>
    <button class="btn ghost" id="got">I got my item</button></div>
    <div id="confirm" class="confirm" hidden>
      <p><b>Confirm removal.</b> Type <code>DELETE</code> to remove this post (use this when you got your item back).</p>
      <label>Confirmation text<input id="confirmText" placeholder="Type DELETE"></label>
      <div class="actions"><button class="btn danger" id="confirmDelete" type="button">Delete post</button>
      <button class="btn ghost" id="cancelDelete" type="button">Cancel</button></div>
      <p id="delMsg" role="status"></p>
    </div></div>`;

  const box = $('#confirm'), msg = $('#delMsg');
  $('#got').onclick = () => { box.hidden = false; $('#confirmText').focus(); };
  $('#cancelDelete').onclick = () => { box.hidden = true; msg.textContent = ''; $('#confirmText').value = ''; };
  $('#confirmDelete').onclick = async () => {
    const confirm = $('#confirmText').value.trim();
    if (confirm.toUpperCase() !== 'DELETE') { msg.textContent = 'Please type DELETE to confirm.'; return; }
    const btn = $('#confirmDelete');
    btn.disabled = true; msg.textContent = 'Deleting...';
    try {
      await api('items/' + encodeURIComponent(i.id) + '?confirm=' + encodeURIComponent(confirm), { method: 'DELETE' });
      $('#item').innerHTML = '<div class="detail"><h1>Post removed</h1><p>Glad you got your item back. This post has been deleted.</p><a class="btn" href="find.html">Browse items</a></div>';
    } catch (err) { msg.textContent = err.message; btn.disabled = false; }
  };
}).catch(() => $('#item').textContent = 'This item was not found.');

$('#post')?.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, btn = form.querySelector('button'), body = new FormData(form);
  btn.disabled = true; $('#msg').textContent = 'Posting...';
  try { const r = await api('items', { method: 'POST', body }); location.href = 'details.html?id=' + r.id; }
  catch (err) { $('#msg').textContent = err.message; btn.disabled = false; }
});



/* ---------- L&S chat bot ---------- */
document.body.insertAdjacentHTML('beforeend', `<button class="btn" id="chatbtn">L&amp;S chat bot</button>
<section id="chat" hidden aria-label="L&S chat bot"><header>L&amp;S chat bot</header><div id="log" aria-live="polite"></div>
<form id="say"><input aria-label="Message" autocomplete="off" placeholder="Type here"><button class="btn">Send</button></form></section>`);

let step = 'item', report = {};
const log = $('#log');
function add(html, cls = '') {
  const el = document.createElement('div');
  el.className = cls; el.innerHTML = html; log.append(el); log.scrollTop = log.scrollHeight;
  return el;
}
function choice(label, fn) {
  const b = document.createElement('button');
  b.textContent = label; b.onclick = () => { add(esc(label), 'user'); fn(); };
  log.append(b); log.scrollTop = log.scrollHeight;
}
const questions = {
  item: 'What did you lose? For example: black wallet.',
  description: 'Describe it: colour, brand, marks.',
  place: 'Where did you lose it?',
  name: 'Your name?', email: 'Your email?', phone: 'Your phone number?'
};
const ask = s => { step = s; add(questions[s]); };
function start() {
  report = {}; step = 'item';
  add('Hi, I’m L&amp;S. I can search found items and file your lost-item complaint. What did you lose? Type it below.');
  add('<a href="post.html">I found something instead</a>');
}
const order = ['description', 'place', 'name', 'email', 'phone'];

async function reply(text) {
  if (step === 'item') {
    report.title = text; step = 'wait';
    try {
      const hits = (await api('items?kind=found&q=' + encodeURIComponent(text))).slice(0, 3);
      add(hits.length ? 'These found items may match:' : 'Nothing matching has been found yet.');
      hits.forEach(i => add(`<a href="details.html?id=${i.id}">${esc(i.title)}, ${esc(i.place)}</a>`));
    } catch { add('I couldn’t search just now.'); }
    choice('File a complaint', () => step === 'wait' && ask('description'));
    choice('Start again', start);
    return;
  }
  if (!order.includes(step)) return add('Choose a button above.');
  const bad = { email: !/^[^@\s?&]+@[^@\s?&]+\.[^@\s?&]+$/.test(text), phone: !/^\+?[0-9 \-]{7,18}$/.test(text) }[step] || text.length < (step === 'description' ? 3 : 2);
  if (bad) return add('That doesn’t look right. ' + questions[step]);
  report[step] = text;
  const next = order[order.indexOf(step) + 1];
  if (next) return ask(next);
  step = 'wait';
  add(`File a complaint for <b>${esc(report.title)}</b> at ${esc(report.place)}? Your name, email and phone will be public on the post.`);
  choice('Yes, file it', submit);
  choice('Start again', start);
}
let sending = false;
async function submit() {
  if (sending || !report.phone) return;
  sending = true;
  const body = new FormData();
  Object.entries({ ...report, kind: 'lost' }).forEach(([k, v]) => body.append(k, v));
  try {
    const r = await api('items', { method: 'POST', body });
    report = {};
    add(`Complaint filed. <a href="details.html?id=${r.id}">View your post</a>`);
  } catch (e) { add(esc(e.message)); choice('Try again', submit); }
  sending = false;
}
const toggle = () => { $('#chat').hidden = !$('#chat').hidden; if (!log.children.length) start(); };
$('#chatbtn').onclick = toggle;
document.querySelectorAll('[data-chat]').forEach(b => b.onclick = toggle);
$('#say').onsubmit = e => {
  e.preventDefault();
  const input = e.target.querySelector('input'), text = input.value.trim();
  if (!text) return;
  input.value = ''; add(esc(text), 'user'); reply(text);
};
