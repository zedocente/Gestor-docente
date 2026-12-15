'use strict';
/* Gestor Docente: PWA de gestão da carreira docente.
   Dados: IndexedDB no aparelho (funciona offline) + arquivo JSON no Google Drive (sincronização).
   Escopo do Google: drive.file (o app só enxerga arquivos e pastas que ele mesmo criou). */

const APP_VERSION = '3.1.0';
// drive.file: o app grava só nos arquivos que ele cria. drive.readonly: lê as atualizações que o Claude deixa no seu Drive.
const SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly';
const UPDATE_PREFIX = 'gestor-docente-atualizacao';
// ID público do cliente OAuth do Gestor Docente (não é senha; pode ficar no código).
const DEFAULT_CLIENT_ID = '932620403584-rggbjqp2oqnmomuf668gkgofhc09bimu.apps.googleusercontent.com';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const ROOT_NAME = 'Gestor Docente';
const DATA_NAME = 'gestor-docente-dados.json';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

const EIXOS = ['Ensino', 'Pesquisa', 'Extensão', 'Gestão', 'Orientação', 'Bancas e pareceres', 'Palestras e eventos', 'Funcional'];
const PASTAS = {
  'Ensino': '01 Ensino',
  'Pesquisa': '02 Pesquisa',
  'Extensão': '03 Extensão',
  'Gestão': '04 Gestão e representação',
  'Orientação': '05 Orientações',
  'Bancas e pareceres': '06 Bancas e pareceres',
  'Palestras e eventos': '07 Palestras e eventos',
  'Funcional': '09 Documentos funcionais'
};
const PASTA_DOSSIE = '08 Dossiê de progressão';
const CATEGORIAS = {
  'Ensino': ['Prêmio ou distinção', 'Disciplina na graduação', 'Disciplina na pós-graduação', 'Orientação de estágio', 'Monitoria', 'Material didático', 'Plano de ensino'],
  'Pesquisa': ['Artigo publicado', 'Artigo submetido', 'Capítulo de livro', 'Livro', 'Projeto de pesquisa', 'Grupo de pesquisa', 'Trabalho em evento', 'Proposta a edital'],
  'Extensão': ['Projeto de extensão', 'Curso de extensão', 'Ação de extensão', 'Evento organizado', 'Coordenação de programa'],
  'Gestão': ['Comissão', 'Coordenação', 'Representação em colegiado', 'Portaria de designação', 'Câmara ou conselho'],
  'Orientação': ['Mestrado', 'Doutorado', 'Iniciação científica', 'Trabalho de conclusão de curso', 'Pós-doutorado', 'Coorientação'],
  'Bancas e pareceres': ['Banca de mestrado', 'Banca de doutorado', 'Banca de qualificação', 'Banca de TCC', 'Banca de concurso', 'Parecer para periódico', 'Parecer de projeto', 'Parecer de extensão'],
  'Palestras e eventos': ['Apresentação de trabalho', 'Palestra proferida', 'Mesa-redonda', 'Minicurso ministrado', 'Oficina ministrada', 'Participação em evento', 'Comissão científica de evento'],
  'Funcional': ['Portaria', 'Título acadêmico', 'Avaliação de desempenho', 'Progressão', 'Estágio probatório']
};
const COLS = ['atividades', 'orientandos', 'projetos', 'producao', 'metas'];

// basic: aparece logo no formulário. O resto fica em "Mais detalhes", para registrar rápido.
const SCHEMAS = {
  atividades: {
    titulo: 'Atividades', novo: 'Registrar atividade', editar: 'Editar atividade',
    fields: [
      { k: 'descricao', label: 'O que você fez?', type: 'textarea', req: true, basic: true, ph: 'Ex.: Banca de qualificação de Fulana, PPGECM/UFPE' },
      { k: 'eixo', label: 'Eixo', type: 'chips', options: EIXOS, req: true, basic: true },
      { k: 'data', label: 'Quando?', type: 'date', req: true, basic: true },
      { k: 'categoria', label: 'Tipo', type: 'text', list: 'dl-categoria', hint: 'Escolha uma sugestão ou escreva outra.' },
      { k: 'candidato', label: 'Nome do candidato (bancas)', type: 'text' },
      { k: 'tituloTrabalho', label: 'Título do trabalho (bancas)', type: 'text' },
      { k: 'membros', label: 'Outros membros da banca', type: 'text' },
      { k: 'dataFim', label: 'Até quando', type: 'date', half: true },
      { k: 'emAndamento', label: 'Ainda em andamento', type: 'checkbox' },
      { k: 'local', label: 'Onde (instituição, programa ou evento)', type: 'text' },
      { k: 'papel', label: 'Seu papel', type: 'text', ph: 'Coordenador, membro, orientador...', half: true },
      { k: 'cargaHoraria', label: 'Horas', type: 'number', half: true },
      { k: 'comprovanteStatus', label: 'Comprovante', type: 'select', options: ['Pendente', 'Arquivado', 'Não se aplica'], def: 'Pendente', half: true },
      { k: 'lattes', label: 'Já está no Lattes', type: 'checkbox' },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  orientandos: {
    titulo: 'Orientandos', novo: 'Novo orientando', editar: 'Editar orientando',
    fields: [
      { k: 'nome', label: 'Nome', type: 'text', req: true, basic: true },
      { k: 'nivel', label: 'Nível', type: 'chips', options: ['Mestrado', 'Doutorado', 'Iniciação científica', 'Trabalho de conclusão de curso', 'Pós-doutorado', 'Coorientação'], req: true, basic: true },
      { k: 'proximoMarco', label: 'Próximo passo', type: 'text', basic: true, ph: 'Ex.: entregar texto de qualificação' },
      { k: 'prazoMarco', label: 'Até quando?', type: 'date', basic: true },
      { k: 'programa', label: 'Programa ou curso', type: 'text' },
      { k: 'tema', label: 'Tema ou título provisório', type: 'text' },
      { k: 'ingresso', label: 'Ingresso', type: 'date', half: true },
      { k: 'prazoDefesa', label: 'Prazo final de defesa', type: 'date', half: true },
      { k: 'fase', label: 'Fase atual', type: 'select', options: ['Disciplinas', 'Projeto', 'Qualificação', 'Produção de dados', 'Escrita', 'Defesa marcada', 'Concluído'], half: true },
      { k: 'situacao', label: 'Situação', type: 'select', options: ['Ativo', 'Concluído', 'Desligado'], def: 'Ativo', half: true },
      { k: 'lattes', label: 'Já está no Lattes', type: 'checkbox' },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  projetos: {
    titulo: 'Projetos e vínculos', novo: 'Novo projeto ou vínculo', editar: 'Editar projeto ou vínculo',
    fields: [
      { k: 'nome', label: 'Nome', type: 'text', req: true, basic: true },
      { k: 'tipo', label: 'Tipo', type: 'chips', options: ['Pesquisa', 'Extensão', 'Ensino', 'Gestão', 'Grupo de pesquisa', 'Vínculo com programa'], req: true, basic: true },
      { k: 'situacao', label: 'Situação', type: 'select', options: ['Proposta', 'Em andamento', 'Concluído', 'Suspenso'], def: 'Em andamento', basic: true },
      { k: 'papel', label: 'Seu papel', type: 'text' },
      { k: 'financiamento', label: 'Financiamento ou edital', type: 'text' },
      { k: 'inicio', label: 'Início', type: 'date', half: true },
      { k: 'fim', label: 'Término', type: 'date', half: true },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  producao: {
    titulo: 'Produção bibliográfica', novo: 'Nova produção', editar: 'Editar produção',
    fields: [
      { k: 'titulo', label: 'Título', type: 'textarea', req: true, basic: true },
      { k: 'situacao', label: 'Situação', type: 'chips', options: ['Em elaboração', 'Submetido', 'Em avaliação', 'Em correção', 'Aceito', 'Publicado', 'Recusado'], def: 'Em elaboração', basic: true },
      { k: 'tipo', label: 'Tipo', type: 'select', options: ['Artigo', 'Capítulo de livro', 'Livro', 'Trabalho completo em evento', 'Resumo em anais de evento', 'Produto educacional', 'Outro'], req: true, half: true, basic: true },
      { k: 'ano', label: 'Ano', type: 'number', half: true, basic: true },
      { k: 'veiculo', label: 'Periódico, editora ou evento', type: 'text' },
      { k: 'dataSituacao', label: 'Data da situação', type: 'date', hint: 'Ex.: data da submissão. Serve para avisar quando a revista demora a responder.' },
      { k: 'doi', label: 'DOI ou link', type: 'text' },
      { k: 'lattes', label: 'Já está no Lattes', type: 'checkbox' },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  metas: {
    titulo: 'Metas', novo: 'Nova meta', editar: 'Editar meta',
    fields: [
      { k: 'meta', label: 'O que você quer alcançar?', type: 'textarea', req: true, basic: true },
      { k: 'prazo', label: 'Até quando?', type: 'date', basic: true },
      { k: 'eixo', label: 'Eixo', type: 'select', options: EIXOS.concat(['Carreira']), half: true },
      { k: 'situacao', label: 'Situação', type: 'select', options: ['Aberta', 'Em andamento', 'Concluída'], def: 'Aberta', half: true },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  }
};

/* ---------- Utilidades ---------- */
const $ = (s, el = document) => el.querySelector(s);
const now = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function parseDate(s) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function fmtDate(s) {
  const d = parseDate(s);
  return d ? d.toLocaleDateString('pt-BR') : '';
}
function fmtMonth(d) { return d.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', ''); }
function today() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function daysUntil(s) { const d = parseDate(s); return d ? Math.round((d - today()) / 86400000) : null; }
function addMonths(d, n) { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; }
function isoDay(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function live(col) { return (S[col] || []).filter(r => !r.del); }
function toast(msg, ms = 3200, acao) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (acao ? `<button type="button" class="toast-btn" data-act="toastAcao">${esc(acao.label)}</button>` : '');
  toast._fn = acao ? acao.fn : null;
  t.classList.toggle('acao', !!acao);
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.classList.remove('show'); toast._fn = null; }, ms);
}

/* ---------- Armazenamento local (IndexedDB, com localStorage de reserva) ---------- */
const store = (() => {
  let dbp = null;
  function open() {
    if (!dbp) dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('gestor-docente', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    });
    return dbp;
  }
  async function get(k) {
    try {
      const db = await open();
      return await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    } catch (e) {
      try { const v = localStorage.getItem('gd-' + k); return v ? JSON.parse(v) : undefined; } catch (_) { return undefined; }
    }
  }
  async function set(k, v) {
    try {
      const db = await open();
      await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
    } catch (e) {
      try { localStorage.setItem('gd-' + k, JSON.stringify(v)); } catch (_) { toast('Não consegui salvar neste aparelho. Exporte um backup.'); }
    }
  }
  return { get, set };
})();

/* ---------- Estado ---------- */
let S = null; // dados sincronizados
let L = { clientId: '', rootId: '', dataFileId: '', folders: {}, lastSync: null, dirty: false, connected: false }; // só deste aparelho
let changeSeq = 0;

function seed() {
  // Nenhum dado pessoal fica no código, que é público. Os dados chegam pela sincronização com o Drive ou por "Restaurar backup".
  return {
    schema: 1,
    config: { inicioIntersticio: '2025-08-01', duracaoMeses: 24, upd: '2000-01-01T00:00:00.000Z' },
    atividades: [], orientandos: [], projetos: [], producao: [], metas: []
  };
}

async function load() {
  S = await store.get('state');
  const loc = await store.get('local');
  if (loc) L = Object.assign(L, loc);
  if (!L.clientId) L.clientId = DEFAULT_CLIENT_ID;
  if (!S || !S.schema) { S = seed(); await store.set('state', S); }
  for (const c of COLS) if (!Array.isArray(S[c])) S[c] = [];
  if (!S.config) S.config = { inicioIntersticio: '2025-08-01', duracaoMeses: 24, upd: now() };
}
async function saveLocal() { await store.set('local', L); }
async function commit(msg) {
  changeSeq++;
  L.dirty = true;
  await store.set('state', S);
  await saveLocal();
  render();
  if (msg) toast(msg);
  scheduleSync();
}

function upsert(col, rec) {
  // Uma edição local sempre fica mais nova que a versão anterior, mesmo se o relógio do aparelho estiver atrasado.
  const ant = S[col].find(r => r.id === rec.id);
  const base = ant && ant.upd ? Date.parse(ant.upd) + 1 : 0;
  rec.upd = new Date(Math.max(Date.now(), base || 0)).toISOString();
  const i = S[col].findIndex(r => r.id === rec.id);
  if (i >= 0) S[col][i] = rec; else S[col].push(rec);
}
function removeRec(col, id) {
  const i = S[col].findIndex(r => r.id === id);
  if (i >= 0) S[col][i] = { id, del: true, upd: now() };
}

/* ---------- Google: login e Drive ---------- */
let tokenClient = null, token = null, tokenExp = 0, pending = null, syncing = false, syncTimer = null;
const hasToken = () => !!token && Date.now() < tokenExp;
const gisReady = () => !!(window.google && google.accounts && google.accounts.oauth2);
window.__gisLoaded = () => { updateSyncUI(); };

function initTokenClient() {
  if (!L.clientId || !gisReady()) return false;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: L.clientId,
    scope: SCOPE,
    callback: (r) => {
      const p = pending; pending = null;
      if (!p) return;
      if (r.error) { p.rej(new Error(r.error)); return; }
      token = r.access_token;
      tokenExp = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
      L.connected = true; saveLocal();
      p.res(token);
    },
    error_callback: (e) => { const p = pending; pending = null; if (p) p.rej(new Error(e && e.type ? e.type : 'popup')); }
  });
  return true;
}
function requestToken() {
  return new Promise((res, rej) => {
    if (!tokenClient && !initTokenClient()) {
      rej(new Error(gisReady() ? 'noclient' : 'nogis'));
      return;
    }
    pending = { res, rej };
    tokenClient.requestAccessToken({ prompt: L.connected ? '' : 'consent' });
  });
}
function signOut() {
  if (token && gisReady()) { try { google.accounts.oauth2.revoke(token, () => {}); } catch (_) {} }
  token = null; tokenExp = 0; L.connected = false; saveLocal(); updateSyncUI(); render();
}

async function api(url, opts = {}) {
  const headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + token });
  const res = await fetch(url, Object.assign({}, opts, { headers }));
  if (res.status === 401) { token = null; tokenExp = 0; const e = new Error('auth'); e.status = 401; throw e; }
  if (!res.ok) { const e = new Error('http ' + res.status + ' ' + (await res.text()).slice(0, 200)); e.status = res.status; throw e; }
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) return res.json();
  const txt = await res.text();
  try { return JSON.parse(txt); } catch (_) { return txt; }
}
const qEsc = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
async function findOne(q) {
  const r = await api(DRIVE + '/files?q=' + encodeURIComponent(q) + '&fields=files(id,name)&pageSize=5&spaces=drive');
  return (r.files && r.files[0]) || null;
}
async function createFolder(name, parent) {
  return api(DRIVE + '/files?fields=id', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parent] })
  });
}
async function ensureRoot() {
  if (L.rootId) {
    try {
      const f = await api(DRIVE + '/files/' + L.rootId + '?fields=id,trashed');
      if (!f.trashed) return L.rootId;
    } catch (e) { if (e.status !== 404) throw e; }
    L.rootId = ''; L.folders = {}; L.dataFileId = '';
  }
  const f = await findOne(`name='${qEsc(ROOT_NAME)}' and mimeType='${FOLDER_MIME}' and trashed=false`);
  L.rootId = f ? f.id : (await createFolder(ROOT_NAME, 'root')).id;
  await saveLocal();
  return L.rootId;
}
async function ensureFolder(name) {
  await ensureRoot();
  if (L.folders[name]) return L.folders[name];
  const f = await findOne(`name='${qEsc(name)}' and '${L.rootId}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
  L.folders[name] = f ? f.id : (await createFolder(name, L.rootId)).id;
  await saveLocal();
  return L.folders[name];
}
async function multipartUpload(meta, blob, contentType) {
  const b = 'gd' + Math.random().toString(36).slice(2);
  const body = new Blob([
    `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${contentType}\r\n\r\n`,
    blob,
    `\r\n--${b}--`
  ]);
  return api(UPLOAD + '/files?uploadType=multipart&fields=id,name,webViewLink', {
    method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body
  });
}

function merge(a, b) {
  const out = { schema: 1 };
  for (const c of COLS) {
    const m = new Map();
    for (const r of (a[c] || [])) m.set(r.id, r);
    for (const r of (b[c] || [])) {
      const x = m.get(r.id);
      if (!x || (r.upd || '') > (x.upd || '')) m.set(r.id, r);
    }
    out[c] = [...m.values()];
  }
  const ca = a.config || {}, cb = b.config || {};
  out.config = (cb.upd || '') > (ca.upd || '') ? cb : ca;
  out.importados = Object.assign({}, a.importados || {}, b.importados || {});
  return out;
}

// Lê arquivos de atualização (gestor-docente-atualizacao*.json) deixados no Drive e mescla uma única vez cada versão.
async function importarAtualizacoes() {
  const q = `name contains '${UPDATE_PREFIX}' and trashed=false`;
  const r = await api(DRIVE + '/files?q=' + encodeURIComponent(q) + '&fields=files(id,name,modifiedTime)&pageSize=50&spaces=drive');
  if (!S.importados) S.importados = {};
  let n = 0;
  for (const f of (r.files || [])) {
    const marca = f.id + '@' + f.modifiedTime;
    if (S.importados[marca]) continue;
    try {
      const d = await api(DRIVE + '/files/' + f.id + '?alt=media');
      if (d && typeof d === 'object' && d.schema) {
        S = merge(S, d);
        S.importados[marca] = now();
        n++;
      }
    } catch (e) { if (e.status === 401) throw e; }
  }
  return n;
}

async function connect() {
  if (!L.clientId) { location.hash = 'config'; toast('Cole o ID do cliente OAuth para ativar o Google Drive.'); return false; }
  if (!navigator.onLine) { toast('Sem internet. Os dados ficam salvos neste aparelho.'); return false; }
  try { await requestToken(); return true; }
  catch (e) {
    const m = e.message;
    if (m === 'nogis') toast('O login do Google não carregou. Verifique a internet e recarregue.');
    else if (m === 'popup_closed' || m === 'popup') toast('Login cancelado.');
    else if (m === 'popup_failed_to_open') toast('O navegador bloqueou a janela de login. Libere pop-ups para este site.');
    else toast('Não foi possível entrar: ' + m);
    setStatus('error');
    return false;
  }
}

async function syncNow(interactive) {
  if (syncing) return;
  if (!navigator.onLine) { setStatus(L.dirty ? 'pending' : 'offline'); return; }
  if (!hasToken()) {
    if (!interactive) { setStatus(L.dirty ? 'pending' : 'idle'); return; }
    if (!(await connect())) return;
  }
  syncing = true; setStatus('syncing');
  const seqAtStart = changeSeq;
  try {
    await ensureRoot();
    if (!L.dataFileId) {
      const f = await findOne(`name='${qEsc(DATA_NAME)}' and '${L.rootId}' in parents and trashed=false`);
      if (f) L.dataFileId = f.id;
    }
    let remote = null;
    if (L.dataFileId) {
      try { remote = await api(DRIVE + '/files/' + L.dataFileId + '?alt=media'); }
      catch (e) { if (e.status === 404) L.dataFileId = ''; else throw e; }
    }
    if (remote && typeof remote === 'object' && remote.schema) S = merge(S, remote);
    let novas = 0;
    try { novas = await importarAtualizacoes(); } catch (e) { if (e.status === 401) throw e; }
    if (novas) toast(novas === 1 ? 'Uma atualização do Claude foi incorporada.' : novas + ' atualizações do Claude foram incorporadas.', 4000);
    const body = JSON.stringify(S);
    if (L.dataFileId) {
      await api(UPLOAD + '/files/' + L.dataFileId + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
    } else {
      const r = await multipartUpload({ name: DATA_NAME, parents: [L.rootId], mimeType: 'application/json' }, new Blob([body], { type: 'application/json' }), 'application/json');
      L.dataFileId = r.id;
    }
    L.dirty = changeSeq !== seqAtStart;
    L.lastSync = now();
    await store.set('state', S);
    await saveLocal();
    setStatus(L.dirty ? 'pending' : 'ok');
    render();
    if (interactive) toast('Sincronizado com o Google Drive.');
    if (L.dirty) scheduleSync();
  } catch (e) {
    if (e.status === 401) { setStatus('pending'); if (interactive) toast('A sessão do Google expirou. Toque em sincronizar de novo.'); }
    else { setStatus('error'); toast('Falha ao sincronizar. Os dados continuam salvos aqui. (' + e.message.slice(0, 80) + ')', 5000); }
  } finally { syncing = false; }
}
function scheduleSync() {
  clearTimeout(syncTimer);
  if (hasToken() && navigator.onLine) syncTimer = setTimeout(() => syncNow(false), 2000);
  else setStatus('pending');
}

let syncState = 'idle';
function setStatus(s) { syncState = s; updateSyncUI(); }
function updateSyncUI() {
  const dot = $('#syncDot'), lab = $('#syncLabel');
  if (!dot) return;
  let cls = '', txt = 'Local';
  if (!L.clientId) { txt = 'Só neste aparelho'; }
  else if (syncState === 'syncing') { cls = 'syncing'; txt = 'Sincronizando'; }
  else if (syncState === 'error') { cls = 'error'; txt = 'Erro: tocar p/ tentar'; }
  else if (!navigator.onLine) { cls = L.dirty ? 'pending' : ''; txt = 'Offline'; }
  else if (L.dirty) { cls = 'pending'; txt = 'Sincronizar'; }
  else if (L.lastSync) { cls = 'ok'; txt = 'Em dia'; }
  else { txt = 'Conectar Drive'; }
  dot.className = 'dot ' + cls; lab.textContent = txt;
}

/* ---------- Comprovantes ---------- */
let anexarId = null;
async function startAnexar(id) {
  if (!navigator.onLine) { toast('Para enviar comprovantes é preciso internet.'); return; }
  if (!hasToken()) {
    const ok = await connect();
    if (ok) toast('Conectado ao Google. Toque em "Anexar comprovante" de novo.');
    return;
  }
  anexarId = id;
  const inp = $('#fileComprovante'); inp.value = ''; inp.click();
}
async function uploadComprovante(file) {
  const rec = S.atividades.find(r => r.id === anexarId);
  if (!rec || !file) return;
  if (file.size > 25 * 1024 * 1024) { toast('Arquivo acima de 25 MB. Reduza e tente de novo.'); return; }
  toast('Enviando comprovante...', 10000);
  try {
    const folder = await ensureFolder(PASTAS[rec.eixo] || '00 Outros');
    const ext = (file.name.match(/\.[a-z0-9]+$/i) || [''])[0];
    const nome = `${rec.data || 'sem-data'} ${rec.categoria || rec.eixo} ${String(rec.descricao).slice(0, 60)}`.replace(/[\\/:*?"<>|]/g, '-').trim() + ext;
    const r = await multipartUpload({ name: nome, parents: [folder] }, file, file.type || 'application/octet-stream');
    const novo = Object.assign({}, rec, { comprovanteStatus: 'Arquivado', comprovanteId: r.id, comprovanteLink: r.webViewLink || '', comprovanteNome: r.name || nome });
    upsert('atividades', novo);
    await commit('Comprovante salvo em "' + (PASTAS[rec.eixo] || 'Outros') + '".');
    festa();
  } catch (e) {
    if (e.status === 404) { L.folders = {}; await saveLocal(); }
    toast(e.status === 401 ? 'A sessão do Google expirou. Toque em anexar de novo.' : 'O envio falhou. Tente de novo. (' + e.message.slice(0, 60) + ')', 5000);
  } finally { anexarId = null; }
}

/* ---------- Cálculos ---------- */
function intersticio() {
  const ini = parseDate(S.config.inicioIntersticio) || parseDate('2025-08-01');
  const meses = Number(S.config.duracaoMeses) || 24;
  const fim = addMonths(ini, meses);
  const total = fim - ini, dec = Math.min(Math.max(today() - ini, 0), total);
  return { ini, fim, meses, pct: Math.round((dec / total) * 100), restamDias: Math.max(0, Math.round((fim - today()) / 86400000)) };
}
function noPeriodo(r, ini, fim) {
  const d = parseDate(r.data); if (!d) return false;
  const f = r.emAndamento ? today() : (parseDate(r.dataFim) || d);
  return f >= ini && d < fim;
}
function alertas() {
  const out = [];
  for (const a of live('atividades')) {
    if (a.comprovanteStatus === 'Pendente') out.push({ nivel: 'warn', ord: 2, txt: 'Comprovante pendente', sub: a.descricao, col: 'atividades', id: a.id });
  }
  for (const o of live('orientandos')) {
    if (o.situacao !== 'Ativo') continue;
    const d = daysUntil(o.prazoMarco);
    if (d !== null && d <= 45) out.push({ nivel: d < 0 ? 'crit' : 'warn', ord: d < 0 ? 0 : 1, txt: `${o.nome}: ${o.proximoMarco || 'próximo marco'}`, sub: d < 0 ? `Venceu há ${-d} dias` : `Em ${d} dias (${fmtDate(o.prazoMarco)})`, col: 'orientandos', id: o.id });
    if (!o.prazoMarco && !o.prazoDefesa) out.push({ nivel: 'info', ord: 3, txt: `${o.nome}: sem prazos cadastrados`, sub: 'Complete o próximo marco e o prazo de defesa.', col: 'orientandos', id: o.id });
  }
  for (const m of live('metas')) {
    if (m.situacao === 'Concluída') continue;
    const d = daysUntil(m.prazo);
    if (d !== null && d <= 60) out.push({ nivel: d < 0 ? 'crit' : 'warn', ord: d < 0 ? 0 : 1, txt: m.meta, sub: d < 0 ? `Prazo venceu há ${-d} dias` : `Prazo em ${d} dias`, col: 'metas', id: m.id });
  }
  for (const p of live('producao')) {
    if (!['Submetido', 'Em avaliação'].includes(p.situacao)) continue;
    const d = daysUntil(p.dataSituacao);
    if (d !== null && d <= -90) out.push({ nivel: 'info', ord: 2, txt: `Sem resposta há ${-d} dias`, sub: p.titulo, col: 'producao', id: p.id });
  }
  return out.sort((a, b) => a.ord - b.ord);
}

/* ---------- Pendências (base do "Hoje" e do modo foco) ---------- */
function pendencias() {
  const out = [];
  const add = (o) => out.push(Object.assign({ key: o.col + ':' + o.id + ':' + o.tipo }, o));
  for (const o of live('orientandos')) {
    if (o.situacao !== 'Ativo') continue;
    const d = daysUntil(o.prazoMarco);
    if (d !== null && d <= 14) add({ tipo: 'prazo', ord: d < 0 ? 0 : 1, nivel: d < 0 ? 'crit' : 'warn', col: 'orientandos', id: o.id, eixo: 'Orientação',
      titulo: `${o.nome}: ${o.proximoMarco || 'próximo marco'}`, sub: d < 0 ? `Prazo venceu há ${-d} dia${-d === 1 ? '' : 's'}` : quando(o.prazoMarco),
      acoes: [['editar', 'Atualizar orientação']] });
  }
  for (const m of live('metas')) {
    if (m.situacao === 'Concluída') continue;
    const d = daysUntil(m.prazo);
    if (d !== null && d <= 30) add({ tipo: 'meta', ord: d < 0 ? 0 : 1, nivel: d < 0 ? 'crit' : 'warn', col: 'metas', id: m.id, eixo: m.eixo,
      titulo: m.meta, sub: d < 0 ? `Meta vencida há ${-d} dia${-d === 1 ? '' : 's'}` : 'Meta: ' + quando(m.prazo),
      acoes: [['concluirMeta', 'Marcar como concluída'], ['editar', 'Editar meta']] });
  }
  const at = live('atividades').slice().sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  for (const a of at) {
    if (a.comprovanteStatus === 'Pendente' && (daysUntil(a.data) ?? 0) <= 0) add({ tipo: 'comprovante', ord: 2, nivel: 'warn', col: 'atividades', id: a.id, eixo: a.eixo,
      titulo: a.descricao, sub: 'Falta o comprovante · ' + periodoTxt(a),
      acoes: [['anexar', 'Anexar comprovante'], ['naoAplica', 'Não precisa de comprovante'], ['apagar', 'Não aconteceu: excluir']] });
  }
  // Lattes vira uma tarefa só (uma sentada para lançar tudo), não dezenas de itens.
  const foraLattes = filaLattes().length;
  if (foraLattes) add({ tipo: 'lattes', ord: 3, nivel: 'info', col: 'atividades', id: 'lote', eixo: '',
    titulo: `Lançar ${foraLattes} ite${foraLattes === 1 ? 'm' : 'ns'} no Lattes`, sub: 'O app mostra onde lançar e os dados prontos para copiar e colar, um por vez.',
    acoes: [['lattesFila', 'Lançar uma por uma'], ['irLattes', 'Ver a lista']] });
  for (const p of live('producao')) {
    if (!['Submetido', 'Em avaliação'].includes(p.situacao)) continue;
    const d = daysUntil(p.dataSituacao);
    if (d !== null && d <= -90) add({ tipo: 'revista', ord: 4, nivel: 'info', col: 'producao', id: p.id, eixo: 'Pesquisa',
      titulo: p.titulo, sub: `Sem resposta da revista há ${-d} dias`, acoes: [['editar', 'Atualizar situação']] });
  }
  for (const o of live('orientandos')) {
    if (o.situacao === 'Ativo' && !o.prazoMarco && !o.prazoDefesa) add({ tipo: 'semprazo', ord: 5, nivel: 'info', col: 'orientandos', id: o.id, eixo: 'Orientação',
      titulo: `${o.nome}: sem prazos cadastrados`, sub: 'Defina o próximo marco e a data.', acoes: [['editar', 'Completar dados']] });
  }
  return out.sort((a, b) => a.ord - b.ord);
}

function quando(s) {
  const d = daysUntil(s);
  if (d === null) return '';
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d === -1) return 'ontem';
  if (d > 1 && d < 7) return parseDate(s).toLocaleDateString('pt-BR', { weekday: 'long' }) + ', ' + fmtDate(s).slice(0, 5);
  return (d > 0 ? 'em ' + d + ' dias' : 'há ' + (-d) + ' dias') + ' (' + fmtDate(s) + ')';
}

function proximosDias(n) {
  const itens = [];
  const dentro = (s) => { const d = daysUntil(s); return d !== null && d >= 0 && d <= n; };
  for (const a of live('atividades')) if (dentro(a.data)) itens.push({ data: a.data, txt: a.descricao, eixo: a.eixo, col: 'atividades', id: a.id });
  for (const o of live('orientandos')) {
    if (o.situacao !== 'Ativo') continue;
    if (dentro(o.prazoMarco)) itens.push({ data: o.prazoMarco, txt: `${o.nome}: ${o.proximoMarco || 'próximo marco'}`, eixo: 'Orientação', col: 'orientandos', id: o.id });
    else if (dentro(o.prazoDefesa)) itens.push({ data: o.prazoDefesa, txt: `${o.nome}: prazo de defesa`, eixo: 'Orientação', col: 'orientandos', id: o.id });
  }
  for (const m of live('metas')) if (m.situacao !== 'Concluída' && dentro(m.prazo)) itens.push({ data: m.prazo, txt: m.meta, eixo: m.eixo, col: 'metas', id: m.id });
  return itens.sort((a, b) => a.data.localeCompare(b.data));
}

function periodoTxt(a) {
  if (a.emAndamento) return 'Desde ' + fmtDate(a.data) + ' (em andamento)';
  return fmtDate(a.data) + (a.dataFim ? ' a ' + fmtDate(a.dataFim) : '');
}
function eixoClass(e) { const i = EIXOS.indexOf(e); return 'ex' + (i < 0 ? 9 : i + 1); }
function chipEixo(e) { return e ? `<span class="tag eixo ${eixoClass(e)}">${esc(e)}</span>` : ''; }
function rotuloDia(s) {
  const d = daysUntil(s);
  if (d === 0) return 'Hoje';
  if (d === 1) return 'Amanhã';
  const dt = parseDate(s);
  return dt.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '') + ' ' + fmtDate(s).slice(0, 5);
}

/* ---------- Renderização ---------- */
const VIEWS = ['hoje', 'atividades', 'orientandos', 'foco', 'dossie', 'mais', 'projetos', 'producao', 'metas', 'config'];
const TAB_OF = { foco: 'hoje', dossie: 'mais', projetos: 'mais', producao: 'mais', metas: 'mais', config: 'mais' };
let filtro = { q: '', eixo: '', modo: 'todas' };
let dossiePeriodo = null;
let focoPulados = new Set();

function currentView() {
  let h = location.hash.replace('#', '');
  if (h === 'inicio') h = 'hoje';
  return VIEWS.includes(h) ? h : 'hoje';
}
function colDaView() {
  const v = currentView();
  return ['orientandos', 'projetos', 'producao', 'metas'].includes(v) ? v : 'atividades';
}
function render() {
  if (!S) return;
  const v = currentView();
  const tab = TAB_OF[v] || v;
  document.querySelectorAll('.tabbar a').forEach(a => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  const novo = $('#tabNovo');
  if (novo) novo.setAttribute('aria-label', SCHEMAS[colDaView()].novo);
  document.body.dataset.view = v;
  document.body.dataset.sec = SEC_OF[v] || 'mais';
  const html = ({
    hoje: vHoje, atividades: vAtividades, orientandos: () => vLista('orientandos'), foco: vFoco, dossie: vDossie, mais: vMais,
    projetos: () => vLista('projetos'), producao: () => vLista('producao'), metas: () => vLista('metas'), config: vConfig
  })[v]();
  const view = $('#view');
  view.innerHTML = html;
  if (v !== ultimaView) { view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); ultimaView = v; }
  const cs = getComputedStyle(document.body);
  const cor = (cs.getPropertyValue('--paper-calmo') || cs.getPropertyValue('--paper')).trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && cor) meta.setAttribute('content', cor);
  updateSyncUI();
}
const SEC_OF = { hoje: 'hoje', foco: 'foco', atividades: 'ativ', orientandos: 'ori', dossie: 'dos' };
let ultimaView = null;

// Pequena comemoração ao concluir algo (desligada para quem prefere menos movimento).
function festa() {
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (_) {}
  const b = document.createElement('div'); b.className = 'festa'; b.setAttribute('aria-hidden', 'true');
  const cores = ['#EE3B2B', '#FFC21A', '#1FA347', '#D6338A', '#FF7A00', '#7C5CFF'];
  for (let i = 0; i < 18; i++) {
    const e = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 70 + Math.random() * 90;
    e.style.setProperty('--x', (Math.cos(a) * d).toFixed(0) + 'px');
    e.style.setProperty('--y', (Math.sin(a) * d - 50).toFixed(0) + 'px');
    e.style.setProperty('--r', (Math.random() * 540).toFixed(0) + 'deg');
    e.style.background = cores[i % cores.length];
    b.appendChild(e);
  }
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 1000);
}

function tagStatus(s) {
  const map = { 'Pendente': 'warn', 'Arquivado': 'ok', 'Não se aplica': 'plain', 'Ativo': 'ok', 'Concluído': 'plain', 'Concluída': 'plain', 'Desligado': 'plain', 'Em andamento': 'ok', 'Proposta': 'warn', 'Suspenso': 'crit', 'Aberta': 'warn', 'Publicado': 'ok', 'Aceito': 'ok', 'Recusado': 'crit', 'Submetido': 'warn', 'Em avaliação': 'warn', 'Em correção': 'warn', 'Em elaboração': 'plain' };
  const txt = s === 'Pendente' ? 'Sem comprovante' : s === 'Arquivado' ? 'Comprovante ok' : s;
  return s ? `<span class="tag ${map[s] || 'plain'}">${esc(txt)}</span>` : '';
}
function botoesAcoes(p, grande) {
  return p.acoes.map(([act, label], i) =>
    `<button type="button" class="btn ${i === 0 ? 'primary' : 'ghost'} ${act === 'apagar' ? 'danger' : ''} ${grande ? 'big' : ''}" data-act="${act}" data-col="${p.col}" data-id="${esc(p.id)}">${esc(label)}</button>`).join('');
}

function cabecalhoHoje(sub) {
  const foto = S.config && S.config.foto;
  const data = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `<div class="hello">
    <button type="button" class="avatar" data-act="foto" aria-label="${foto ? 'Trocar foto' : 'Adicionar sua foto'}">
      ${foto ? `<img src="${esc(foto)}" alt="">` : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="3.6"/><path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5"/></svg><span class="add">+</span>'}
    </button>
    <div class="hello-txt"><p class="data-hoje">${esc(data)}</p><h1 class="titulo-secao">${saudacao()}</h1><p class="sub-titulo">${esc(sub)}</p></div>
  </div>`;
}
async function salvarFoto(file) {
  if (!file) return;
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas'); c.width = c.height = 320;
    c.getContext('2d').drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 320, 320);
    URL.revokeObjectURL(url);
    S.config = Object.assign({}, S.config, { foto: c.toDataURL('image/jpeg', 0.85), upd: now() });
    await commit('Foto salva.');
  } catch (_) { toast('Não consegui abrir essa imagem. Tente outra foto.'); }
}
function saudacao() { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }

function anel(pct) {
  const r = 34, c = 2 * Math.PI * r;
  return `<svg class="anel" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="${r}" class="trilho"/><circle cx="42" cy="42" r="${r}" class="valor" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pct / 100)).toFixed(1)}" transform="rotate(-90 42 42)"/><text x="42" y="48" text-anchor="middle">${pct}%</text></svg>`;
}
function vHoje() {
  const vazio = !COLS.some(c => live(c).length);
  if (vazio) {
    return `${cabecalhoHoje('Ainda não há dados neste aparelho.')}
    <section class="ticket">
      <span class="carimbo">Primeiro passo</span>
      <h2 class="next-title">Conecte o Google Drive</h2>
      <p class="small">É lá que ficam seus dados e as atualizações que o Claude prepara.</p>
      <div class="stack"><button class="btn primary big" type="button" data-act="sync">Conectar Google Drive</button>
      <button class="btn ghost big" type="button" data-act="importar">Tenho um arquivo de backup</button></div>
    </section>`;
  }
  const pend = pendencias();
  const p = pend[0];
  const semana = proximosDias(7);
  const it = intersticio();
  const noInt = live('atividades').filter(a => noPeriodo(a, it.ini, it.fim) && a.comprovanteStatus !== 'Não se aplica' && (daysUntil(a.data) ?? 0) <= 0);
  const ok = noInt.filter(a => a.comprovanteStatus === 'Arquivado').length;
  const pct = noInt.length ? Math.round(ok / noInt.length * 100) : 0;
  return `
  ${cabecalhoHoje(pend.length ? 'Um passo de cada vez.' : 'Nada pendente agora.')}

  ${p ? `<section class="ticket ${p.nivel}">
    <span class="carimbo">Próximo passo</span>
    ${chipEixo(p.eixo)}
    <h2 class="next-title">${esc(p.titulo)}</h2>
    <p class="small muted">${esc(p.sub)}</p>
    <div class="stack">${botoesAcoes(p, true)}</div>
    ${pend.length > 1 ? `<a class="btn ghost big" href="#foco">Entrar no modo foco</a><span class="small muted fila">${pend.length - 1 <= 5 ? `Depois desta: mais ${pend.length - 1}.` : 'Há mais na fila. Sem pressa.'}</span>` : ''}
  </section>` : `<section class="ticket ok"><span class="carimbo">Tudo em dia</span><h2 class="next-title">Nada pendente.</h2><p class="small muted">Quando fizer algo novo, toque na sombrinha para registrar.</p></section>`}

  <section class="bloco">
    <h2 class="bloco-titulo">Próximos 7 dias</h2>
    ${semana.length ? `<ol class="dias">${semana.map(x => { const d = parseDate(x.data); return `<li><button type="button" data-act="editar" data-col="${x.col}" data-id="${esc(x.id)}"><span class="dnum">${d.getDate()}</span><span class="dsem">${esc(daysUntil(x.data) === 0 ? 'hoje' : d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''))}</span><span class="dtxt"><span class="dot ${eixoClass(x.eixo)}"></span>${esc(x.txt)}</span></button></li>`; }).join('')}</ol>` : '<p class="small muted">Nada agendado.</p>'}
  </section>

  <a class="bloco anel-bloco" href="#dossie">
    ${anel(pct)}
    <div><h2 class="bloco-titulo">Dossiê</h2>
    <p class="small">${ok} de ${noInt.length} atividades do interstício com comprovante.</p>
    <p class="small muted">Interstício ${esc(fmtMonth(it.ini))} a ${esc(fmtMonth(it.fim))}: ${it.pct}% decorrido.</p>
    <span class="seta">Abrir dossiê →</span></div>
  </a>`;
}

function vFoco() {
  const lista = pendencias().filter(p => !focoPulados.has(p.key));
  const total = pendencias().length;
  if (!lista.length) {
    return `<div class="foco"><section class="panel next ok"><h2 class="next-title">${total ? 'Você passou por todas.' : 'Fila zerada.'}</h2>
      <p class="small muted">${total ? `Ficaram ${total} para depois.` : 'Nada pendente agora.'}</p>
      ${total ? '<button class="btn ghost big" type="button" data-act="focoReiniciar">Ver as que pulei</button>' : ''}
      <a class="btn primary big" href="#hoje">Voltar para o Hoje</a></section></div>`;
  }
  const p = lista[0];
  const feitas = total - lista.length;
  return `<div class="foco">
    <div class="foco-top"><a class="small" href="#hoje">Sair do foco</a><span class="small muted">${feitas ? feitas + ' resolvida' + (feitas === 1 ? '' : 's') + ' agora' : 'Uma de cada vez'}</span></div>
    <div class="progress thin"><span style="width:${total ? Math.round(feitas / total * 100) : 0}%"></span></div>
    <section class="panel next ${p.nivel}">
      ${chipEixo(p.eixo)}
      <h2 class="next-title">${esc(p.titulo)}</h2>
      <p class="small muted">${esc(p.sub)}</p>
      <div class="stack">${botoesAcoes(p, true)}
        <button class="btn ghost big" type="button" data-act="pular" data-key="${esc(p.key)}">Pular por agora</button></div>
    </section>
  </div>`;
}

function cardAtividade(a) {
  const sub = [periodoTxt(a), a.papel].filter(Boolean).map(esc).join(' · ');
  const futuro = (daysUntil(a.data) ?? 0) > 0;
  return `<details class="card ${eixoClass(a.eixo)}">
    <summary>
      <span class="title">${esc(a.descricao)}</span>
      <span class="sub">${sub}</span>
      <span class="tags">${chipEixo(a.eixo)}${futuro ? '<span class="tag plain">Agendada</span>' : tagStatus(a.comprovanteStatus)}${!futuro && !a.lattes ? '<span class="tag info">Fora do Lattes</span>' : ''}</span>
    </summary>
    <div class="card-body">
      ${a.local ? `<p class="small"><strong>Onde:</strong> ${esc(a.local)}</p>` : ''}
      ${a.categoria ? `<p class="small"><strong>Tipo:</strong> ${esc(a.categoria)}${a.cargaHoraria ? ' · ' + esc(a.cargaHoraria) + ' h' : ''}</p>` : ''}
      ${a.obs ? `<p class="small muted">${esc(a.obs)}</p>` : ''}
      <div class="actions">
        ${a.comprovanteLink ? `<a class="btn small" href="${esc(a.comprovanteLink)}" target="_blank" rel="noopener">Ver comprovante</a>` : ''}
        ${a.comprovanteStatus === 'Pendente' && !futuro ? `<button class="btn small primary" type="button" data-act="anexar" data-id="${esc(a.id)}">Anexar comprovante</button>` : ''}
        ${!a.lattes && !futuro ? `<button class="btn small" type="button" data-act="lattesAbrir" data-col="atividades" data-id="${esc(a.id)}">Dados para o Lattes</button>` : ''}
        <button class="btn small ghost" type="button" data-act="editar" data-col="atividades" data-id="${esc(a.id)}">Editar</button>
        <button class="btn small ghost danger" type="button" data-act="apagar" data-col="atividades" data-id="${esc(a.id)}">Excluir</button>
      </div>
    </div>
  </details>`;
}

function vAtividades() {
  let at = live('atividades').sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const q = filtro.q.trim().toLowerCase();
  if (q) at = at.filter(a => [a.descricao, a.local, a.papel, a.categoria, a.obs].join(' ').toLowerCase().includes(q));
  if (filtro.eixo) at = at.filter(a => a.eixo === filtro.eixo);
  if (filtro.modo === 'pendentes') at = at.filter(a => a.comprovanteStatus === 'Pendente');
  if (filtro.modo === 'lattes') at = at.filter(a => !a.lattes);
  const modos = [['todas', 'Todas'], ['pendentes', 'Sem comprovante'], ['lattes', 'Fora do Lattes']];
  const grupos = [];
  for (const a of at) {
    const d = parseDate(a.data);
    const k = d ? d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : 'Sem data';
    if (!grupos.length || grupos[grupos.length - 1][0] !== k) grupos.push([k, []]);
    grupos[grupos.length - 1][1].push(a);
  }
  return `
  <div class="view-head"><h1 class="titulo-secao">Atividades</h1><p>Toque numa atividade para ver detalhes e ações.</p></div>
  <input type="search" id="fBusca" class="search" placeholder="Buscar" value="${esc(filtro.q)}" aria-label="Buscar atividades">
  <div class="chips">${modos.map(([k, l]) => `<button type="button" class="chip-btn" data-act="modo" data-modo="${k}" aria-pressed="${filtro.modo === k}">${l}</button>`).join('')}</div>
  ${filtro.modo === 'lattes' && filaLattes().length ? `<button type="button" class="btn primary big" data-act="lattesFila">Lançar no Lattes, uma por uma</button>` : ''}
  <div class="chips scroll" role="group" aria-label="Filtrar por eixo">
    <button type="button" class="chip-btn" data-act="eixoFiltro" data-eixo="" aria-pressed="${!filtro.eixo}">Todos os eixos</button>
    ${EIXOS.map(e => `<button type="button" class="chip-btn" data-act="eixoFiltro" data-eixo="${esc(e)}" aria-pressed="${filtro.eixo === e}"><span class="dot ${eixoClass(e)}"></span>${esc(e)}</button>`).join('')}
  </div>
  ${grupos.length ? `<div class="timeline">${grupos.map(([k, its]) => `<h3 class="mes"><span>${esc(k)}</span></h3><div class="list">${its.map(cardAtividade).join('')}</div>`).join('')}</div>` : '<div class="empty">Nenhuma atividade encontrada.</div>'}`;
}

const CARDS = {
  orientandos: o => {
    const d = daysUntil(o.prazoMarco);
    return {
      title: o.nome,
      sub: [o.nivel, o.programa].filter(Boolean).join(' · '),
      tags: [tagStatus(o.situacao), o.fase ? `<span class="tag plain">${esc(o.fase)}</span>` : '',
        o.situacao === 'Ativo' && d !== null ? `<span class="tag ${d < 0 ? 'crit' : d <= 14 ? 'warn' : 'plain'}">${esc((o.proximoMarco || 'Marco') + ': ' + quando(o.prazoMarco))}</span>` : ''],
      body: [o.tema ? `<p class="small"><strong>Tema:</strong> ${esc(o.tema)}</p>` : '', o.prazoDefesa ? `<p class="small"><strong>Defesa:</strong> ${esc(fmtDate(o.prazoDefesa))}</p>` : '']
    };
  },
  projetos: p => ({
    title: p.nome,
    sub: [p.tipo, p.papel].filter(Boolean).join(' · '),
    tags: [tagStatus(p.situacao)],
    body: [p.financiamento ? `<p class="small"><strong>Financiamento:</strong> ${esc(p.financiamento)}</p>` : '', p.inicio || p.fim ? `<p class="small"><strong>Período:</strong> ${esc(fmtDate(p.inicio) || '?')} a ${esc(fmtDate(p.fim) || 'atual')}</p>` : '']
  }),
  producao: p => ({
    title: p.titulo,
    sub: [p.tipo, p.ano].filter(Boolean).join(' · '),
    tags: [tagStatus(p.situacao), ['Publicado', 'Aceito'].includes(p.situacao) && !p.lattes ? '<span class="tag info">Fora do Lattes</span>' : ''],
    body: [p.veiculo ? `<p class="small"><strong>Onde:</strong> ${esc(p.veiculo)}</p>` : '', p.dataSituacao ? `<p class="small"><strong>${esc(p.situacao)} em:</strong> ${esc(fmtDate(p.dataSituacao))}</p>` : '',
      p.doi ? `<a class="btn small" href="${esc(/^https?:/.test(p.doi) ? p.doi : 'https://doi.org/' + p.doi)}" target="_blank" rel="noopener">Abrir</a>` : '']
  }),
  metas: m => {
    const d = daysUntil(m.prazo);
    return {
      title: m.meta,
      sub: [m.eixo, m.prazo ? 'Prazo: ' + quando(m.prazo) : ''].filter(Boolean).join(' · '),
      tags: [tagStatus(m.situacao), d !== null && d < 0 && m.situacao !== 'Concluída' ? '<span class="tag crit">Vencida</span>' : ''],
      body: [m.situacao !== 'Concluída' ? `<button class="btn small primary" type="button" data-act="concluirMeta" data-col="metas" data-id="${esc(m.id)}">Marcar como concluída</button>` : '']
    };
  }
};
const ORDEM = {
  orientandos: (a, b) => (a.situacao === 'Ativo' ? 0 : 1) - (b.situacao === 'Ativo' ? 0 : 1) || (a.prazoMarco || '9999').localeCompare(b.prazoMarco || '9999'),
  projetos: (a, b) => ['Em andamento', 'Proposta', 'Suspenso', 'Concluído'].indexOf(a.situacao) - ['Em andamento', 'Proposta', 'Suspenso', 'Concluído'].indexOf(b.situacao),
  producao: (a, b) => ['Em correção', 'Em avaliação', 'Submetido', 'Aceito', 'Em elaboração', 'Publicado', 'Recusado'].indexOf(a.situacao) - ['Em correção', 'Em avaliação', 'Submetido', 'Aceito', 'Em elaboração', 'Publicado', 'Recusado'].indexOf(b.situacao),
  metas: (a, b) => (a.situacao === 'Concluída' ? 1 : 0) - (b.situacao === 'Concluída' ? 1 : 0) || (a.prazo || '9999').localeCompare(b.prazo || '9999')
};
const INTRO = {
  orientandos: 'Quem você orienta e o próximo passo de cada um.',
  projetos: 'Projetos, grupos de pesquisa e vínculos com programas.',
  producao: 'Artigos, livros e produtos, com a situação de cada um.',
  metas: 'O que você quer alcançar e até quando.'
};
function vLista(col) {
  const recs = live(col).sort(ORDEM[col]);
  const back = col === 'orientandos' ? '' : '<a class="small" href="#mais">‹ Mais</a>';
  const ativos = col === 'orientandos' ? recs.filter(r => r.situacao === 'Ativo') : recs;
  const outros = col === 'orientandos' ? recs.filter(r => r.situacao !== 'Ativo') : [];
  const card = r => {
    const c = CARDS[col](r);
    const ini = col === 'orientandos' ? (r.nome || '?').split(/\s+/).filter(w => w.length > 2 || /^[A-ZÁÉÍÓÚ]/.test(w)).map(w => w[0]).filter((_, k, a) => k === 0 || k === a.length - 1).join('').toUpperCase() : '';
    const hue = [...(r.nome || '')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
    return `<details class="card ${col === 'orientandos' ? 'pessoa' : ''}">
      <summary>${ini ? `<span class="ini" style="--h:${hue}">${esc(ini)}</span>` : ''}<span class="title">${esc(c.title)}</span>${c.sub ? `<span class="sub">${esc(c.sub)}</span>` : ''}<span class="tags">${c.tags.join('')}</span></summary>
      <div class="card-body">${c.body.join('')}${r.obs ? `<p class="small muted">${esc(r.obs)}</p>` : ''}
        <div class="actions">${(col === 'producao' && !r.lattes && ['Publicado', 'Aceito'].includes(r.situacao)) || (col === 'orientandos' && !r.lattes && r.situacao === 'Concluído') ? `<button class="btn small" type="button" data-act="lattesAbrir" data-col="${col}" data-id="${esc(r.id)}">Dados para o Lattes</button>` : ''}<button class="btn small ghost" type="button" data-act="editar" data-col="${col}" data-id="${esc(r.id)}">Editar</button><button class="btn small ghost danger" type="button" data-act="apagar" data-col="${col}" data-id="${esc(r.id)}">Excluir</button></div></div>
    </details>`;
  };
  return `
  <div class="view-head">${back}<h1 class="titulo-secao">${esc(SCHEMAS[col].titulo)}</h1><p>${esc(INTRO[col])}</p></div>
  <div class="list ${col === 'orientandos' ? 'pessoas' : ''}">${ativos.map(card).join('') || '<div class="empty">Nada cadastrado. Toque na sombrinha para adicionar.</div>'}</div>
  ${outros.length ? `<details class="arquivo"><summary>Concluídos e desligados (${outros.length})</summary><div class="list">${outros.map(card).join('')}</div></details>` : ''}`;
}

function vMais() {
  const ic = {
    dossie: '<path d="M4 6h6l2 2h8v11H4z"/>',
    projetos: '<path d="M4 18 10 8l4 6 2-3 4 7z"/>',
    producao: '<path d="M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4"/>',
    metas: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>',
    config: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>'
  };
  const tile = (h, l, n, cls) => `<a class="ladrilho ${cls}" href="#${h}"><svg viewBox="0 0 24 24" aria-hidden="true">${ic[h]}</svg><span class="l">${l}</span>${n !== '' ? `<span class="n">${n}</span>` : ''}</a>`;
  return `
  <div class="view-head"><h1 class="titulo-secao">Mais</h1></div>
  <nav class="ladrilhos" aria-label="Outras seções">
    ${tile('dossie', 'Dossiê de progressão', '', 'l-laranja grande')}
    ${tile('projetos', 'Projetos e vínculos', live('projetos').length, 'l-verde')}
    ${tile('producao', 'Produção', live('producao').length, 'l-vermelho')}
    ${tile('metas', 'Metas', live('metas').filter(m => m.situacao !== 'Concluída').length, 'l-amarelo')}
    ${tile('config', 'Ajustes e Google Drive', '', 'l-tinta')}
  </nav>
  <p class="small muted">Gestor Docente ${APP_VERSION}. Seus dados ficam neste aparelho e, com o Drive conectado, na pasta "${ROOT_NAME}" do seu Google Drive.</p>`;
}

function periodoDossie() {
  if (!dossiePeriodo) { const it = intersticio(); dossiePeriodo = { ini: isoDay(it.ini), fim: isoDay(it.fim) }; }
  return dossiePeriodo;
}
function dadosDossie() {
  const p = periodoDossie();
  const ini = parseDate(p.ini), fim = parseDate(p.fim);
  const at = live('atividades').filter(a => ini && fim && noPeriodo(a, ini, new Date(fim.getTime() + 86400000))).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  const a0 = ini ? ini.getFullYear() : 0, a1 = fim ? fim.getFullYear() : 0;
  const prod = live('producao').filter(x => ['Publicado', 'Aceito'].includes(x.situacao) && Number(x.ano) >= a0 && Number(x.ano) <= a1).sort((x, y) => String(x.ano).localeCompare(String(y.ano)));
  const oris = live('orientandos').filter(o => o.situacao !== 'Desligado').sort((x, y) => String(x.nome).localeCompare(String(y.nome)));
  return { p, grupos: EIXOS.map(e => [e, at.filter(a => a.eixo === e)]).filter(g => g[1].length), total: at.length, semComp: at.filter(a => a.comprovanteStatus === 'Pendente').length, prod, oris };
}
let dossieSoPendentes = false;
function vDossie() {
  const { p, grupos: todos, total, semComp, prod, oris } = dadosDossie();
  const pendente = a => a.comprovanteStatus === 'Pendente' && (daysUntil(a.data) ?? 0) <= 0;
  if (!semComp) dossieSoPendentes = false;
  const grupos = dossieSoPendentes ? todos.map(([e, its]) => [e, its.filter(pendente)]).filter(g => g[1].length) : todos;
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Dossiê</h1><p class="sub-titulo">de progressão</p><p>Atividades do período, por eixo, com os comprovantes. Confira os critérios na resolução de progressão da UFRPE.</p></div>
  <section class="panel">
    <div class="grid2">
      <div class="field"><label for="dIni">De</label><input type="date" id="dIni" value="${esc(p.ini)}"></div>
      <div class="field"><label for="dFim">Até</label><input type="date" id="dFim" value="${esc(p.fim)}"></div>
    </div>
    <p class="small ${semComp ? '' : 'muted'}">${total} atividades no período${semComp ? `, <strong>${semComp} sem comprovante</strong>` : ', todas com comprovante ou dispensadas'}.</p>
    ${semComp ? `<div class="chips"><button type="button" class="chip-btn" data-act="dossieFiltro" data-v="0" aria-pressed="${!dossieSoPendentes}">Todas</button><button type="button" class="chip-btn" data-act="dossieFiltro" data-v="1" aria-pressed="${dossieSoPendentes}">Só sem comprovante (${semComp})</button></div>` : ''}
    <div class="actions" style="display:flex;flex-wrap:wrap;gap:8px">
      <button class="btn primary" type="button" data-act="gerarDoc">Gerar documento no Drive</button>
      <button class="btn" type="button" data-act="csv">Baixar planilha (CSV)</button>
      <button class="btn" type="button" data-act="copiar">Copiar texto</button>
    </div>
  </section>
  ${grupos.map(([e, its]) => `<section class="panel dossie-group"><h3><span>${esc(e)}</span><span class="muted small">${its.length}</span></h3>
    ${its.map(a => `<div class="dossie-item"><span class="d">${esc(fmtDate(a.data))}</span><div><div>${esc(a.descricao)}</div><div class="small muted">${[a.papel, a.local, a.cargaHoraria ? a.cargaHoraria + ' h' : ''].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="tags" style="margin-top:4px">${a.comprovanteLink ? `<a class="tag ok" href="${esc(a.comprovanteLink)}" target="_blank" rel="noopener">Comprovante</a>` : tagStatus(a.comprovanteStatus)}</div>
      <div class="actions" style="margin-top:8px">${pendente(a) ? `<button class="btn small primary" type="button" data-act="anexar" data-id="${esc(a.id)}">Anexar comprovante</button><button class="btn small ghost" type="button" data-act="naoAplica" data-col="atividades" data-id="${esc(a.id)}">Não precisa</button>` : ''}<button class="btn small ghost danger" type="button" data-act="apagar" data-col="atividades" data-id="${esc(a.id)}">Excluir</button></div></div></div>`).join('')}
  </section>`).join('') || '<div class="empty">Nenhuma atividade no período.</div>'}
  ${prod.length && !dossieSoPendentes ? `<section class="panel dossie-group"><h3><span>Produção bibliográfica publicada ou aceita</span><span class="muted small">${prod.length}</span></h3>
    ${prod.map(x => `<div class="dossie-item"><span class="d">${esc(x.ano)}</span><div><div>${esc(x.titulo)}</div><div class="small muted">${esc([x.tipo, x.veiculo].filter(Boolean).join(' · '))}</div><div class="tags" style="margin-top:4px">${tagStatus(x.situacao)}</div><div class="actions" style="margin-top:8px"><button class="btn small ghost danger" type="button" data-act="apagar" data-col="producao" data-id="${esc(x.id)}">Excluir</button></div></div></div>`).join('')}</section>` : ''}
  ${oris.length && !dossieSoPendentes ? `<section class="panel dossie-group"><h3><span>Orientações</span><span class="muted small">${oris.length}</span></h3>
    ${oris.map(o => `<div class="dossie-item"><span class="d">${esc(o.nivel === 'Coorientação' ? 'Coorient.' : (o.nivel || ''))}</span><div><div>${esc(o.nome)}</div><div class="small muted">${esc([o.tema, o.programa].filter(Boolean).join(' · '))}</div><div class="tags" style="margin-top:4px">${tagStatus(o.situacao)}</div></div></div>`).join('')}</section>` : ''}`;
}
function textoDossie() {
  const { p, grupos, prod, oris } = dadosDossie();
  let t = `DOSSIÊ DE PROGRESSÃO\nPeríodo: ${fmtDate(p.ini)} a ${fmtDate(p.fim)}\n`;
  for (const [e, its] of grupos) {
    t += `\n${e.toUpperCase()} (${its.length})\n`;
    for (const a of its) t += `- ${periodoTxt(a)}: ${a.descricao}${a.papel ? '. Papel: ' + a.papel : ''}${a.local ? '. ' + a.local : ''}${a.cargaHoraria ? '. ' + a.cargaHoraria + ' h' : ''}. Comprovante: ${a.comprovanteLink || a.comprovanteStatus || 'Pendente'}\n`;
  }
  if (prod.length) { t += `\nPRODUÇÃO BIBLIOGRÁFICA PUBLICADA OU ACEITA (${prod.length})\n`; for (const x of prod) t += `- ${x.ano}: ${x.titulo}. ${x.veiculo || ''}. ${x.situacao}.\n`; }
  if (oris.length) { t += `\nORIENTAÇÕES (${oris.length})\n`; for (const o of oris) t += `- ${o.nome} (${o.nivel}, ${o.programa || 'programa não informado'}): ${o.tema || 'tema não informado'}. ${o.situacao}.\n`; }
  return t;
}
function htmlDossie() {
  const { p, grupos, total, prod, oris } = dadosDossie();
  let h = `<html><head><meta charset="utf-8"></head><body style="font-family:Arial;font-size:11pt"><h1>Dossiê de progressão funcional</h1><p>Período: ${esc(fmtDate(p.ini))} a ${esc(fmtDate(p.fim))}. Total de atividades: ${total}.</p>`;
  for (const [e, its] of grupos) {
    h += `<h2>${esc(e)} (${its.length})</h2><table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr><th>Data</th><th>Atividade</th><th>Papel</th><th>Local</th><th>CH</th><th>Comprovante</th></tr>`;
    for (const a of its) h += `<tr><td>${esc(periodoTxt(a))}</td><td>${esc(a.descricao)}</td><td>${esc(a.papel || '')}</td><td>${esc(a.local || '')}</td><td>${esc(a.cargaHoraria || '')}</td><td>${a.comprovanteLink ? `<a href="${esc(a.comprovanteLink)}">abrir</a>` : esc(a.comprovanteStatus || 'Pendente')}</td></tr>`;
    h += '</table>';
  }
  if (prod.length) {
    h += `<h2>Produção bibliográfica publicada ou aceita (${prod.length})</h2><table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr><th>Ano</th><th>Título</th><th>Tipo</th><th>Veículo</th><th>Situação</th></tr>`;
    for (const x of prod) h += `<tr><td>${esc(x.ano)}</td><td>${esc(x.titulo)}</td><td>${esc(x.tipo)}</td><td>${esc(x.veiculo || '')}</td><td>${esc(x.situacao)}</td></tr>`;
    h += '</table>';
  }
  if (oris.length) {
    h += `<h2>Orientações (${oris.length})</h2><table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr><th>Orientando</th><th>Nível</th><th>Programa</th><th>Tema</th><th>Situação</th></tr>`;
    for (const o of oris) h += `<tr><td>${esc(o.nome)}</td><td>${esc(o.nivel)}</td><td>${esc(o.programa || '')}</td><td>${esc(o.tema || '')}</td><td>${esc(o.situacao)}</td></tr>`;
    h += '</table>';
  }
  return h + '</body></html>';
}
function csvDossie() {
  const { grupos, prod, oris } = dadosDossie();
  const cel = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const linhas = [['Eixo', 'Categoria', 'Data de início', 'Data de término', 'Atividade', 'Papel', 'Local', 'Carga horária', 'Comprovante', 'Link do comprovante', 'No Lattes'].map(cel).join(';')];
  for (const [, its] of grupos) for (const a of its) linhas.push([a.eixo, a.categoria, fmtDate(a.data), a.emAndamento ? 'Em andamento' : fmtDate(a.dataFim), a.descricao, a.papel, a.local, a.cargaHoraria, a.comprovanteStatus, a.comprovanteLink, a.lattes ? 'Sim' : 'Não'].map(cel).join(';'));
  for (const x of prod) linhas.push(['Produção bibliográfica', x.tipo, x.ano, '', x.titulo, '', x.veiculo, '', x.situacao, x.doi, x.lattes ? 'Sim' : 'Não'].map(cel).join(';'));
  for (const o of oris) linhas.push(['Orientação', o.nivel, '', '', o.nome + (o.tema ? ': ' + o.tema : ''), '', o.programa, '', o.situacao, '', ''].map(cel).join(';'));
  return '\ufeff' + linhas.join('\r\n');
}
function baixar(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}
async function gerarDoc() {
  if (!navigator.onLine) { toast('Sem internet. Use "Baixar planilha" por enquanto.'); return; }
  if (!hasToken()) { const ok = await connect(); if (ok) toast('Conectado. Toque em "Gerar documento" de novo.'); return; }
  toast('Gerando documento no Drive...', 10000);
  try {
    const p = periodoDossie();
    const folder = await ensureFolder(PASTA_DOSSIE);
    const r = await multipartUpload({ name: `Dossiê ${fmtDate(p.ini)} a ${fmtDate(p.fim)}`, parents: [folder], mimeType: 'application/vnd.google-apps.document' }, new Blob([htmlDossie()], { type: 'text/html' }), 'text/html');
    toast('Documento criado na pasta "' + PASTA_DOSSIE + '".', 4000);
    if (r.webViewLink) window.open(r.webViewLink, '_blank', 'noopener');
  } catch (e) { toast(e.status === 401 ? 'A sessão do Google expirou. Tente de novo.' : 'Não consegui gerar o documento. (' + e.message.slice(0, 60) + ')', 5000); }
}

function vConfig() {
  const origem = location.origin;
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Ajustes</h1></div>
  <section class="panel">
    <h2>Google Drive</h2>
    <div class="field"><label for="cClient">ID do cliente OAuth</label>
      <input id="cClient" type="text" autocomplete="off" spellcheck="false" placeholder="000000000000-xxxx.apps.googleusercontent.com" value="${esc(L.clientId)}">
      <span class="hint">Criado uma única vez no Google Cloud. O passo a passo está abaixo.</span></div>
    <div class="actions" style="display:flex;flex-wrap:wrap;gap:8px">
      <button class="btn" type="button" data-act="salvarClient">Salvar ID</button>
      ${hasToken() ? '<button class="btn" type="button" data-act="sair">Desconectar</button>' : '<button class="btn primary" type="button" data-act="sync">Conectar Google Drive</button>'}
    </div>
    <p class="small muted">${L.lastSync ? 'Última sincronização: ' + esc(new Date(L.lastSync).toLocaleString('pt-BR')) : 'Ainda não sincronizado.'} ${L.dirty ? 'Há alterações só neste aparelho.' : ''}</p>
  </section>
  <section class="panel">
    <h2>Interstício</h2>
    <div class="grid2">
      <div class="field"><label for="cIni">Início do interstício atual</label><input id="cIni" type="date" value="${esc(S.config.inicioIntersticio)}"></div>
      <div class="field"><label for="cMeses">Duração (meses)</label><input id="cMeses" type="number" min="1" max="60" value="${esc(S.config.duracaoMeses)}"></div>
    </div>
    <span class="hint small muted">Confira a duração na resolução de progressão da UFRPE.</span>
    <div><button class="btn" type="button" data-act="salvarInt">Salvar interstício</button></div>
  </section>
  <section class="panel">
    <h2>Backup</h2>
    <p class="small muted">Arquivo com todos os dados, para guardar ou restaurar em outro aparelho.</p>
    <div class="actions" style="display:flex;flex-wrap:wrap;gap:8px">
      <button class="btn" type="button" data-act="exportar">Baixar backup</button>
      <button class="btn" type="button" data-act="importar">Restaurar backup</button>
    </div>
  </section>
  <section class="panel">
    <details>
      <summary>Como ativar o Google Drive (uma vez só)</summary>
      <ol class="steps" style="margin-top:10px">
        <li>No computador, abra <span class="code">console.cloud.google.com</span> com sua conta Google e crie um projeto chamado <span class="code">Gestor Docente</span>.</li>
        <li>Em "APIs e serviços" e depois "Biblioteca", procure <span class="code">Google Drive API</span> e clique em Ativar.</li>
        <li>Em "Tela de permissão OAuth" (ou "Google Auth Platform"), escolha o tipo Externo, preencha nome do app e seu e-mail, e em "Público" adicione seu próprio e-mail como usuário de teste.</li>
        <li>Em "Credenciais", clique em "Criar credenciais", depois "ID do cliente OAuth", tipo "Aplicativo da Web".</li>
        <li>Em "Origens JavaScript autorizadas", adicione exatamente: <span class="code">${esc(origem)}</span></li>
        <li>Copie o "ID do cliente", cole no campo acima e toque em Salvar ID.</li>
        <li>Toque em "Conectar Google Drive". O Google vai avisar que o app não foi verificado: isso é esperado num app pessoal. Toque em "Continuar".</li>
      </ol>
    </details>
  </section>`;
}

/* ---------- Lançar no Lattes: dados prontos para copiar e colar ---------- */
const ano = (s) => (parseDate(s) ? String(parseDate(s).getFullYear()) : '');
const mesAno = (s) => { const d = parseDate(s); return d ? String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() : ''; };
const PROFISSIONAIS = /profciamb|profept|profissional/i;

function extrairBanca(a) {
  const titulo = a.tituloTrabalho || ((a.descricao || '').match(/"([^"]+)"/) || [])[1] || '';
  let nome = a.candidato || '';
  if (!nome) {
    const m = (a.descricao || '').match(/(?:mestrado|doutorado|TCC|especialização|Astronomia e Ciências Afins)\)?\s+de\s+([^:"(]+)/i) || (a.descricao || '').match(/de\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][^:"(]+)/);
    nome = m ? m[1].trim() : '';
  }
  let membros = a.membros || '';
  if (!membros) { const m = (a.obs || '').match(/Banca:\s*([^.]+)/); membros = m ? m[1].trim() : ''; }
  return { titulo, nome, membros };
}

function naturezaBanca(a) {
  const c = (a.categoria || '').toLowerCase(), l = (a.local || '').toLowerCase();
  if (c.includes('qualificação')) return l.includes('doutorado') ? 'Exame de qualificação de doutorado' : 'Exame de qualificação de mestrado';
  if (c.includes('doutorado')) return 'Doutorado';
  if (c.includes('mestrado')) return 'Mestrado';
  if (l.includes('especialização')) return 'Aperfeiçoamento/Especialização';
  if (c.includes('tcc')) return 'Trabalho de conclusão de curso de graduação';
  return '';
}

function lattesInfo(col, r) {
  const campos = [];
  const add = (label, valor) => { if (valor !== undefined && valor !== null && String(valor).trim() !== '') campos.push([label, String(valor)]); };
  let onde = '', dica = '';
  if (col === 'atividades') {
    const c = (r.categoria || '').toLowerCase();
    if (/prêmio|distinção|premia/.test(c)) {
      onde = 'Prêmios e títulos';
      add('Nome do prêmio ou título', r.premio || r.descricao); add('Nome da entidade promotora', r.local); add('Ano', ano(r.data));
      dica = 'No Lattes, o prêmio fica na seção "Prêmios e títulos" (menu Dados gerais).';
    } else if (/comissão científica|comissao cientifica/.test(c)) {
      onde = 'Bancas › Participação em bancas de comissões julgadoras › Outra';
      add('Título', r.descricao); add('Ano', ano(r.data)); add('Instituição / evento', r.local); add('Idioma', 'Português'); add('País', 'Brasil');
      dica = 'Se nos anos anteriores você lançou comissão científica em "Eventos › Organização de eventos", use o mesmo lugar para manter o padrão.';
    } else if (r.eixo === 'Bancas e pareceres' && /banca/.test(c)) {
      const b = extrairBanca(r);
      onde = 'Bancas › Participação em bancas de trabalhos de conclusão';
      add('Natureza', naturezaBanca(r));
      add('Tipo', PROFISSIONAIS.test(r.local || '') ? 'Profissional' : 'Acadêmico');
      add('Nome do candidato', b.nome);
      add('Título do trabalho', b.titulo);
      add('Ano', ano(r.data));
      add('Instituição', r.local);
      add('Participantes da banca (além de você)', b.membros);
      add('Idioma', 'Português'); add('País', 'Brasil');
      dica = 'Em "Participantes da banca", inclua também o seu nome e o do orientador, se não estiverem na lista.';
    } else if (/parecer para periódico/.test(c)) {
      onde = 'Atuação profissional › instituição do periódico › Vínculo: Revisor de periódico';
      add('Periódico', r.local); add('Ano de início', ano(r.data)); add('Vínculo', 'Revisor de periódico');
    } else if (r.eixo === 'Bancas e pareceres') {
      onde = 'Atuação profissional › instituição › Vínculo: Outro (parecerista ad hoc) [confira o local que você costuma usar]';
      add('Instituição', r.local); add('Outro vínculo', 'Parecerista ad hoc'); add('Ano', ano(r.data)); add('Atividade', r.descricao);
    } else if (r.eixo === 'Ensino') {
      onde = 'Atuação profissional › UFRPE (ou UFPE) › Atividades › Ensino';
      add('Tipo de ensino', /pós/.test(c) ? 'Pós-graduação' : 'Graduação');
      add('Nome do curso', r.local); add('Disciplina ministrada', r.descricao);
      add('Mês/ano de início', mesAno(r.data)); add('Mês/ano de fim', r.emAndamento ? '(deixe em branco: atual)' : mesAno(r.dataFim || r.data));
    } else if (r.eixo === 'Gestão' || /portaria|comissão|colegiado|coordenação/.test(c)) {
      onde = 'Atuação profissional › UFRPE › Atividades › Conselhos, comissões e consultoria';
      add('Mês/ano de início', mesAno(r.data)); add('Mês/ano de fim', r.emAndamento ? '(deixe em branco: atual)' : mesAno(r.dataFim));
      add('Órgão', r.local); add('Especificação', r.descricao);
    } else if (/projeto|programa/.test(c) || r.eixo === 'Extensão') {
      onde = 'Projetos › ' + (r.eixo === 'Extensão' ? 'Projetos de extensão' : 'Projetos de pesquisa');
      add('Nome do projeto', (r.descricao || '').replace(/^Coordenação (do|da) (projeto( de extensão| de pesquisa)?|programa)\s*/i, '').replace(/^"|"$/g, ''));
      add('Ano de início', ano(r.data)); add('Ano de fim', r.emAndamento ? '(deixe em branco: em andamento)' : ano(r.dataFim));
      add('Situação', r.emAndamento || !r.dataFim ? 'Em andamento' : 'Concluído');
      add('Natureza', r.eixo === 'Extensão' ? 'Extensão' : 'Pesquisa');
      add('Responsável', /coordena/i.test(r.papel || r.descricao) ? 'Sim (coordenador)' : 'Não');
      add('Descrição', r.obs);
    } else if (/grupo de pesquisa/.test(c)) {
      onde = 'Não precisa lançar: o grupo aparece pelo Diretório dos Grupos de Pesquisa do CNPq.';
    } else if (r.eixo === 'Palestras e eventos') {
      if (/comissão|organiz|coordenação|simpósio/i.test(c + ' ' + r.descricao)) {
        onde = 'Eventos › Organização de eventos, congressos, exposições e feiras';
        add('Título', r.descricao); add('Ano', ano(r.data)); add('Instituição promotora', r.local); add('Tipo', 'Congresso');
      } else {
        onde = 'Produção técnica › Apresentação de trabalho e palestra';
        add('Natureza', /apresentação de trabalho|comunicação/i.test(c) ? 'Comunicação' : /mesa/i.test(c) ? 'Outra (mesa-redonda)' : 'Conferência ou palestra');
        add('Título', r.descricao); add('Ano', ano(r.data)); add('Nome do evento', r.local); add('País', 'Brasil'); add('Idioma', 'Português');
      }
    } else if (r.eixo === 'Funcional') {
      onde = 'Atuação profissional › UFRPE › Vínculo institucional';
      add('Vínculo', 'Servidor público'); add('Enquadramento funcional', r.papel); add('Ano de início', ano(r.data)); add('Regime', 'Dedicação exclusiva [confira]');
    } else {
      onde = 'Escolha a seção do Lattes que corresponde a esta atividade.';
      add('Descrição', r.descricao); add('Ano', ano(r.data)); add('Local', r.local); add('Papel', r.papel);
    }
  } else if (col === 'producao') {
    if (/resumo|trabalho completo/i.test(r.tipo || '')) {
      const resumo = /resumo/i.test(r.tipo);
      onde = 'Produção bibliográfica › Trabalhos publicados em anais de eventos';
      add('Natureza', resumo ? 'Resumo' : 'Completo');
      add('Título do trabalho', r.titulo); add('Ano do trabalho', r.ano); add('Nome do evento', (r.veiculo || '').split(',')[0]);
      add('Cidade do evento', r.cidade); add('Título dos anais', r.anais);
      const aut = ((r.obs || '').match(/Autoria:\s*([^.]+)\./) || [])[1]; add('Autores', aut);
      add('Idioma', 'Português'); add('País', 'Brasil');
      dica = r.situacao === 'Publicado' ? '' : 'Ainda não confirmei a publicação nos anais. O Lattes pede o título dos anais e as páginas: confira no site do evento antes de lançar.';
      return { onde, campos, dica };
    }
    onde = r.situacao === 'Aceito' ? 'Produção bibliográfica › Artigos aceitos para publicação' :
      r.tipo === 'Livro' ? 'Produção bibliográfica › Livros e capítulos › Livro publicado' :
      r.tipo === 'Capítulo de livro' ? 'Produção bibliográfica › Livros e capítulos › Capítulo de livro publicado' :
      'Produção bibliográfica › Artigos completos publicados em periódicos';
    add('DOI (o Lattes preenche o resto sozinho)', r.doi);
    add('Título', r.titulo); add('Ano', r.ano); add('Periódico ou editora', (r.veiculo || '').split(',')[0]);
    add('Volume e páginas', (r.veiculo || '').split(',').slice(1).join(',').trim());
    const aut = ((r.obs || '').match(/Autoria:\s*([^.]+(?:\.[^.]+)*?)\.\s/) || [])[1];
    add('Autores', aut);
    add('Idioma', 'Português');
    dica = 'Se tiver DOI, cole primeiro no campo de DOI: o Lattes importa título, revista e autores.';
  } else if (col === 'orientandos') {
    const concluida = r.situacao === 'Concluído';
    const nat = { 'Mestrado': 'Dissertação de mestrado', 'Doutorado': 'Tese de doutorado', 'Iniciação científica': 'Iniciação científica', 'Trabalho de conclusão de curso': 'Trabalho de conclusão de curso de graduação', 'Pós-doutorado': 'Supervisão de pós-doutorado', 'Coorientação': 'Dissertação de mestrado' }[r.nivel] || '';
    onde = 'Orientações › ' + (concluida ? 'Orientações concluídas' : 'Orientações em andamento') + (nat ? ' › ' + nat : '');
    add('Natureza', nat); add('Nome do orientando', r.nome); add('Título do trabalho', r.tema);
    add(concluida ? 'Ano de conclusão' : 'Ano de início', concluida ? ano(r.prazoDefesa) : ano(r.ingresso) || ((r.obs || '').match(/Ingresso:\s*(\d{4})/) || [])[1]);
    add('Instituição', /UFPE/.test(r.programa || '') ? 'Universidade Federal de Pernambuco' : r.programa);
    add('Curso / programa', (r.programa || '').replace(/\s*\(.*\)\s*$/, ''));
    add('Tipo de orientação', r.nivel === 'Coorientação' ? 'Coorientador' : 'Orientador principal');
  }
  return { onde, campos, dica };
}

function filaLattes() {
  const f = [];
  for (const a of live('atividades').sort((x, y) => (y.data || '').localeCompare(x.data || ''))) if (!a.lattes && (daysUntil(a.data) ?? 0) <= 0) f.push(['atividades', a.id]);
  for (const p of live('producao')) if (!p.lattes && ['Publicado', 'Aceito'].includes(p.situacao)) f.push(['producao', p.id]);
  for (const o of live('orientandos')) if (!o.lattes && o.situacao === 'Concluído') f.push(['orientandos', o.id]);
  return f;
}

let lattesCtx = null; // { fila: [[col,id]...], i, modo: 'fila'|'um' }
function abrirLattes(col, id, fila) {
  lattesCtx = fila ? { fila: filaLattes(), i: 0, modo: 'fila' } : { fila: [[col, id]], i: 0, modo: 'um' };
  if (!lattesCtx.fila.length) { toast('Nada pendente no Lattes.'); lattesCtx = null; return; }
  renderLattes();
  const d = $('#lattesDlg'); if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
}
function renderLattes() {
  const { fila, i, modo } = lattesCtx;
  if (i >= fila.length) { $('#lattesBody').innerHTML = `<div class="lattes-fim"><h3>Tudo lançado nesta rodada.</h3><p class="small muted">Bom trabalho de digitação.</p></div>`; $('#lattesFoot').innerHTML = `<button type="button" class="btn primary big" data-act="lattesFechar">Fechar</button>`; return; }
  const [col, id] = fila[i];
  const r = live(col).find(x => x.id === id);
  if (!r) { lattesCtx.i++; return renderLattes(); }
  const info = lattesInfo(col, r);
  const titulo = r.descricao || r.titulo || r.nome;
  $('#lattesTitle').textContent = modo === 'fila' ? `Lançar no Lattes · ${i + 1} de ${fila.length}` : 'Lançar no Lattes';
  $('#lattesBody').innerHTML = `
    <p class="lattes-item">${esc(titulo)}</p>
    <div class="onde"><span class="eyebrow">Onde lançar</span><p>${esc(info.onde)}</p></div>
    ${info.campos.length ? `<ul class="copiaveis">${info.campos.map(([l, v], k) => `<li><button type="button" class="copiar" data-act="copiarCampo" data-k="${k}"><span class="lbl">${esc(l)}</span><span class="val">${esc(v)}</span><span class="ico" aria-hidden="true">Copiar</span></button></li>`).join('')}</ul>` : ''}
    ${info.dica ? `<p class="small muted">${esc(info.dica)}</p>` : ''}
    <p class="small muted">Toque num campo para copiar. Depois cole no espaço correspondente do Lattes.</p>`;
  lattesCtx.campos = info.campos;
  $('#lattesFoot').innerHTML = `
    <button type="button" class="btn primary big" data-act="lattesFeito">${modo === 'fila' && i < fila.length - 1 ? 'Já lancei · próxima' : 'Já lancei no Lattes'}</button>
    ${modo === 'fila' ? '<button type="button" class="btn ghost big" data-act="lattesPular">Pular esta</button>' : ''}
    <button type="button" class="btn ghost danger" data-act="lattesExcluir">Não aconteceu: excluir</button>`;
  $('#lattesBody').scrollTop = 0;
}
async function copiarTexto(txt) {
  try { await navigator.clipboard.writeText(txt); return true; }
  catch (_) {
    const t = document.createElement('textarea'); t.value = txt; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); t.setSelectionRange(0, txt.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
    t.remove(); return ok;
  }
}

/* ---------- Formulários ---------- */
let editCtx = null, armedDelete = false;
function fieldHTML(f, v) {
  const id = 'f_' + f.k;
  const req = f.req ? ' required' : '';
  let input;
  if (f.type === 'chips') {
    return `<fieldset class="field chips-field" id="${id}"><legend>${esc(f.label)}${f.req ? ' *' : ''}</legend><div class="chips">${f.options.map((o, i) =>
      `<label class="chip-radio"><input type="radio" name="${f.k}" value="${esc(o)}" ${String(v) === o ? 'checked' : ''}${req && i === 0 ? ' required' : ''}><span>${f.k === 'eixo' ? `<span class="dot ${eixoClass(o)}"></span>` : ''}${esc(o)}</span></label>`).join('')}</div></fieldset>`;
  }
  if (f.type === 'textarea') input = `<textarea id="${id}" name="${f.k}"${req} rows="${f.basic ? 3 : 2}" placeholder="${esc(f.ph || '')}">${esc(v)}</textarea>`;
  else if (f.type === 'select') input = `<select id="${id}" name="${f.k}"${req}><option value="">Escolha</option>${f.options.map(o => `<option ${String(v) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  else if (f.type === 'checkbox') return `<div class="field check"><input type="checkbox" id="${id}" name="${f.k}" ${v ? 'checked' : ''}><label for="${id}">${esc(f.label)}</label></div>`;
  else input = `<input id="${id}" name="${f.k}" type="${f.type}"${req} value="${esc(v)}" placeholder="${esc(f.ph || '')}"${f.list ? ` list="${f.list}"` : ''}${f.type === 'number' ? ' inputmode="decimal" step="any"' : ''}>`;
  return `<div class="field"><label for="${id}">${esc(f.label)}${f.req ? ' *' : ''}</label>${input}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`;
}
function camposHTML(fields, vals) {
  let html = '', buf = [];
  const flush = () => { if (buf.length) { html += buf.length === 2 ? `<div class="grid2">${buf.join('')}</div>` : buf.join(''); buf = []; } };
  for (const f of fields) {
    const v = vals[f.k] ?? f.def ?? '';
    const h = fieldHTML(f, v);
    if (f.half) { buf.push(h); if (buf.length === 2) flush(); } else { flush(); html += h; }
  }
  flush();
  return html;
}
function openForm(col, id) {
  const sch = SCHEMAS[col];
  const rec = id ? S[col].find(r => r.id === id) : null;
  editCtx = { col, id: rec ? rec.id : null };
  armedDelete = false;
  const vals = Object.assign({}, rec || {});
  if (!rec && col === 'atividades') vals.data = isoDay(new Date());
  const basicos = sch.fields.filter(f => f.basic), extras = sch.fields.filter(f => !f.basic);
  let html = camposHTML(basicos, vals);
  if (extras.length) html += `<details class="more"${rec ? ' open' : ''}><summary>${rec ? 'Detalhes' : 'Mais detalhes (opcional)'}</summary><div class="more-body">${camposHTML(extras, vals)}</div></details>`;
  if (col === 'atividades') html += `<datalist id="dl-categoria"></datalist>`;
  $('#modalTitle').textContent = rec ? sch.editar : sch.novo;
  $('#modalBody').innerHTML = html;
  const del = $('#btnExcluir'); del.hidden = !rec; del.classList.remove('armed'); del.textContent = 'Excluir';
  if (col === 'atividades') atualizaCategorias();
  const dlg = $('#modal');
  if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  const first = $('#modalBody textarea, #modalBody input:not([type=radio]), #modalBody select');
  if (first && !rec) setTimeout(() => first.focus(), 50);
}
function eixoEscolhido() { const r = document.querySelector('#modalBody input[name="eixo"]:checked'); return r ? r.value : ($('#f_eixo') && $('#f_eixo').value) || ''; }
function atualizaCategorias() {
  const dl = $('#dl-categoria');
  if (!dl) return;
  dl.innerHTML = (CATEGORIAS[eixoEscolhido()] || []).map(c => `<option value="${esc(c)}"></option>`).join('');
}
function closeForm() { const d = $('#modal'); if (d.open) d.close(); editCtx = null; }
async function submitForm() {
  if (!editCtx) return;
  const { col, id } = editCtx;
  const sch = SCHEMAS[col];
  const base = id ? Object.assign({}, S[col].find(r => r.id === id)) : { id: uid(), criado: now() };
  let ok = true;
  for (const f of sch.fields) {
    let v, wrap;
    if (f.type === 'chips') {
      const r = document.querySelector(`#modalBody input[name="${f.k}"]:checked`);
      v = r ? r.value : ''; wrap = document.getElementById('f_' + f.k);
    } else {
      const el = document.getElementById('f_' + f.k);
      if (!el) continue;
      v = f.type === 'checkbox' ? el.checked : el.value.trim();
      if (f.type === 'number' && v !== '') v = Number(String(v).replace(',', '.'));
      wrap = el.closest('.field');
    }
    if (f.req && (v === '' || v === null)) { ok = false; wrap && wrap.classList.add('invalid'); } else if (wrap) wrap.classList.remove('invalid');
    base[f.k] = v;
  }
  if (!ok) { toast('Falta preencher os campos marcados com *.'); return; }
  if (col === 'atividades' && base.dataFim && base.data && base.dataFim < base.data) { toast('A data de término está antes da data de início.'); return; }
  if (col === 'atividades' && !id && !base.comprovanteStatus) base.comprovanteStatus = 'Pendente';
  upsert(col, base);
  closeForm();
  await commit();
  if (col === 'atividades' && !id && base.comprovanteStatus === 'Pendente' && (daysUntil(base.data) ?? 0) <= 0) {
    toast('Registrado. Já tem o comprovante?', 8000, { label: 'Anexar agora', fn: () => startAnexar(base.id) });
  } else toast(id ? 'Alterações salvas.' : 'Registrado.');
}
async function deleteCurrent() {
  if (!editCtx || !editCtx.id) return;
  const { col, id } = editCtx;
  closeForm();
  await apagar(col, id);
}
// Exclui na hora e oferece "Desfazer" por alguns segundos.
async function apagar(col, id) {
  const r = live(col).find(x => x.id === id);
  if (!r) return;
  const antes = Object.assign({}, r);
  removeRec(col, id);
  await commit();
  toast('Excluído.', 7000, { label: 'Desfazer', fn: async () => { upsert(col, antes); await commit('Restaurado.'); } });
}
// Muda um registro e oferece "Desfazer" (erros sem custo).
async function mudar(col, id, patch, msg) {
  const r = S[col].find(x => x.id === id);
  if (!r) return;
  const antes = Object.assign({}, r);
  upsert(col, Object.assign({}, r, patch));
  await commit();
  festa();
  toast(msg, 6000, { label: 'Desfazer', fn: async () => { upsert(col, antes); await commit('Desfeito.'); } });
}

/* ---------- Eventos ---------- */
document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('[data-act]');
  if (!t) return;
  if (t.closest('summary') && t.tagName !== 'BUTTON') return;
  const act = t.dataset.act;
  if (act === 'novo') { ev.preventDefault(); openForm(colDaView()); }
  else if (act === 'editar') openForm(t.dataset.col, t.dataset.id);
  else if (act === 'fechar') closeForm();
  else if (act === 'excluir') deleteCurrent();
  else if (act === 'sync') syncNow(true);
  else if (act === 'modo') { filtro.modo = t.dataset.modo; render(); }
  else if (act === 'eixoFiltro') { filtro.eixo = t.dataset.eixo; render(); }
  else if (act === 'anexar') startAnexar(t.dataset.id);
  else if (act === 'lattes') mudar('atividades', t.dataset.id, { lattes: true }, 'Marcado como lançado no Lattes.');
  else if (act === 'naoAplica') mudar('atividades', t.dataset.id, { comprovanteStatus: 'Não se aplica' }, 'Ok, essa não precisa de comprovante.');
  else if (act === 'concluirMeta') mudar('metas', t.dataset.id, { situacao: 'Concluída' }, 'Meta concluída.');
  else if (act === 'lattesAbrir') abrirLattes(t.dataset.col, t.dataset.id, false);
  else if (act === 'lattesFila') abrirLattes(null, null, true);
  else if (act === 'copiarCampo') {
    const v = lattesCtx && lattesCtx.campos[Number(t.dataset.k)];
    if (v && await copiarTexto(v[1])) { t.classList.add('ok'); t.querySelector('.ico').textContent = 'Copiado'; setTimeout(() => { t.classList.remove('ok'); const i = t.querySelector('.ico'); if (i) i.textContent = 'Copiar'; }, 1800); }
    else toast('Não consegui copiar. Toque e segure no texto para copiar.');
  }
  else if (act === 'lattesFeito' && lattesCtx) {
    const [col, id] = lattesCtx.fila[lattesCtx.i];
    const r = S[col].find(x => x.id === id);
    if (r) upsert(col, Object.assign({}, r, { lattes: true }));
    await commit();
    if (lattesCtx.modo === 'um') { $('#lattesDlg').close(); lattesCtx = null; toast('Marcado como lançado no Lattes.', 6000, { label: 'Desfazer', fn: async () => { upsert(col, r); await commit('Desfeito.'); } }); }
    else { lattesCtx.i++; renderLattes(); }
    festa();
  }
  else if (act === 'lattesPular' && lattesCtx) { lattesCtx.i++; renderLattes(); }
  else if (act === 'lattesFechar') { $('#lattesDlg').close(); lattesCtx = null; }
  else if (act === 'dossieFiltro') { dossieSoPendentes = t.dataset.v === '1'; render(); }
  else if (act === 'foto') { const i = $('#fileFoto'); i.value = ''; i.click(); }
  else if (act === 'apagar') { ev.preventDefault(); apagar(t.dataset.col, t.dataset.id); }
  else if (act === 'lattesExcluir' && lattesCtx) {
    const [col, id] = lattesCtx.fila[lattesCtx.i];
    await apagar(col, id);
    if (lattesCtx.modo === 'um') { $('#lattesDlg').close(); lattesCtx = null; } else { lattesCtx.i++; renderLattes(); }
  }
  else if (act === 'irLattes') { filtro = { q: '', eixo: '', modo: 'lattes' }; location.hash = 'atividades'; render(); }
  else if (act === 'pular') { focoPulados.add(t.dataset.key); render(); }
  else if (act === 'focoReiniciar') { focoPulados = new Set(); render(); }
  else if (act === 'toastAcao') { const fn = toast._fn; $('#toast').classList.remove('show'); toast._fn = null; if (fn) fn(); }
  else if (act === 'gerarDoc') gerarDoc();
  else if (act === 'csv') { const p = periodoDossie(); baixar(`dossie-${p.ini}-a-${p.fim}.csv`, csvDossie(), 'text/csv;charset=utf-8'); }
  else if (act === 'copiar') {
    try { await navigator.clipboard.writeText(textoDossie()); toast('Texto copiado.'); }
    catch (_) { toast('Não consegui copiar. Use "Baixar planilha".'); }
  }
  else if (act === 'salvarClient') {
    const v = $('#cClient').value.trim();
    if (v && !/\.apps\.googleusercontent\.com$/.test(v)) { toast('Esse ID não parece válido. Ele termina em .apps.googleusercontent.com'); return; }
    L.clientId = v || DEFAULT_CLIENT_ID; tokenClient = null; token = null; L.rootId = ''; L.dataFileId = ''; L.folders = {};
    await saveLocal(); render(); toast('ID salvo. Agora toque em "Conectar Drive".');
  }
  else if (act === 'sair') signOut();
  else if (act === 'salvarInt') {
    const ini = $('#cIni').value, m = Number($('#cMeses').value);
    if (!ini || !(m > 0)) { toast('Informe a data de início e a duração.'); return; }
    S.config = Object.assign({}, S.config, { inicioIntersticio: ini, duracaoMeses: m, upd: now() });
    dossiePeriodo = null;
    await commit('Interstício salvo.');
  }
  else if (act === 'exportar') baixar(`gestor-docente-backup-${isoDay(new Date())}.json`, JSON.stringify(S, null, 1), 'application/json');
  else if (act === 'importar') { const i = $('#fileBackup'); i.value = ''; i.click(); }
});
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'fBusca') {
    filtro.q = ev.target.value;
    clearTimeout(document._b);
    document._b = setTimeout(() => { const pos = ev.target.selectionStart; render(); const b = $('#fBusca'); if (b) { b.focus(); try { b.setSelectionRange(pos, pos); } catch (_) {} } }, 250);
  }
});
document.addEventListener('change', (ev) => {
  const id = ev.target.id;
  if (ev.target.name === 'eixo' && ev.target.closest('#modalBody')) atualizaCategorias();
  else if (id === 'dIni' || id === 'dFim') {
    const p = periodoDossie(); p[id === 'dIni' ? 'ini' : 'fim'] = ev.target.value; render();
  }
  else if (id === 'fileComprovante') uploadComprovante(ev.target.files[0]);
  else if (id === 'fileFoto') salvarFoto(ev.target.files[0]);
  else if (id === 'fileBackup') {
    const f = ev.target.files[0]; if (!f) return;
    f.text().then(async txt => {
      try {
        const d = JSON.parse(txt);
        if (!d || !d.schema) throw new Error('formato');
        S = merge(S, d);
        await commit('Backup restaurado e mesclado com os dados atuais.');
      } catch (_) { toast('Esse arquivo não é um backup do Gestor Docente.'); }
    });
  }
});
$('#modalForm').addEventListener('submit', (ev) => { ev.preventDefault(); submitForm(); });
$('#modal').addEventListener('close', () => { editCtx = null; });
window.addEventListener('hashchange', () => { render(); $('#view').focus({ preventScroll: true }); window.scrollTo(0, 0); });
window.addEventListener('online', () => { updateSyncUI(); if (L.dirty) scheduleSync(); });
window.addEventListener('offline', updateSyncUI);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && hasToken() && navigator.onLine) syncNow(false); });

/* ---------- Início ---------- */
(async function boot() {
  await load();
  // Pede ao navegador para não apagar os dados locais por falta de uso (ex.: limpeza de 7 dias do Safari).
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (_) {}
  setStatus(L.dirty ? 'pending' : 'idle');
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Quando sai uma versão nova, recarrega sozinho uma vez para não ficar preso na antiga.
    let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (recarregou) return; recarregou = true; location.reload(); });
    navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
  }
})();
