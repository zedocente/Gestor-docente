'use strict';
/* Gestor Docente: PWA de gestão da carreira docente.
   Dados: IndexedDB no aparelho (funciona offline) + arquivo JSON no Google Drive (sincronização).
   Escopo do Google: drive.file (o app só enxerga arquivos e pastas que ele mesmo criou). */

const APP_VERSION = '3.5.1';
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
  'Orientação': ['Mestrado', 'Doutorado', 'Especialização', 'Iniciação científica', 'Trabalho de conclusão de curso', 'Pós-doutorado', 'Coorientação'],
  'Bancas e pareceres': ['Banca de mestrado', 'Banca de doutorado', 'Banca de qualificação', 'Banca de TCC', 'Banca de concurso', 'Parecer para periódico', 'Parecer de projeto', 'Parecer de extensão'],
  'Palestras e eventos': ['Apresentação de trabalho', 'Palestra proferida', 'Mesa-redonda', 'Minicurso ministrado', 'Oficina ministrada', 'Participação em evento', 'Comissão científica de evento'],
  'Funcional': ['Portaria', 'Título acadêmico', 'Avaliação de desempenho', 'Progressão', 'Estágio probatório']
};
const COLS = ['atividades', 'orientandos', 'projetos', 'producao', 'metas', 'cursos', 'compromissos', 'disciplinas', 'materiais', 'programas', 'editais', 'convites', 'funcional', 'trocas'];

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
      { k: 'nivel', label: 'Nível', type: 'chips', options: ['Mestrado', 'Doutorado', 'Especialização', 'Iniciação científica', 'Trabalho de conclusão de curso', 'Pós-doutorado', 'Coorientação'], req: true, basic: true },
      { k: 'proximoMarco', label: 'Próximo passo', type: 'text', basic: true, ph: 'Ex.: entregar texto de qualificação' },
      { k: 'prazoMarco', label: 'Até quando?', type: 'date', basic: true },
      { k: 'programa', label: 'Programa ou curso', type: 'text' },
      { k: 'email', label: 'E-mail', type: 'email', hint: 'Usado para buscar os anexos dele(a) no seu Gmail.' },
      { k: 'tema', label: 'Tema ou título provisório', type: 'text' },
      { k: 'ingresso', label: 'Ingresso', type: 'date', half: true },
      { k: 'prazoDefesa', label: 'Prazo final de defesa', type: 'date', half: true },
      { k: 'fase', label: 'Fase atual', type: 'select', options: ['Disciplinas', 'Projeto', 'Qualificação', 'Produção de dados', 'Escrita', 'Defesa marcada', 'Correções finais', 'Concluído'], half: true },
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
      { k: 'qualis', label: 'Qualis do periódico', type: 'select', options: ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C', 'Sem Qualis', 'Não sei'], half: true, hint: 'Conta no painel da pós-graduação.' },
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
  },
  cursos: {
    titulo: 'Cursos e formação', novo: 'Novo curso', editar: 'Editar curso',
    fields: [
      { k: 'nome', label: 'Nome do curso', type: 'text', req: true, basic: true, ph: 'Ex.: Trilha do PDI na ENAP' },
      { k: 'situacao', label: 'Situação', type: 'chips', options: ['A fazer', 'Em andamento', 'Concluído'], def: 'A fazer', req: true, basic: true },
      { k: 'prazo', label: 'Prazo para concluir', type: 'date', basic: true },
      { k: 'obrigatorio', label: 'Exigido no estágio probatório', type: 'checkbox', basic: true },
      { k: 'plataforma', label: 'Quem oferece', type: 'text', ph: 'ENAP, PREG/UFRPE, PROGEPE...' },
      { k: 'cargaHoraria', label: 'Carga horária total (h)', type: 'number', half: true },
      { k: 'horasFeitas', label: 'Horas já feitas', type: 'number', half: true },
      { k: 'inicio', label: 'Início', type: 'date', half: true },
      { k: 'conclusao', label: 'Concluído em', type: 'date', half: true },
      { k: 'link', label: 'Link do curso', type: 'text' },
      { k: 'certificadoStatus', label: 'Certificado', type: 'select', options: ['Pendente', 'Arquivado', 'Não se aplica'], def: 'Pendente', half: true },
      { k: 'lattes', label: 'Já está no Lattes', type: 'checkbox' },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  compromissos: {
    titulo: 'Agenda', novo: 'Novo compromisso', editar: 'Editar compromisso',
    fields: [
      { k: 'titulo', label: 'O quê?', type: 'text', req: true, basic: true, ph: 'Ex.: Reunião do colegiado' },
      { k: 'data', label: 'Dia', type: 'date', req: true, basic: true, half: true },
      { k: 'hora', label: 'Hora', type: 'time', basic: true, half: true },
      { k: 'tipo', label: 'Tipo', type: 'chips', options: ['Aula', 'Reunião', 'Prazo', 'Evento', 'Banca', 'Orientação', 'Outro'], basic: true },
      { k: 'dataFim', label: 'Até (se durar vários dias)', type: 'date', half: true },
      { k: 'horaFim', label: 'Termina às', type: 'time', half: true },
      { k: 'local', label: 'Onde', type: 'text' },
      { k: 'feito', label: 'Já resolvido', type: 'checkbox' },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  disciplinas: {
    titulo: 'Disciplinas', novo: 'Nova disciplina', editar: 'Editar disciplina',
    fields: [
      { k: 'nome', label: 'Nome da disciplina', type: 'text', req: true, basic: true },
      { k: 'nivel', label: 'Nível', type: 'chips', options: ['Graduação', 'Pós-graduação', 'Formação continuada'], req: true, basic: true },
      { k: 'curso', label: 'Curso ou programa', type: 'text', basic: true },
      { k: 'semestre', label: 'Semestre atual', type: 'text', half: true, ph: '2026.2' },
      { k: 'aulas', label: 'Horário das aulas', type: 'text', ph: 'Qua 15:00-18:00; Sáb 13:00-14:00 (aula SIGAA)', hint: 'Dia e horário, separados por ponto e vírgula. Assim as aulas entram na agenda.' },
      { k: 'sala', label: 'Sala', type: 'text', half: true },
      { k: 'inicioSemestre', label: 'Início das aulas', type: 'date', half: true },
      { k: 'fimSemestre', label: 'Fim das aulas', type: 'date', half: true },
      { k: 'situacao', label: 'Situação', type: 'select', options: ['Em andamento', 'Planejada', 'Encerrada'], def: 'Em andamento', half: true },
      { k: 'codigo', label: 'Código', type: 'text', half: true },
      { k: 'cargaHoraria', label: 'Carga horária (h)', type: 'number', half: true },
      { k: 'pasta', label: 'Link da pasta no Drive', type: 'text', hint: 'Opcional: a pasta onde você já guarda os arquivos desta disciplina.' },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  trocas: {
    titulo: 'Histórico de documentos', novo: 'Registrar troca de arquivo', editar: 'Editar troca de arquivo',
    fields: [
      { k: 'titulo', label: 'O que é este arquivo?', type: 'text', req: true, basic: true, ph: 'Ex.: Projeto de qualificação, versão 2' },
      { k: 'direcao', label: 'Quem enviou?', type: 'chips', options: ['Recebi', 'Enviei'], req: true, basic: true },
      { k: 'etapa', label: 'Etapa', type: 'chips', options: ['Projeto', 'Qualificação', 'Dissertação ou tese', 'TCC', 'Artigo', 'Documento', 'Outro'], basic: true },
      { k: 'data', label: 'Data', type: 'date', req: true, basic: true, half: true },
      { k: 'status', label: 'Leitura', type: 'select', options: ['Para ler', 'Lido e devolvido', 'Só registro'], half: true, basic: true },
      { k: 'link', label: 'Link do arquivo ou da mensagem', type: 'text', hint: 'Do Drive ou do Gmail (abra a mensagem e copie o endereço).' },
      { k: 'arquivoNome', label: 'Nome do arquivo', type: 'text' },
      { k: 'obs', label: 'Anotações sobre esta versão', type: 'textarea', ph: 'O que mudou, o que você pediu, o que ficou pendente...' }
    ]
  },
  programas: {
    titulo: 'Programas de pós-graduação', novo: 'Novo programa', editar: 'Editar programa',
    fields: [
      { k: 'nome', label: 'Nome do programa', type: 'text', req: true, basic: true },
      { k: 'sigla', label: 'Sigla', type: 'text', basic: true, half: true, hint: 'Usada para achar os orientandos do programa.' },
      { k: 'vinculo', label: 'Seu vínculo', type: 'chips', options: ['Permanente', 'Colaborador'], basic: true },
      { k: 'recredenciamento', label: 'Próximo recredenciamento', type: 'date', basic: true },
      { k: 'metaArtigosA', label: 'Mínimo de artigos A1 a A4', type: 'number', half: true },
      { k: 'metaProducao', label: 'Mínimo de produção total', type: 'number', half: true },
      { k: 'metaOrientacoes', label: 'Mínimo de orientações concluídas', type: 'number', half: true },
      { k: 'obs', label: 'Regras do regimento e observações', type: 'textarea' }
    ]
  },
  editais: {
    titulo: 'Editais e prazos', novo: 'Novo edital ou prazo', editar: 'Editar edital ou prazo',
    fields: [
      { k: 'nome', label: 'O que é?', type: 'text', req: true, basic: true, ph: 'Ex.: Relatório técnico CRIAEdu (FACEPE)' },
      { k: 'tipo', label: 'Tipo', type: 'chips', options: ['Edital aberto', 'Relatório', 'Prestação de contas', 'Outro prazo'], req: true, basic: true },
      { k: 'prazo', label: 'Prazo', type: 'date', basic: true },
      { k: 'orgao', label: 'Órgão ou programa', type: 'text', basic: true, ph: 'FACEPE, CNPq, CAPES, PROExC...' },
      { k: 'situacao', label: 'Situação', type: 'select', options: ['Acompanhar', 'Vou submeter', 'Submetido', 'Entregue', 'Não vou'], def: 'Acompanhar', half: true },
      { k: 'repete', label: 'Repete', type: 'select', options: ['Não', 'Todo mês'], def: 'Não', half: true },
      { k: 'link', label: 'Link', type: 'text' },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  convites: {
    titulo: 'Convites', novo: 'Novo convite', editar: 'Editar convite',
    fields: [
      { k: 'descricao', label: 'Qual o convite?', type: 'text', req: true, basic: true, ph: 'Ex.: Banca de qualificação de Fulana, PPGECM' },
      { k: 'tipo', label: 'Tipo', type: 'chips', options: ['Banca', 'Parecer', 'Comissão', 'Palestra ou mesa', 'Outro'], req: true, basic: true },
      { k: 'origem', label: 'De quem ou de onde', type: 'text', basic: true },
      { k: 'prazoResposta', label: 'Responder até', type: 'date', basic: true, half: true },
      { k: 'dataAtividade', label: 'Data da atividade', type: 'date', basic: true, half: true },
      { k: 'recebido', label: 'Recebido em', type: 'date', half: true },
      { k: 'situacao', label: 'Situação', type: 'select', options: ['Aguardando resposta', 'Aceito', 'Recusado'], def: 'Aguardando resposta', half: true },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  funcional: {
    titulo: 'Vida funcional', novo: 'Novo registro funcional', editar: 'Editar registro funcional',
    fields: [
      { k: 'tipo', label: 'Tipo', type: 'chips', options: ['Férias', 'Afastamento', 'Licença', 'Intenção no PDP', 'Outro'], req: true, basic: true },
      { k: 'descricao', label: 'Descrição', type: 'text', basic: true, ph: 'Ex.: 1ª parcela de férias 2027' },
      { k: 'inicio', label: 'Início', type: 'date', basic: true, half: true },
      { k: 'fim', label: 'Fim', type: 'date', basic: true, half: true },
      { k: 'situacao', label: 'Situação', type: 'select', options: ['Planejado', 'Solicitado', 'Aprovado', 'Usufruído'], def: 'Planejado' },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  materiais: {
    titulo: 'Materiais didáticos', novo: 'Novo material', editar: 'Editar material',
    fields: [
      { k: 'titulo', label: 'Nome do material', type: 'text', req: true, basic: true },
      { k: 'disciplinaId', label: 'Disciplina', type: 'select', basic: true, options: () => live('disciplinas').sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR')).map(d => ({ v: d.id, l: d.nome })) },
      { k: 'tipo', label: 'Tipo', type: 'chips', options: ['Plano de ensino', 'Aula ou slides', 'Roteiro de atividade', 'Texto de apoio', 'Avaliação', 'Ficha ou formulário', 'Vídeo ou link', 'Outro'], basic: true },
      { k: 'link', label: 'Link (Drive, site ou vídeo)', type: 'text', basic: true, hint: 'Para mandar um arquivo do aparelho, use "Enviar arquivo" na página da disciplina.' },
      { k: 'semestre', label: 'Semestre', type: 'text', half: true },
      { k: 'autoria', label: 'Autoria', type: 'text', half: true, ph: 'Próprio, adaptado de...' },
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
  out.config = (cb.upd || '') > (ca.upd || '') ? Object.assign({}, ca, cb) : Object.assign({}, cb, ca);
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
let anexarId = null, arquivoCtx = null;
async function startArquivo(ctx) {
  if (!navigator.onLine) { toast('Para enviar arquivos é preciso internet.'); return; }
  if (!hasToken()) {
    const ok = await connect();
    if (ok) toast('Conectado ao Google. Toque no botão de novo.');
    return;
  }
  arquivoCtx = ctx; anexarId = null;
  const inp = $('#fileComprovante'); inp.value = ''; inp.click();
}
async function startAnexar(id) {
  if (!navigator.onLine) { toast('Para enviar comprovantes é preciso internet.'); return; }
  if (!hasToken()) {
    const ok = await connect();
    if (ok) toast('Conectado ao Google. Toque em "Anexar comprovante" de novo.');
    return;
  }
  anexarId = id; arquivoCtx = null;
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

/* ---------- Estágio probatório, cursos, agenda e materiais (v3.2) ---------- */
const PASTA_CURSOS = '10 Cursos e capacitação';
const PASTA_MATERIAIS = '11 Materiais didáticos';

function fimDoMes(ini, n) { const d = addMonths(ini, n); d.setDate(d.getDate() - 1); return d; }
function addDias(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
// Regras da Resolução CONSU/UFRPE nº 715/2026: 36 meses, ciclos nos meses 1-12, 13-24 e 25-32, homologação nos meses 33-36.
function probatorio() {
  const ini = parseDate((S.config && (S.config.inicioExercicio || S.config.inicioIntersticio)) || isoDay(today()));
  const ciclos = [
    { n: 1, ini, fim: fimDoMes(ini, 12), meta: 'Ter feito pelo menos 50% da carga horária do PDI (ENAP)' },
    { n: 2, ini: addMonths(ini, 12), fim: fimDoMes(ini, 24), meta: 'Concluir 100% do PDI (ENAP)' },
    { n: 3, ini: addMonths(ini, 24), fim: fimDoMes(ini, 32), meta: 'Concluir o Programa de Recepção de Docentes (Curso de Atualização Didático-Pedagógica)' }
  ];
  const fim = fimDoMes(ini, 36);
  const t = today();
  const mes = Math.min(36, Math.max(1, (t.getFullYear() - ini.getFullYear()) * 12 + t.getMonth() - ini.getMonth() + (t.getDate() >= ini.getDate() ? 1 : 0)));
  const atual = ciclos.find(c => t >= c.ini && t <= c.fim);
  const marcos = [];
  for (const c of ciclos) {
    marcos.push({ data: isoDay(addDias(c.fim, -30)), txt: `Chefia lança a avaliação do ${c.n}º ciclo no AvaliaGov (prazo)` });
    marcos.push({ data: isoDay(c.fim), txt: `Fim do ${c.n}º ciclo. ${c.meta}` });
  }
  marcos.push({ data: isoDay(fim), txt: 'Fim do estágio probatório: homologação e portaria de estabilidade' });
  return { ini, ciclos, fim, mes, atual, marcos, pct: Math.round(Math.min(36, mes) / 36 * 100) };
}

/* Agenda: tudo que tem data, de todas as seções */
function eventosAgenda(iniIso, fimIso) {
  const ev = [];
  const dentro = s => s && s >= iniIso && s <= fimIso;
  const espalha = (ini, fim, base) => {
    if (!ini) return;
    if (!fim || fim <= ini) { if (dentro(ini)) ev.push(Object.assign({ data: ini }, base)); return; }
    let d = parseDate(ini); const f = parseDate(fim); let k = 0;
    while (d <= f && k < 62) { const s = isoDay(d); if (dentro(s)) ev.push(Object.assign({ data: s, multi: true }, base)); d = addDias(d, 1); k++; }
  };
  for (const c of live('compromissos')) espalha(c.data, c.dataFim, { txt: c.titulo, hora: c.hora, horaFim: c.horaFim, local: c.local, cls: 'evc', col: 'compromissos', id: c.id, feito: !!c.feito, tipo: c.tipo || 'Compromisso' });
  for (const a of live('atividades')) {
    const longa = a.emAndamento || (a.dataFim && (parseDate(a.dataFim) - parseDate(a.data)) / 86400000 > 10);
    if (longa) { if (dentro(a.data)) ev.push({ data: a.data, txt: 'Início: ' + a.descricao, cls: eixoClass(a.eixo), col: 'atividades', id: a.id, tipo: a.eixo }); }
    else espalha(a.data, a.dataFim, { txt: a.descricao, cls: eixoClass(a.eixo), col: 'atividades', id: a.id, tipo: a.eixo });
  }
  for (const o of live('orientandos')) {
    if (o.situacao !== 'Ativo') continue;
    if (dentro(o.prazoMarco)) ev.push({ data: o.prazoMarco, txt: `${o.nome}: ${o.proximoMarco || 'próximo marco'}`, cls: 'ex5', col: 'orientandos', id: o.id, tipo: 'Orientação' });
    if (dentro(o.prazoDefesa) && o.prazoDefesa !== o.prazoMarco) ev.push({ data: o.prazoDefesa, txt: `${o.nome}: prazo de defesa`, cls: 'ex5', col: 'orientandos', id: o.id, tipo: 'Orientação' });
  }
  for (const m of live('metas')) if (m.situacao !== 'Concluída' && dentro(m.prazo)) ev.push({ data: m.prazo, txt: 'Meta: ' + m.meta, cls: 'ex7', col: 'metas', id: m.id, tipo: 'Meta' });
  for (const c of live('cursos')) if (c.situacao !== 'Concluído' && dentro(c.prazo)) ev.push({ data: c.prazo, txt: 'Prazo do curso: ' + c.nome, cls: 'evcur', col: 'cursos', id: c.id, tipo: 'Curso' });
  for (const m of probatorio().marcos) if (dentro(m.data)) ev.push({ data: m.data, txt: m.txt, cls: 'evprob', col: '', id: '', tipo: 'Estágio probatório' });
  ev.push(...eventosExtras(iniIso, fimIso));
  return ev.sort((a, b) => a.data.localeCompare(b.data) || (a.hora || '99').localeCompare(b.hora || '99'));
}

function linkGoogleAgenda(e) {
  const d = e.data.replace(/-/g, '');
  let datas;
  if (e.hora) {
    const h = e.hora.replace(':', '') + '00';
    const hf = (e.horaFim || '').replace(':', '');
    const fimH = hf ? hf + '00' : String(Math.min(23, Number(e.hora.slice(0, 2)) + 1)).padStart(2, '0') + e.hora.slice(3, 5) + '00';
    datas = `${d}T${h}/${d}T${fimH}`;
  } else datas = `${d}/${isoDay(addDias(parseDate(e.data), 1)).replace(/-/g, '')}`;
  const p = new URLSearchParams({ action: 'TEMPLATE', text: e.txt, dates: datas, ctz: 'America/Recife' });
  if (e.local) p.set('location', e.local);
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}

let agendaMes = null, agendaSel = null;
function itemEv(e, comData) {
  return `<li class="ev ${e.feito ? 'feito' : ''}">
      <span class="ev-cor ${e.cls}" aria-hidden="true"></span>
      <div class="ev-txt">
        <span class="ev-meta">${comData ? esc(rotuloDia(e.data)) + ' · ' : ''}${e.hora ? esc(e.hora) + (e.horaFim ? '–' + esc(e.horaFim) : '') + ' · ' : ''}${esc(e.tipo || '')}</span>
        <span class="ev-tit">${esc(e.txt)}</span>
        ${e.local ? `<span class="ev-meta">${esc(e.local)}</span>` : ''}
        <span class="ev-acoes">
          ${e.col ? `<button type="button" class="btn small ghost" data-act="editar" data-col="${e.col}" data-id="${esc(e.id)}">Abrir</button>` : '<a class="btn small ghost" href="#cursos">Ver probatório</a>'}
          ${e.col === 'compromissos' && !e.feito ? `<button type="button" class="btn small ghost" data-act="compFeito" data-col="compromissos" data-id="${esc(e.id)}">Feito</button>` : ''}
          <a class="btn small ghost" href="${esc(linkGoogleAgenda(e))}" target="_blank" rel="noopener">Pôr no Google Agenda</a>
        </span>
      </div></li>`;
}
function prepAgenda() {
  if (!agendaMes) { const t = today(); agendaMes = new Date(t.getFullYear(), t.getMonth(), 1); }
  if (!agendaSel) agendaSel = isoDay(today());
}
// Calendário do mês + lista do dia escolhido. Usado na tela Hoje e na Agenda.
function calendarioHTML() {
  prepAgenda();
  const y = agendaMes.getFullYear(), m = agendaMes.getMonth();
  const primeiro = new Date(y, m, 1), ultimo = new Date(y, m + 1, 0);
  const ev = eventosAgenda(isoDay(primeiro), isoDay(ultimo));
  const porDia = {};
  for (const e of ev) (porDia[e.data] = porDia[e.data] || []).push(e);
  const hojeIso = isoDay(today());
  let cells = '';
  for (let i = 0; i < primeiro.getDay(); i++) cells += '<span class="cal-vazio" aria-hidden="true"></span>';
  for (let d = 1; d <= ultimo.getDate(); d++) {
    const iso = isoDay(new Date(y, m, d));
    const es = porDia[iso] || [];
    const pontos = es.slice(0, 3).map(e => `<span class="dot ${e.cls}${e.feito ? ' feito' : ''}"></span>`).join('') + (es.length > 3 ? `<span class="mais-n">+${es.length - 3}</span>` : '');
    cells += `<button type="button" class="cal-dia${iso === hojeIso ? ' hoje' : ''}${iso === agendaSel ? ' sel' : ''}${es.length ? ' tem' : ''}" data-act="diaAgenda" data-d="${iso}" aria-label="${d}${es.length ? ', ' + es.length + ' compromisso' + (es.length > 1 ? 's' : '') : ''}" aria-pressed="${iso === agendaSel}"><span class="n">${d}</span><span class="pontos">${pontos}</span></button>`;
  }
  const selDentro = agendaSel >= isoDay(primeiro) && agendaSel <= isoDay(ultimo);
  const doDia = selDentro ? (porDia[agendaSel] || []) : eventosAgenda(agendaSel, agendaSel);
  const selD = parseDate(agendaSel);
  const nomeDia = agendaSel === hojeIso ? 'Hoje, ' + selD.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }) : selD.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase());
  return `
  <section class="cal panel">
    <div class="cal-topo">
      <button type="button" class="btn ghost cal-nav" data-act="mesAgenda" data-n="-1" aria-label="Mês anterior">‹</button>
      <h2>${esc(agendaMes.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase()))}</h2>
      <button type="button" class="btn ghost cal-nav" data-act="mesAgenda" data-n="1" aria-label="Próximo mês">›</button>
    </div>
    <div class="cal-semana" aria-hidden="true"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div>
    <div class="cal-grade">${cells}</div>
    <div class="cal-rodape">${agendaSel !== hojeIso || !selDentro ? '<button type="button" class="btn small ghost" data-act="mesAgenda" data-n="0">Voltar para hoje</button>' : '<span></span>'}
      <span class="legenda"><span class="dot evc"></span>Compromisso <span class="dot evaula"></span>Aula <span class="dot evedital"></span>Edital <span class="dot evprob"></span>Probatório <span class="dot evfunc"></span>Funcional</span></div>
  </section>
  <section class="bloco dia-bloco">
    <h2 class="bloco-titulo">${esc(nomeDia)}</h2>
    ${doDia.length ? `<ul class="evs">${doDia.map(e => itemEv(e, false)).join('')}</ul>` : '<p class="small muted">Nada neste dia.</p>'}
    <button type="button" class="btn ghost" data-act="novoCompromisso">Novo compromisso neste dia</button>
  </section>`;
}
function vAgenda() {
  const hojeIso = isoDay(today());
  const proximos = eventosAgenda(hojeIso, isoDay(addDias(today(), 30))).filter(e => !e.feito);
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Agenda</h1><p>Tudo o que tem data no app, num mês só. Toque num dia.</p></div>
  ${calendarioHTML()}
  <details class="bloco arquivo" ${proximos.length && proximos.length <= 8 ? 'open' : ''}>
    <summary><span class="bloco-titulo">Próximos 30 dias (${proximos.length})</span></summary>
    ${proximos.length ? `<ul class="evs">${proximos.map(e => itemEv(e, true)).join('')}</ul>` : '<p class="small muted">Nada nos próximos 30 dias.</p>'}
  </details>`;
}

/* Cursos e estágio probatório */
function progressoCurso(c) {
  const ch = Number(c.cargaHoraria) || 0, feitas = Number(c.horasFeitas) || 0;
  if (c.situacao === 'Concluído') return 100;
  return ch ? Math.min(100, Math.round(feitas / ch * 100)) : null;
}
function cardCurso(c) {
  const p = progressoCurso(c);
  const d = daysUntil(c.prazo);
  const vencido = c.situacao !== 'Concluído' && d !== null && d < 0;
  return `<details class="card curso">
    <summary>
      <span class="title">${esc(c.nome)}</span>
      <span class="sub">${esc([c.plataforma, c.cargaHoraria ? c.cargaHoraria + ' h' : ''].filter(Boolean).join(' · '))}</span>
      ${p !== null && c.situacao !== 'Concluído' ? `<span class="prog" role="img" aria-label="${p}% feito"><span style="width:${p}%"></span></span>` : ''}
      <span class="tags">${tagStatus(c.situacao)}${c.obrigatorio ? '<span class="tag info">Probatório</span>' : ''}${c.prazo && c.situacao !== 'Concluído' ? `<span class="tag ${vencido ? 'crit' : d <= 60 ? 'warn' : 'plain'}">Prazo: ${esc(fmtDate(c.prazo))}</span>` : ''}${c.situacao === 'Concluído' && c.certificadoStatus === 'Pendente' ? '<span class="tag warn">Sem certificado</span>' : ''}</span>
    </summary>
    <div class="card-body">
      ${c.horasFeitas && c.cargaHoraria && c.situacao !== 'Concluído' ? `<p class="small"><strong>Feito:</strong> ${esc(c.horasFeitas)} de ${esc(c.cargaHoraria)} h</p>` : ''}
      ${c.inicio ? `<p class="small"><strong>Início:</strong> ${esc(fmtDate(c.inicio))}${c.conclusao ? ' · <strong>Conclusão:</strong> ' + esc(fmtDate(c.conclusao)) : ''}</p>` : ''}
      ${c.obs ? `<p class="small muted">${esc(c.obs)}</p>` : ''}
      <div class="actions">
        ${c.situacao !== 'Concluído' ? `<button class="btn small primary" type="button" data-act="concluirCurso" data-col="cursos" data-id="${esc(c.id)}">Marcar como concluído</button>` : ''}
        ${c.situacao === 'A fazer' ? `<button class="btn small" type="button" data-act="comecarCurso" data-col="cursos" data-id="${esc(c.id)}">Comecei</button>` : ''}
        ${c.situacao === 'Concluído' && c.certificadoStatus !== 'Arquivado' ? `<button class="btn small primary" type="button" data-act="anexarCert" data-id="${esc(c.id)}">Anexar certificado</button>` : ''}
        ${c.certificadoLink ? `<a class="btn small" href="${esc(c.certificadoLink)}" target="_blank" rel="noopener">Ver certificado</a>` : ''}
        ${c.link ? `<a class="btn small" href="${esc(c.link)}" target="_blank" rel="noopener">Abrir curso</a>` : ''}
        ${c.situacao === 'Concluído' && !c.lattes ? `<button class="btn small" type="button" data-act="lattesAbrir" data-col="cursos" data-id="${esc(c.id)}">Dados para o Lattes</button>` : ''}
        <button class="btn small ghost" type="button" data-act="editar" data-col="cursos" data-id="${esc(c.id)}">Editar</button>
        <button class="btn small ghost danger" type="button" data-act="apagar" data-col="cursos" data-id="${esc(c.id)}">Excluir</button>
      </div>
    </div>
  </details>`;
}
function vCursos() {
  const pb = probatorio();
  const ordem = (a, b) => ['Em andamento', 'A fazer', 'Concluído'].indexOf(a.situacao) - ['Em andamento', 'A fazer', 'Concluído'].indexOf(b.situacao) || (a.prazo || '9999').localeCompare(b.prazo || '9999');
  const todos = live('cursos').sort(ordem);
  const abertos = todos.filter(c => c.situacao !== 'Concluído');
  const obrig = abertos.filter(c => c.obrigatorio), outros = abertos.filter(c => !c.obrigatorio);
  const feitos = todos.filter(c => c.situacao === 'Concluído');
  const hoje = isoDay(today());
  const prox = pb.marcos.filter(m => m.data >= hoje).slice(0, 3);
  const seg = pb.ciclos.map(c => `<span class="seg ${pb.atual && pb.atual.n === c.n ? 'atual' : today() > c.fim ? 'passou' : ''}" style="flex:${c.n === 3 ? 8 : 12}"><span>${c.n}º ciclo</span></span>`).join('') + `<span class="seg homol ${today() > pb.ciclos[2].fim ? 'atual' : ''}" style="flex:4"><span>Homol.</span></span>`;
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Cursos e probatório</h1><p>Os cursos que o estágio probatório exige e os que você faz por conta própria.</p></div>
  <section class="panel prob">
    <span class="eyebrow">Estágio probatório</span>
    <h2>${pb.atual ? `Você está no ${pb.atual.n}º ciclo` : today() > pb.fim ? 'Período concluído' : 'Homologação'} · mês ${pb.mes} de 36</h2>
    <div class="trilho-prob" aria-hidden="true">${seg}<span class="agulha" style="left:${pb.pct}%"></span></div>
    <p class="small muted">Exercício desde ${esc(fmtDate(isoDay(pb.ini)))}. Estabilidade prevista para ${esc(fmtDate(isoDay(pb.fim)))}. Aprovação exige média de 80 pontos nos três ciclos e o certificado do PDI.</p>
    ${prox.length ? `<ol class="marcos">${prox.map(m => `<li><span class="mdata">${esc(fmtDate(m.data))}</span><span>${esc(m.txt)}</span><span class="small muted">${esc(quando(m.data))}</span></li>`).join('')}</ol>` : ''}
    <button type="button" class="btn small ghost" data-act="editarExercicio">Corrigir data de início do exercício</button>
  </section>
  <section class="bloco">
    <h2 class="bloco-titulo">Exigidos no probatório</h2>
    <div class="list">${obrig.map(cardCurso).join('') || '<p class="small muted">Nenhum curso obrigatório em aberto.</p>'}</div>
  </section>
  ${outros.length ? `<section class="bloco"><h2 class="bloco-titulo">Outros cursos</h2><div class="list">${outros.map(cardCurso).join('')}</div></section>` : ''}
  ${feitos.length ? `<details class="arquivo"><summary>Concluídos (${feitos.length})</summary><div class="list">${feitos.map(cardCurso).join('')}</div></details>` : ''}
  <button type="button" class="btn primary big" data-act="novo">Adicionar curso</button>`;
}

/* Materiais didáticos por disciplina */
let discAtual = null, discTipo = '';
const TIPOS_MATERIAL = ['Plano de ensino', 'Aula ou slides', 'Roteiro de atividade', 'Texto de apoio', 'Avaliação', 'Ficha ou formulário', 'Vídeo ou link', 'Outro'];
function corDisc(d) { return [...(d.nome || '')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 6, 3); }
function vMateriais() {
  const ord = (a, b) => (a.nivel || '').localeCompare(b.nivel || '') || (a.nome || '').localeCompare(b.nome || '', 'pt-BR');
  const ds = live('disciplinas').sort(ord);
  const ativas = ds.filter(d => d.situacao !== 'Encerrada'), enc = ds.filter(d => d.situacao === 'Encerrada');
  const mats = live('materiais');
  const tile = d => { const n = mats.filter(m => m.disciplinaId === d.id).length; return `<a class="disc c${corDisc(d)}" href="#disciplina/${esc(d.id)}"><span class="disc-nivel">${esc(d.nivel || '')}</span><span class="disc-nome">${esc(d.nome)}</span><span class="disc-sub">${esc([d.semestre, d.curso].filter(Boolean).join(' · '))}</span><span class="disc-n">${n} ${n === 1 ? 'material' : 'materiais'}</span></a>`; };
  const soltos = mats.filter(m => !ds.some(d => d.id === m.disciplinaId));
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Materiais didáticos</h1><p>Uma página por disciplina. Toque numa para ver e guardar os materiais.</p></div>
  ${horarioSemanaHTML()}
  <div class="discs">${ativas.map(tile).join('') || '<div class="empty">Nenhuma disciplina ainda.</div>'}</div>
  <button type="button" class="btn big" data-act="novaDisciplina">Adicionar disciplina</button>
  ${enc.length ? `<details class="arquivo"><summary>Disciplinas encerradas (${enc.length})</summary><div class="discs">${enc.map(tile).join('')}</div></details>` : ''}
  ${soltos.length ? `<section class="bloco"><h2 class="bloco-titulo">Sem disciplina</h2><div class="list">${soltos.map(cardMaterial).join('')}</div></section>` : ''}`;
}
function cardMaterial(m) {
  return `<details class="card material">
    <summary><span class="title">${esc(m.titulo)}</span><span class="sub">${esc([m.semestre, m.autoria].filter(Boolean).join(' · '))}</span><span class="tags">${m.tipo ? `<span class="tag plain">${esc(m.tipo)}</span>` : ''}${m.link ? '' : '<span class="tag warn">Sem arquivo</span>'}</span></summary>
    <div class="card-body">${m.obs ? `<p class="small muted">${esc(m.obs)}</p>` : ''}
      <div class="actions">
        ${m.link ? `<a class="btn small primary" href="${esc(m.link)}" target="_blank" rel="noopener">Abrir</a>` : `<button class="btn small primary" type="button" data-act="anexarMaterial" data-id="${esc(m.id)}">Enviar arquivo</button>`}
        <button class="btn small ghost" type="button" data-act="editar" data-col="materiais" data-id="${esc(m.id)}">Editar</button>
        <button class="btn small ghost danger" type="button" data-act="apagar" data-col="materiais" data-id="${esc(m.id)}">Excluir</button>
      </div></div>
  </details>`;
}
function vDisciplina() {
  const d = live('disciplinas').find(x => x.id === discAtual);
  if (!d) return `<div class="view-head"><a class="small" href="#materiais">‹ Materiais</a><h1 class="titulo-secao">Disciplina não encontrada</h1></div>`;
  let ms = live('materiais').filter(m => m.disciplinaId === d.id).sort((a, b) => TIPOS_MATERIAL.indexOf(a.tipo) - TIPOS_MATERIAL.indexOf(b.tipo) || (b.semestre || '').localeCompare(a.semestre || '') || (a.titulo || '').localeCompare(b.titulo || '', 'pt-BR'));
  const tipos = TIPOS_MATERIAL.filter(t => ms.some(m => m.tipo === t));
  if (discTipo && !tipos.includes(discTipo)) discTipo = '';
  const vis = discTipo ? ms.filter(m => m.tipo === discTipo) : ms;
  return `
  <div class="view-head"><a class="small" href="#materiais">‹ Materiais</a><h1 class="titulo-secao">${esc(d.nome)}</h1><p>${esc([d.nivel, d.curso, d.semestre ? 'Semestre ' + d.semestre : '', d.cargaHoraria ? d.cargaHoraria + ' h' : ''].filter(Boolean).join(' · '))}</p></div>
  ${d.aulas ? `<p class="small"><strong>Aulas:</strong> ${esc(d.aulas)}${d.sala ? ' · Sala ' + esc(d.sala) : ''}${d.inicioSemestre ? ` · ${esc(fmtDate(d.inicioSemestre))} a ${esc(fmtDate(d.fimSemestre))}` : ' · <span class="muted">informe início e fim das aulas para entrarem na agenda</span>'}</p>` : ''}
  <div class="stack-h">
    <button type="button" class="btn primary" data-act="enviarMaterial">Enviar arquivo</button>
    <button type="button" class="btn" data-act="novo">Guardar um link</button>
    ${d.pasta ? `<a class="btn ghost" href="${esc(d.pasta)}" target="_blank" rel="noopener">Pasta no Drive</a>` : ''}
    <button type="button" class="btn ghost" data-act="editar" data-col="disciplinas" data-id="${esc(d.id)}">Editar disciplina</button>
  </div>
  ${tipos.length > 1 ? `<div class="chips scroll"><button type="button" class="chip-btn" data-act="tipoMat" data-t="" aria-pressed="${!discTipo}">Todos (${ms.length})</button>${tipos.map(t => `<button type="button" class="chip-btn" data-act="tipoMat" data-t="${esc(t)}" aria-pressed="${discTipo === t}">${esc(t)}</button>`).join('')}</div>` : ''}
  <div class="list">${vis.map(cardMaterial).join('') || '<div class="empty">Nenhum material ainda. Use "Enviar arquivo" para mandar algo do aparelho direto para o Drive.</div>'}</div>
  ${d.obs ? `<p class="small muted">${esc(d.obs)}</p>` : ''}`;
}

/* Envio de arquivos para cursos e materiais */
async function ensureSubfolder(parentId, name) {
  const k = parentId + '/' + name;
  if (L.folders[k]) return L.folders[k];
  const f = await findOne(`name='${qEsc(name)}' and '${parentId}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
  L.folders[k] = f ? f.id : (await createFolder(name, parentId)).id;
  await saveLocal();
  return L.folders[k];
}
function nomeArquivo(base, file) {
  const ext = (file.name.match(/\.[a-z0-9]+$/i) || [''])[0];
  return String(base).slice(0, 90).replace(/[\\/:*?"<>|]/g, '-').trim() + ext;
}
async function enviarArquivoGenerico(ctx, file) {
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) { toast('Arquivo acima de 25 MB. Reduza e tente de novo.'); return; }
  toast('Enviando arquivo...', 10000);
  try {
    if (ctx.col === 'cursos') {
      const c = S.cursos.find(r => r.id === ctx.id); if (!c) return;
      const folder = await ensureFolder(PASTA_CURSOS);
      const r = await multipartUpload({ name: nomeArquivo(`Certificado ${c.nome}`, file), parents: [folder] }, file, file.type || 'application/octet-stream');
      upsert('cursos', Object.assign({}, c, { certificadoStatus: 'Arquivado', certificadoId: r.id, certificadoLink: r.webViewLink || '' }));
      await commit('Certificado salvo em "' + PASTA_CURSOS + '".');
    } else {
      const m = ctx.id ? S.materiais.find(r => r.id === ctx.id) : null;
      const discId = m ? m.disciplinaId : ctx.disciplinaId;
      const d = live('disciplinas').find(x => x.id === discId);
      const raiz = await ensureFolder(PASTA_MATERIAIS);
      const folder = d ? await ensureSubfolder(raiz, d.nome) : raiz;
      const titulo = m ? m.titulo : file.name.replace(/\.[a-z0-9]+$/i, '');
      const r = await multipartUpload({ name: nomeArquivo(titulo, file), parents: [folder] }, file, file.type || 'application/octet-stream');
      const rec = m ? Object.assign({}, m) : { id: uid(), criado: now(), titulo, disciplinaId: discId || '', tipo: '', semestre: d && d.semestre || '' };
      Object.assign(rec, { link: r.webViewLink || '', arquivoId: r.id });
      upsert('materiais', rec);
      await commit();
      toast('Arquivo salvo no Drive' + (d ? ' em "' + d.nome + '"' : '') + '.', 7000, m ? null : { label: 'Dar nome e tipo', fn: () => openForm('materiais', rec.id) });
    }
    festa();
  } catch (e) {
    if (e.status === 404) { L.folders = {}; await saveLocal(); }
    toast(e.status === 401 ? 'A sessão do Google expirou. Tente de novo.' : 'O envio falhou. Tente de novo. (' + String(e.message).slice(0, 60) + ')', 5000);
  }
}

/* ---------- Leitura de print ou PDF (no próprio aparelho) ---------- */
// Nada sai do aparelho nesta etapa: o texto é lido aqui (PDF com texto, ou reconhecimento de imagem) e vira sugestão de preenchimento.
const CDN = 'https://cdn.jsdelivr.net/npm/';
const LIB_TESS = CDN + 'tesseract.js@7.0.0/dist/';
const LIB_TESS_CORE = CDN + 'tesseract.js-core@7.0.0';
const LIB_TESS_POR = CDN + '@tesseract.js-data/por@1.0.0/4.0.0_best_int';
const LIB_PDF = CDN + 'pdfjs-dist@4.10.38/build/';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function carregarScript(src) {
  return new Promise((res, rej) => {
    if ([...document.scripts].some(s => s.src === src)) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Não consegui baixar o leitor. Confira a internet.'));
    document.head.appendChild(s);
  });
}
let tessWorker = null;
async function ocr(imagem, aviso) {
  await carregarScript(LIB_TESS + 'tesseract.min.js');
  if (!tessWorker) {
    aviso('Preparando o leitor de imagem (só na primeira vez)...');
    tessWorker = await Tesseract.createWorker('por', 1, {
      workerPath: LIB_TESS + 'worker.min.js', corePath: LIB_TESS_CORE, langPath: LIB_TESS_POR,
      logger: m => { if (m.status === 'recognizing text') aviso('Lendo a imagem... ' + Math.round(m.progress * 100) + '%'); }
    });
  }
  const r = await tessWorker.recognize(imagem);
  return r.data.text || '';
}
async function textoDoPDF(file, aviso) {
  const pdfjs = await import(LIB_PDF + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = LIB_PDF + 'pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let txt = '';
  for (let i = 1; i <= Math.min(doc.numPages, 4); i++) {
    const pg = await doc.getPage(i);
    const c = await pg.getTextContent();
    let linha = '';
    for (const it of c.items) { linha += it.str + (it.hasEOL ? '\n' : ' '); }
    txt += linha + '\n';
  }
  if (txt.replace(/\s/g, '').length > 60) return txt;
  // PDF escaneado: desenha a primeira página e lê como imagem
  aviso('O PDF é uma imagem. Lendo...');
  const pg = await doc.getPage(1);
  const vp = pg.getViewport({ scale: 2.2 });
  const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
  await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  return ocr(cv, aviso);
}

function datasNoTexto(t) {
  const out = [];
  const re1 = /\b(\d{1,2})\s*[\/.]\s*(\d{1,2})\s*[\/.]\s*(\d{4})\b/g;
  const re2 = new RegExp('\\b(\\d{1,2})[º°]?\\s+de\\s+(' + MESES.join('|') + ')\\s+de\\s+(\\d{4})', 'gi');
  let m;
  while ((m = re1.exec(t))) { const d = +m[1], mo = +m[2], y = +m[3]; if (d <= 31 && mo >= 1 && mo <= 12 && y > 1990 && y < 2100) out.push({ iso: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, pos: m.index }); }
  while ((m = re2.exec(t))) { const mo = MESES.indexOf(m[2].toLowerCase()) + 1; out.push({ iso: `${m[3]}-${String(mo).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`, pos: m.index }); }
  return out.sort((a, b) => a.pos - b.pos);
}
const NOME = "[A-ZÁÂÃÉÊÍÓÔÕÚÇ][a-záâãéêíóôõúç'A-ZÁÂÃÉÊÍÓÔÕÚÇ]+(?:\\s+(?:d[aeo]s?|[A-ZÁÂÃÉÊÍÓÔÕÚÇ][a-záâãéêíóôõúç'A-ZÁÂÃÉÊÍÓÔÕÚÇ]+)){1,7}";
function limpaNome(n) { return n.replace(/\s+(d[aeo]s?)$/i, '').trim(); }
function titulo(s) { return s.toLowerCase().replace(/(^|\s)(\S)/g, (a, b, c) => b + c.toUpperCase()).replace(/\s(D[aeo]s?|E)\s/g, x => x.toLowerCase()); }

function extrairDoTexto(bruto) {
  const t = bruto.replace(/[ \t]+/g, ' ').replace(/\r/g, '');
  const u = t.replace(/\n/g, ' ');
  const low = u.toLowerCase();
  const r = { eixo: '', categoria: '', candidato: '', tituloTrabalho: '', local: '', data: '', cargaHoraria: '', papel: '', membros: '' };
  const avisos = [];
  const tem = re => re.test(low);
  // Tipo
  const nivel = tem(/doutorado|\btese\b/) ? 'doutorado' : tem(/mestrado|dissertação|dissertacao/) ? 'mestrado' : tem(/trabalho de conclusão|\btcc\b|monografia/) ? 'tcc' : '';
  let curso = false;
  if (tem(/qualifica[çc][ãa]o/) && tem(/banca|comiss[ãa]o|examina/)) { r.eixo = 'Bancas e pareceres'; r.categoria = 'Banca de qualificação'; }
  else if (tem(/banca|comiss[ãa]o examinadora|defesa|ata de/) && nivel) { r.eixo = 'Bancas e pareceres'; r.categoria = { doutorado: 'Banca de doutorado', mestrado: 'Banca de mestrado', tcc: 'Banca de TCC' }[nivel]; }
  else if (tem(/banca/) && tem(/concurso|sele[çc][ãa]o/)) { r.eixo = 'Bancas e pareceres'; r.categoria = 'Banca de concurso'; }
  else if (tem(/parecer|parecerista|ad hoc|avaliador/)) { r.eixo = 'Bancas e pareceres'; r.categoria = tem(/extens[ãa]o/) ? 'Parecer de extensão' : tem(/revista|peri[óo]dico|artigo|manuscrito/) ? 'Parecer para periódico' : 'Parecer de projeto'; }
  else if (tem(/comiss[ãa]o cient[íi]fica|comit[êe] cient[íi]fico/)) { r.eixo = 'Palestras e eventos'; r.categoria = 'Comissão científica de evento'; }
  else if (tem(/mesa[- ]redonda/)) { r.eixo = 'Palestras e eventos'; r.categoria = 'Mesa-redonda'; }
  else if (tem(/minicurso/) && tem(/ministr/)) { r.eixo = 'Palestras e eventos'; r.categoria = 'Minicurso ministrado'; }
  else if (tem(/oficina/) && tem(/ministr|facilit/)) { r.eixo = 'Palestras e eventos'; r.categoria = 'Oficina ministrada'; }
  else if (tem(/palestra|palestrante|conferencista|proferiu/)) { r.eixo = 'Palestras e eventos'; r.categoria = 'Palestra proferida'; }
  else if (tem(/apresent(ou|a[çc][ãa]o)|comunica[çc][ãa]o oral|p[ôo]ster|resumo/) && tem(/trabalho|evento|congresso|encontro|semin[áa]rio/)) { r.eixo = 'Palestras e eventos'; r.categoria = 'Apresentação de trabalho'; }
  else if (tem(/portaria/)) { if (tem(/comiss[ãa]o|design/)) { r.eixo = 'Gestão'; r.categoria = 'Portaria de designação'; } else { r.eixo = 'Funcional'; r.categoria = 'Portaria'; } }
  else if (tem(/certific/) && tem(/curso|capacita[çc][ãa]o|trilha/) && tem(/conclu|carga hor|participou|realizou/)) { curso = true; }
  else if (tem(/participou|participa[çc][ãa]o|ouvinte/) && tem(/evento|congresso|encontro|semin[áa]rio|simp[óo]sio|jornada/)) { r.eixo = 'Palestras e eventos'; r.categoria = 'Participação em evento'; }
  // Pessoa avaliada
  const reCand = new RegExp('(?:discente|candidat[oa]|mestrand[oa]|doutorand[oa]|alun[oa]|estudante|graduand[oa]|licenciand[oa]|defesa(?: p[úu]blica)?(?: d[ae])?(?: (?:disserta[çc][ãa]o|tese|trabalho)(?: de [a-zç]+)?)?(?: d[eoa])?)\\s*[:\\-–]?\\s*(' + NOME + ')');
  let m = u.match(reCand);
  if (m) r.candidato = limpaNome(m[1]);
  if (r.candidato && /^[A-ZÁÂÃÉÊÍÓÔÕÚÇ\s]+$/.test(r.candidato)) r.candidato = titulo(r.candidato);
  // Título
  m = u.match(/[“"«]([^”"»]{15,300})[”"»]/) || u.match(/(?:intitulad[oa]|cujo t[íi]tulo [ée]|t[íi]tulo(?: do trabalho)?\s*:)\s*[“"]?([^”"\n]{15,300}?)[”"]?(?:[,.;]\s|\s(?:realizad|sob |no dia|em \d|apresentad|orientad))/i);
  if (m) r.tituloTrabalho = m[1].trim().replace(/\s+/g, ' ');
  // Onde
  const prog = t.match(/Programa de P[óo]s[- ]Gradua[çc][ãa]o (?:em|de) [^,.;:()\n]{3,90}/i);
  const sigla = u.match(/\b(PPG[A-Z]{2,8}|PROF[A-Za-z]{3,8}|UFRPE|UFPE|UPE|UFPB|UFRN|UFC|UFBA|UEFS|UFAL|UNIVASF|IFPE|IFSERT[ÃA]O|UNICAP|UFAPE)\b/g);
  const univ = t.match(/Universidade (?:Federal|Estadual|Católica|de)[^,.;:()\n]{3,60}/i);
  r.local = [prog ? prog[0].trim() : '', sigla ? [...new Set(sigla)].join('/') : (univ ? univ[0].trim() : '')].filter(Boolean).join(' (') + (prog && (sigla || univ) ? ')' : '');
  if (!r.local) { const ev = u.match(/\b((?:[IVX]+|\d+[ºª]?)\s+(?:Encontro|Congresso|Semin[áa]rio|Simp[óo]sio|Jornada|Semana|ENAS|ERELIC|SEDIAR)[^,.;\n]{0,80})/i); if (ev) r.local = ev[1].trim(); }
  // Data
  const ds = datasNoTexto(t);
  if (ds.length) {
    const tl = t.toLowerCase();
    const perto = ds.find(d => /(realizad[ao]|ocorrid[ao]|no dia|em sess[ãa]o|data d[ae]|data:|aos? \w+ dias?|em)\s*[:\-]?\s*$/.test(tl.slice(Math.max(0, d.pos - 40), d.pos)));
    r.data = (perto || ds[0]).iso;
    const dif = [...new Set(ds.map(d => d.iso))];
    if (dif.length > 1) avisos.push(`O documento tem ${dif.length} datas (${dif.slice(0, 3).map(fmtDate).join(', ')}). Usei ${fmtDate(r.data)}. Confira se é a data da atividade e não a da emissão.`);
  }
  m = low.match(/(\d{1,4})\s*(?:h\b|horas|hrs?\b)/); if (m) r.cargaHoraria = m[1];
  if (tem(/presidente/)) r.papel = 'Presidente da banca';
  else if (tem(/membro externo|examinador externo/)) r.papel = 'Membro externo';
  else if (tem(/membro interno|examinador interno/)) r.papel = 'Membro interno';
  else if (tem(/orientador/) && r.categoria.startsWith('Banca')) r.papel = 'Orientador';
  // Outros membros (nomes com Prof./Dr.), sem o próprio usuário
  const meu = ((S.config && S.config.nome) || '').toLowerCase();
  const membros = [...u.matchAll(new RegExp('Prof(?:\\.|essor|essora)?[ªa]?\\.?\\s*(?:Dr[ªa]?\\.?\\s*)?(' + NOME + ')', 'g'))].map(x => limpaNome(x[1]))
    .filter(n => !/jos[ée] ant[ôo]nio/i.test(n) && (!meu || !n.toLowerCase().startsWith(meu)) && n !== r.candidato);
  r.membros = [...new Set(membros)].slice(0, 4).join('; ');
  // Descrição pronta
  const base = r.categoria || (curso ? 'Curso' : '');
  r.descricao = base && r.candidato ? `${base} de ${r.candidato}${r.tituloTrabalho ? ': "' + r.tituloTrabalho + '"' : ''}` :
    base ? `${base}${r.tituloTrabalho ? ': "' + r.tituloTrabalho + '"' : r.local ? ' · ' + r.local : ''}` :
    (t.split('\n').map(x => x.trim()).find(x => x.length > 25 && !/^(certificado|declara[çc][ãa]o|ata)$/i.test(x)) || '').slice(0, 160);
  // Certificado de curso feito por você
  let cursoSug = null;
  if (curso) {
    const nomeC = (u.match(/curso (?:de |intitulado |denominado )?[“"]?([^”".,;\n]{6,120})/i) || [])[1] || '';
    cursoSug = { nome: (r.tituloTrabalho || nomeC).trim(), plataforma: /enap|escola virtual/i.test(u) ? 'Escola Virtual de Governo (ENAP)' : (sigla ? [...new Set(sigla)][0] : ''), cargaHoraria: r.cargaHoraria, conclusao: r.data, situacao: 'Concluído' };
  }
  return { campos: r, avisos, curso: cursoSug, texto: t };
}

// Perguntas para o que faltou: só o que é necessário para o registro e o Lattes
function perguntasFaltantes(c) {
  const q = [];
  if (!c.descricao) q.push(['descricao', 'O que foi a atividade?']);
  if (!c.eixo) q.push(['eixo', 'Em que eixo entra?']);
  if (!c.data) q.push(['data', 'Em que data aconteceu?']);
  if (c.categoria && c.categoria.startsWith('Banca')) {
    if (!c.candidato) q.push(['candidato', 'Quem foi avaliado?']);
    if (!c.tituloTrabalho && c.categoria !== 'Banca de concurso') q.push(['tituloTrabalho', 'Qual o título do trabalho?']);
    if (!c.local) q.push(['local', 'Em que programa ou curso?']);
    if (!c.papel) q.push(['papel', 'Qual foi o seu papel na banca?']);
  } else if (c.eixo === 'Palestras e eventos' && !c.local) q.push(['local', 'Qual o nome do evento?']);
  return q;
}
function duplicataProvavel(c) {
  if (!c.data) return null;
  const alvo = parseDate(c.data);
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return live('atividades').find(a => {
    const d = parseDate(a.data); if (!d || Math.abs(d - alvo) > 4 * 86400000) return false;
    if (c.candidato && norm(a.descricao + ' ' + (a.candidato || '')).includes(norm(c.candidato).split(' ')[0]) && norm(a.descricao + ' ' + (a.candidato || '')).includes(norm(c.candidato).split(' ').slice(-1)[0])) return true;
    return c.categoria && a.categoria === c.categoria && !c.candidato;
  }) || null;
}

async function lerArquivoNoForm(file) {
  if (!file || !editCtx) return;
  const box = $('#leitura');
  const aviso = msg => { box.hidden = false; box.innerHTML = `<p class="small"><span class="spin" aria-hidden="true"></span> ${esc(msg)}</p>`; };
  editCtx.arquivo = file;
  try {
    aviso('Lendo o arquivo...');
    let txt = '';
    if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) txt = await textoDoPDF(file, aviso);
    else if (/^image\//.test(file.type)) txt = await ocr(file, aviso);
    else throw new Error('Envie uma imagem (print ou foto) ou um PDF.');
    if (txt.replace(/\s/g, '').length < 20) throw new Error('Não encontrei texto legível. Tente um print mais nítido.');
    const ex = extrairDoTexto(txt);
    const c = ex.campos;
    const preenchidos = [];
    const set = (k, v) => {
      if (!v) return;
      if (k === 'eixo') { const r = document.querySelector(`#modalBody input[name="eixo"][value="${CSS.escape(v)}"]`); if (r) { r.checked = true; atualizaCategorias(); preenchidos.push('eixo'); } return; }
      const el = document.getElementById('f_' + k); if (!el) return;
      el.value = v; const w = el.closest('.field'); if (w) w.classList.add('lido'); preenchidos.push(k);
    };
    ['descricao', 'eixo', 'data', 'categoria', 'candidato', 'tituloTrabalho', 'membros', 'local', 'papel', 'cargaHoraria'].forEach(k => set(k, c[k]));
    const mais = document.querySelector('#modalBody details.more'); if (mais) mais.open = true;
    const faltam = perguntasFaltantes(c);
    const dup = duplicataProvavel(c);
    const rot = { descricao: 'o que foi', eixo: 'eixo', data: 'data', categoria: 'tipo', candidato: 'pessoa avaliada', tituloTrabalho: 'título', membros: 'outros membros', local: 'onde', papel: 'seu papel', cargaHoraria: 'horas' };
    box.hidden = false;
    box.innerHTML = `
      ${ex.curso ? `<div class="leitura-alerta"><p><strong>Isto parece um certificado de curso que você fez.</strong> Cursos ficam na página Cursos e probatório.</p><button type="button" class="btn small primary" data-act="leituraCurso">Salvar como curso</button></div>` : ''}
      ${dup ? `<div class="leitura-alerta"><p><strong>Parece que já está registrado:</strong> ${esc(dup.descricao)} (${esc(fmtDate(dup.data))}).</p><div class="stack-h"><button type="button" class="btn small primary" data-act="leituraAnexarEm" data-id="${esc(dup.id)}">Só anexar o arquivo nesse registro</button><button type="button" class="btn small ghost" data-act="leituraIgnorarDup">É outra atividade</button></div></div>` : ''}
      ${preenchidos.length ? `<p class="small"><strong>Preenchi a partir do arquivo:</strong> ${preenchidos.map(k => esc(rot[k] || k)).join(', ')}. Confira os campos marcados.</p>` : '<p class="small">Não consegui identificar os campos. Preencha abaixo; o arquivo será guardado como comprovante.</p>'}
      ${faltam.length ? `<div class="perguntas"><p class="small"><strong>Preciso que você me diga:</strong></p><ul>${faltam.map(([k, p]) => `<li><button type="button" class="pergunta" data-act="irCampo" data-k="${k}">${esc(p)}</button></li>`).join('')}</ul></div>` : ''}
      ${ex.avisos.map(a => `<p class="small muted">${esc(a)}</p>`).join('')}
      <p class="small muted">Ao salvar, o arquivo vira o comprovante e vai para o Drive.</p>`;
    for (const [k] of faltam) { const el = document.getElementById('f_' + k); const w = el ? el.closest('.field') : document.getElementById('f_' + k); if (w) w.classList.add('falta'); }
    editCtx.leitura = ex;
  } catch (e) {
    box.hidden = false;
    box.innerHTML = `<p class="small"><strong>Não consegui ler o arquivo.</strong> ${esc(e.message || '')}</p><p class="small muted">Você ainda pode preencher à mão; o arquivo será guardado como comprovante.</p>`;
  }
}

/* ---------- v3.4: turmas, relatório anual, pós-graduação, editais, convites, vida funcional ---------- */
const PASTA_RELATORIOS = '12 Relatórios anuais';
const DIAS_SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/* Horário das turmas: "Qua 15:00-18:00; Sáb 13:00-14:00 (aula SIGAA)" */
function parseAulas(txt) {
  const out = [];
  for (const parte of String(txt || '').split(/[;\n]+/)) {
    const m = parte.match(/(dom|seg|ter|qua|qui|sex|s[áa]b)[a-zçá-]*\.?\s*(\d{1,2})(?:[:h](\d{2}))?\s*(?:-|–|às|a|até)\s*(\d{1,2})(?:[:h](\d{2}))?/i);
    if (!m) continue;
    const dow = DIAS_SEM.indexOf(m[1].toLowerCase().replace('sab', 'sáb'));
    const obs = (parte.match(/\(([^)]+)\)/) || [])[1] || '';
    out.push({ dow, ini: `${m[2].padStart(2, '0')}:${m[3] || '00'}`, fim: `${m[4].padStart(2, '0')}:${m[5] || '00'}`, obs });
  }
  return out;
}
function eventosAulas(iniIso, fimIso) {
  const ev = [];
  for (const d of live('disciplinas')) {
    if (d.situacao === 'Encerrada' || !d.inicioSemestre || !d.fimSemestre) continue;
    const aulas = parseAulas(d.aulas); if (!aulas.length) continue;
    const a = iniIso > d.inicioSemestre ? iniIso : d.inicioSemestre, b = fimIso < d.fimSemestre ? fimIso : d.fimSemestre;
    if (a > b) continue;
    for (let x = parseDate(a), k = 0; isoDay(x) <= b && k < 200; x = addDias(x, 1), k++) {
      for (const au of aulas) if (au.dow === x.getDay()) ev.push({ data: isoDay(x), hora: au.ini, horaFim: au.fim, txt: 'Aula: ' + d.nome + (au.obs ? ' (' + au.obs + ')' : ''), local: d.sala || '', cls: 'evaula', col: 'disciplinas', id: d.id, tipo: 'Aula' });
    }
  }
  return ev;
}
function horarioSemanaHTML() {
  const linhas = [];
  for (const d of live('disciplinas')) {
    if (d.situacao === 'Encerrada') continue;
    for (const a of parseAulas(d.aulas)) linhas.push({ dow: a.dow, ini: a.ini, fim: a.fim, nome: d.nome, sala: d.sala, obs: a.obs, id: d.id, sem: !d.inicioSemestre });
  }
  if (!linhas.length) return '';
  linhas.sort((a, b) => ((a.dow + 6) % 7) - ((b.dow + 6) % 7) || a.ini.localeCompare(b.ini));
  const nomes = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  return `<section class="bloco"><h2 class="bloco-titulo">Horário da semana</h2><ul class="horario">${linhas.map(l => `<li><a href="#disciplina/${esc(l.id)}"><span class="h-dia">${nomes[l.dow]}</span><span class="h-hora">${esc(l.ini)}–${esc(l.fim)}</span><span class="h-nome">${esc(l.nome)}${l.obs ? ' <span class="muted">(' + esc(l.obs) + ')</span>' : ''}${l.sala ? ' <span class="muted">· ' + esc(l.sala) + '</span>' : ''}</span></a></li>`).join('')}</ul>
    ${linhas.some(l => l.sem) ? '<p class="small muted">Para as aulas aparecerem na agenda, informe o início e o fim do semestre na disciplina.</p>' : ''}</section>`;
}

/* Semestre corrente (jan-jun, jul-dez) */
function semestreDe(d) { const x = d || today(); return x.getMonth() < 6 ? { ini: `${x.getFullYear()}-01-01`, fim: `${x.getFullYear()}-06-30`, nome: x.getFullYear() + '.1' } : { ini: `${x.getFullYear()}-07-01`, fim: `${x.getFullYear()}-12-31`, nome: x.getFullYear() + '.2' }; }

/* Convites */
function limiteConvites() { return Number(S.config && S.config.limiteConvites) || 8; }
function usoConvites() {
  const s = semestreDe();
  return live('atividades').filter(a => a.eixo === 'Bancas e pareceres' && a.data >= s.ini && a.data <= s.fim).length;
}
const EIXO_DO_CONVITE = { 'Banca': 'Bancas e pareceres', 'Parecer': 'Bancas e pareceres', 'Comissão': 'Gestão', 'Palestra ou mesa': 'Palestras e eventos', 'Outro': '' };
const CAT_DO_CONVITE = { 'Parecer': 'Parecer para periódico', 'Comissão': 'Comissão', 'Palestra ou mesa': 'Palestra proferida' };
async function aceitarConvite(id) {
  const c = S.convites.find(x => x.id === id); if (!c) return;
  const eixo = EIXO_DO_CONVITE[c.tipo] || '';
  const at = { id: uid(), criado: now(), descricao: c.descricao, eixo, categoria: CAT_DO_CONVITE[c.tipo] || '', data: c.dataAtividade || isoDay(today()), local: c.origem || '', comprovanteStatus: 'Pendente', lattes: false };
  upsert('convites', Object.assign({}, c, { situacao: 'Aceito', atividadeId: at.id, respondido: isoDay(today()) }));
  if (eixo) { upsert('atividades', at); await commit(); toast('Convite aceito. Já está nas atividades' + (c.dataAtividade ? ' e na agenda.' : '.'), 6000); festa(); }
  else { await commit(); openForm('atividades', null, at); toast('Convite aceito. Complete o eixo da atividade.'); }
}
function vConvites() {
  const ord = (a, b) => (a.prazoResposta || '9999').localeCompare(b.prazoResposta || '9999');
  const abertos = live('convites').filter(c => c.situacao === 'Aguardando resposta').sort(ord);
  const outros = live('convites').filter(c => c.situacao !== 'Aguardando resposta').sort((a, b) => (b.recebido || '').localeCompare(a.recebido || ''));
  const lim = limiteConvites(), uso = usoConvites(), s = semestreDe();
  const pct = Math.min(100, Math.round(uso / lim * 100));
  const card = c => {
    const d = daysUntil(c.prazoResposta);
    return `<details class="card convite"><summary><span class="title">${esc(c.descricao)}</span><span class="sub">${esc([c.tipo, c.origem, c.dataAtividade ? 'em ' + fmtDate(c.dataAtividade) : ''].filter(Boolean).join(' · '))}</span>
      <span class="tags">${tagStatus(c.situacao)}${c.situacao === 'Aguardando resposta' && d !== null ? `<span class="tag ${d < 0 ? 'crit' : d <= 3 ? 'warn' : 'plain'}">Responder ${esc(quando(c.prazoResposta))}</span>` : ''}</span></summary>
      <div class="card-body">${c.obs ? `<p class="small muted">${esc(c.obs)}</p>` : ''}
        <div class="actions">${c.situacao === 'Aguardando resposta' ? `<button class="btn small primary" type="button" data-act="convAceitar" data-id="${esc(c.id)}">${uso >= lim && EIXO_DO_CONVITE[c.tipo] === 'Bancas e pareceres' ? 'Aceitar mesmo acima do limite' : 'Aceitar'}</button><button class="btn small" type="button" data-act="convRecusar" data-col="convites" data-id="${esc(c.id)}">Recusar</button>` : ''}
        <button class="btn small ghost" type="button" data-act="editar" data-col="convites" data-id="${esc(c.id)}">Editar</button><button class="btn small ghost danger" type="button" data-act="apagar" data-col="convites" data-id="${esc(c.id)}">Excluir</button></div></div></details>`;
  };
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Convites</h1><p>Bancas, pareceres, comissões e palestras para responder. Aceitar já cria a atividade.</p></div>
  <section class="panel limite">
    <span class="eyebrow">Bancas e pareceres em ${esc(s.nome)}</span>
    <h2>${uso} de ${lim}</h2>
    <span class="prog ${uso >= lim ? 'cheio' : ''}" aria-hidden="true"><span style="width:${pct}%"></span></span>
    <p class="small muted">${uso >= lim ? 'Você chegou ao limite que definiu. Cada novo sim sai do seu tempo de escrita.' : `Ainda cabem ${lim - uso} neste semestre.`}</p>
    <div class="linha-limite"><label for="cLimite" class="small">Seu limite por semestre</label><input id="cLimite" type="number" min="1" max="60" value="${lim}"><button type="button" class="btn small" data-act="salvarLimite">Salvar</button></div>
  </section>
  <button type="button" class="btn primary" data-act="novo">Registrar convite</button>
  <div class="list">${abertos.map(card).join('') || '<div class="empty">Nenhum convite esperando resposta.</div>'}</div>
  ${outros.length ? `<details class="arquivo"><summary>Respondidos (${outros.length})</summary><div class="list">${outros.map(card).join('')}</div></details>` : ''}`;
}

/* Editais, relatórios e prestação de contas */
const ED_FEITO = ['Entregue', 'Submetido', 'Não vou'];
function vEditais() {
  const todos = live('editais');
  const abertos = todos.filter(e => !ED_FEITO.includes(e.situacao));
  const comData = abertos.filter(e => e.prazo).sort((a, b) => a.prazo.localeCompare(b.prazo));
  const semData = abertos.filter(e => !e.prazo);
  const feitos = todos.filter(e => ED_FEITO.includes(e.situacao)).sort((a, b) => (b.prazo || '').localeCompare(a.prazo || ''));
  const card = e => {
    const d = daysUntil(e.prazo);
    return `<details class="card edital"><summary><span class="title">${esc(e.nome)}</span><span class="sub">${esc([e.tipo, e.orgao, e.repete === 'Todo mês' ? 'todo mês' : ''].filter(Boolean).join(' · '))}</span>
      <span class="tags">${tagStatus(e.situacao)}${e.prazo && !ED_FEITO.includes(e.situacao) ? `<span class="tag ${d < 0 ? 'crit' : d <= 15 ? 'warn' : 'plain'}">Prazo ${esc(quando(e.prazo))}</span>` : ''}</span></summary>
      <div class="card-body">${e.obs ? `<p class="small muted">${esc(e.obs)}</p>` : ''}
        <div class="actions">${!ED_FEITO.includes(e.situacao) ? `<button class="btn small primary" type="button" data-act="editalFeito" data-id="${esc(e.id)}">${e.tipo === 'Edital aberto' ? 'Submeti' : 'Entreguei'}</button>` : ''}
        ${e.link ? `<a class="btn small" href="${esc(e.link)}" target="_blank" rel="noopener">Abrir</a>` : ''}
        <button class="btn small ghost" type="button" data-act="editar" data-col="editais" data-id="${esc(e.id)}">Editar</button><button class="btn small ghost danger" type="button" data-act="apagar" data-col="editais" data-id="${esc(e.id)}">Excluir</button></div></div></details>`;
  };
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Editais e prestação de contas</h1><p>Editais que você acompanha e relatórios com prazo. Atrasar relatório costuma bloquear novos editais.</p></div>
  <button type="button" class="btn primary" data-act="novo">Adicionar edital ou prazo</button>
  <div class="list">${comData.map(card).join('') || '<div class="empty">Nada com prazo em aberto.</div>'}</div>
  ${semData.length ? `<section class="bloco"><h2 class="bloco-titulo">Sem data definida</h2><p class="small muted">Descubra o prazo e anote, para o app avisar.</p><div class="list">${semData.map(card).join('')}</div></section>` : ''}
  ${feitos.length ? `<details class="arquivo"><summary>Entregues e encerrados (${feitos.length})</summary><div class="list">${feitos.map(card).join('')}</div></details>` : ''}`;
}
async function editalFeito(id) {
  const e = S.editais.find(x => x.id === id); if (!e) return;
  const antes = Object.assign({}, e);
  upsert('editais', Object.assign({}, e, { situacao: e.tipo === 'Edital aberto' ? 'Submetido' : 'Entregue', entregue: isoDay(today()) }));
  let prox = null;
  if (e.repete === 'Todo mês' && e.prazo) {
    const p = parseDate(e.prazo); const n = new Date(p.getFullYear(), p.getMonth() + 1, Math.min(p.getDate(), new Date(p.getFullYear(), p.getMonth() + 2, 0).getDate()));
    prox = Object.assign({}, e, { id: uid(), criado: now(), prazo: isoDay(n), situacao: 'Acompanhar', entregue: '' });
    upsert('editais', prox);
  }
  await commit(); festa();
  toast(prox ? 'Entregue. Já deixei o do mês que vem na lista.' : 'Feito.', 6000, { label: 'Desfazer', fn: async () => { upsert('editais', antes); if (prox) removeRec('editais', prox.id); await commit('Desfeito.'); } });
}

/* Pós-graduação: painel do quadriênio por programa */
let quadIni = 2025;
const QUALIS_A = ['A1', 'A2', 'A3', 'A4'];
function doPrograma(p, txt) { const t = (txt || '').toLowerCase(); return (p.sigla && t.includes(p.sigla.toLowerCase())) || (p.nome && t.includes(p.nome.toLowerCase())); }
function linhaMeta(rot, val, meta) {
  const pct = meta ? Math.min(100, Math.round(val / meta * 100)) : 0;
  return `<div class="meta-linha"><div class="ml-top"><span>${esc(rot)}</span><strong>${val}${meta ? ' de ' + meta : ''}</strong></div>${meta ? `<span class="prog ${val >= meta ? 'ok' : ''}" aria-hidden="true"><span style="width:${pct}%"></span></span>` : '<span class="small muted">Sem meta definida. Anote o mínimo do regimento em "Editar".</span>'}</div>`;
}
function vPosgrad() {
  const ini = String(quadIni), fim = String(quadIni + 3);
  const prod = live('producao').filter(p => ['Publicado', 'Aceito'].includes(p.situacao) && String(p.ano) >= ini && String(p.ano) <= fim);
  const artigos = prod.filter(p => p.tipo === 'Artigo');
  const porQ = {}; for (const a of artigos) { const q = a.qualis || 'Não informado'; porQ[q] = (porQ[q] || 0) + 1; }
  const nA = artigos.filter(a => QUALIS_A.includes(a.qualis)).length;
  const semQ = artigos.filter(a => !a.qualis || a.qualis === 'Não sei').length;
  const emAndamento = live('producao').filter(p => ['Em elaboração', 'Submetido', 'Em avaliação', 'Em correção'].includes(p.situacao));
  const cardP = p => {
    const ori = live('orientandos').filter(o => doPrograma(p, o.programa));
    const ativos = ori.filter(o => !orientEncerrado(o)).length;
    const concl = ori.filter(o => o.situacao === 'Concluído' && o.fase !== 'Correções finais' && (o.prazoDefesa || '').slice(0, 4) >= ini && (o.prazoDefesa || '').slice(0, 4) <= fim).length;
    const d = daysUntil(p.recredenciamento);
    return `<section class="panel programa">
      <div class="prog-topo"><div><span class="eyebrow">${esc(p.vinculo || 'Vínculo não informado')}</span><h2>${esc(p.sigla || p.nome)}</h2><p class="small muted">${esc(p.nome && p.sigla ? p.nome : '')}</p></div>
      <button type="button" class="btn small ghost" data-act="editar" data-col="programas" data-id="${esc(p.id)}">Editar</button></div>
      ${p.recredenciamento ? `<p class="small"><strong>Recredenciamento:</strong> ${esc(fmtDate(p.recredenciamento))} <span class="tag ${d !== null && d < 180 ? 'warn' : 'plain'}">${esc(quando(p.recredenciamento))}</span></p>` : '<p class="small muted">Data do próximo recredenciamento não informada.</p>'}
      ${linhaMeta('Artigos A1 a A4 no quadriênio', nA, Number(p.metaArtigosA) || 0)}
      ${linhaMeta('Produção total no quadriênio', prod.length, Number(p.metaProducao) || 0)}
      ${linhaMeta('Orientações concluídas no quadriênio', concl, Number(p.metaOrientacoes) || 0)}
      <p class="small">${ativos} orientaç${ativos === 1 ? 'ão' : 'ões'} em andamento neste programa.</p>
      ${p.obs ? `<p class="small muted">${esc(p.obs)}</p>` : ''}
    </section>`;
  };
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Pós-graduação</h1><p>O que você já tem para o recredenciamento em cada programa, no quadriênio da CAPES.</p></div>
  <div class="chips">${[2021, 2025, 2029].map(q => `<button type="button" class="chip-btn" data-act="quad" data-q="${q}" aria-pressed="${quadIni === q}">${q}–${q + 3}</button>`).join('')}</div>
  ${live('programas').map(cardP).join('') || '<div class="empty">Nenhum programa cadastrado.</div>'}
  <button type="button" class="btn" data-act="novo">Adicionar programa</button>
  <section class="bloco">
    <h2 class="bloco-titulo">Sua produção no quadriênio</h2>
    <p class="small">${prod.length} produç${prod.length === 1 ? 'ão' : 'ões'} publicadas ou aceitas entre ${ini} e ${fim}, sendo ${artigos.length} artigo${artigos.length === 1 ? '' : 's'}.</p>
    ${artigos.length ? `<div class="qualis">${['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C', 'Sem Qualis', 'Não informado'].filter(q => porQ[q]).map(q => `<span class="q"><strong>${porQ[q]}</strong>${esc(q)}</span>`).join('')}</div>` : ''}
    ${semQ ? `<p class="small"><strong>${semQ} artigo${semQ === 1 ? '' : 's'} sem Qualis informado.</strong> Abra a produção e preencha o estrato para o painel contar.</p><a class="btn small" href="#producao">Informar Qualis</a>` : ''}
    <p class="small muted">${emAndamento.length} trabalho${emAndamento.length === 1 ? '' : 's'} ainda em elaboração ou avaliação. Converter esses em publicações é o que mais move este painel.</p>
  </section>`;
}

/* Vida funcional */
function marcosFuncionais() {
  const pb = probatorio();
  const ex = pb.ini;
  const out = [{ data: isoDay(pb.fim), txt: 'Fim do estágio probatório (estabilidade)' }];
  const it = parseDate((S.config && S.config.inicioIntersticio) || isoDay(ex));
  const dur = Number(S.config && S.config.duracaoMeses) || 24;
  for (let k = 1; k <= 4; k++) out.push({ data: isoDay(addMonths(it, dur * k)), txt: `Interstício para progressão (${k}ª): pode pedir avaliação para o próximo nível` });
  for (let k = 1; k <= 2; k++) out.push({ data: isoDay(addMonths(ex, 60 * k)), txt: `Completa ${5 * k} anos de exercício: direito a licença para capacitação (até 3 meses) [VERIFICAR regras na PROGEPE]` });
  out.push({ data: isoDay(addMonths(ex, 48)), txt: 'Completa 4 anos de exercício: pode pedir afastamento para pós-doutorado (Lei 8.112, art. 96-A) [VERIFICAR]' });
  return out.sort((a, b) => a.data.localeCompare(b.data));
}
function vFuncional() {
  const hoje = isoDay(today());
  const marcos = marcosFuncionais().filter(m => m.data >= hoje).slice(0, 6);
  const regs = live('funcional').sort((a, b) => (b.inicio || '').localeCompare(a.inicio || ''));
  const futuros = regs.filter(r => (r.fim || r.inicio || '') >= hoje || !r.inicio), passados = regs.filter(r => r.inicio && (r.fim || r.inicio) < hoje);
  const card = r => `<details class="card"><summary><span class="title">${esc(r.descricao || r.tipo)}</span><span class="sub">${esc([r.tipo, r.inicio ? fmtDate(r.inicio) + (r.fim ? ' a ' + fmtDate(r.fim) : '') : ''].filter(Boolean).join(' · '))}</span><span class="tags">${tagStatus(r.situacao)}</span></summary>
    <div class="card-body">${r.obs ? `<p class="small muted">${esc(r.obs)}</p>` : ''}<div class="actions"><button class="btn small ghost" type="button" data-act="editar" data-col="funcional" data-id="${esc(r.id)}">Editar</button><button class="btn small ghost danger" type="button" data-act="apagar" data-col="funcional" data-id="${esc(r.id)}">Excluir</button></div></div></details>`;
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Vida funcional</h1><p>Férias, afastamentos, licenças e as datas da carreira que valem dinheiro ou tempo.</p></div>
  <section class="panel"><span class="eyebrow">Próximos marcos da carreira</span>
    <ol class="marcos">${marcos.map(m => `<li><span class="mdata">${esc(fmtDate(m.data))}</span><span>${esc(m.txt)}</span><span class="small muted">${esc(quando(m.data))}</span></li>`).join('')}</ol>
    <p class="small muted">Calculados a partir do início do exercício e do interstício (Ajustes). Confirme as regras com a CPPD e a PROGEPE.</p></section>
  <button type="button" class="btn primary" data-act="novo">Registrar férias, afastamento ou licença</button>
  <div class="list">${futuros.map(card).join('') || '<div class="empty">Nada planejado. Registre as férias assim que marcar no sistema.</div>'}</div>
  ${passados.length ? `<details class="arquivo"><summary>Anteriores (${passados.length})</summary><div class="list">${passados.map(card).join('')}</div></details>` : ''}`;
}

/* Relatório anual de atividades */
let relAno = null;
function dadosRelatorio(ano) {
  const y = String(ano), ini = y + '-01-01', fim = y + '-12-31';
  const noAno = a => { const f = a.emAndamento ? fim : (a.dataFim || a.data); return a.data && a.data <= fim && (f || a.data) >= ini; };
  const at = live('atividades').filter(a => noAno(a) && (daysUntil(a.data) ?? 0) <= 0).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  const porEixo = {}; for (const a of at) (porEixo[a.eixo || 'Outros'] = porEixo[a.eixo || 'Outros'] || []).push(a);
  const ori = live('orientandos').filter(o => { const ing = (o.ingresso || '').slice(0, 4) || ((o.obs || '').match(/Ingresso:\s*(\d{4})/) || [])[1] || '0000'; const fimO = o.situacao === 'Concluído' && o.fase !== 'Correções finais' ? (o.prazoDefesa || '').slice(0, 4) || '9999' : '9999'; return o.situacao !== 'Desligado' && ing <= y && fimO >= y; });
  const prod = live('producao').filter(p => String(p.ano) === y);
  const proj = live('projetos').filter(p => (!p.inicio || p.inicio <= fim) && (!p.fim || p.fim >= ini) && p.situacao !== 'Proposta');
  const cursos = live('cursos').filter(c => c.situacao === 'Concluído' && (c.conclusao || '').slice(0, 4) === y);
  const disc = live('disciplinas').filter(d => !d.semestre || String(d.semestre).startsWith(y));
  const horas = at.reduce((s, a) => s + (Number(a.cargaHoraria) || 0), 0);
  return { y, at, porEixo, ori, prod, proj, cursos, disc, horas };
}
function textoRelatorio(ano) {
  const r = dadosRelatorio(ano);
  const L = [`RELATÓRIO DE ATIVIDADES DOCENTES ${r.y}`, ''];
  L.push('1. ENSINO');
  r.disc.forEach(d => L.push(`- ${d.nome} (${[d.nivel, d.curso, d.semestre, d.cargaHoraria ? d.cargaHoraria + ' h' : ''].filter(Boolean).join(', ')})`));
  (r.porEixo['Ensino'] || []).forEach(a => L.push(`- ${a.descricao} (${periodoTxt(a)})`));
  L.push('', '2. ORIENTAÇÃO');
  r.ori.forEach(o => L.push(`- ${o.nome}: ${o.nivel}, ${o.programa || ''}${o.situacao === 'Concluído' && o.fase !== 'Correções finais' ? ' (concluída)' : ' (em andamento)'}`));
  (r.porEixo['Orientação'] || []).forEach(a => L.push(`- ${a.descricao}`));
  L.push('', '3. PESQUISA');
  r.proj.filter(p => /Pesquisa|Grupo/.test(p.tipo || '')).forEach(p => L.push(`- Projeto/grupo: ${p.nome}${p.papel ? ' (' + p.papel + ')' : ''}`));
  r.prod.forEach(p => L.push(`- ${p.tipo}: ${p.titulo}. ${p.veiculo || ''} (${p.situacao}${p.qualis ? ', Qualis ' + p.qualis : ''})`));
  (r.porEixo['Pesquisa'] || []).forEach(a => L.push(`- ${a.descricao}`));
  L.push('', '4. EXTENSÃO');
  r.proj.filter(p => p.tipo === 'Extensão').forEach(p => L.push(`- Projeto: ${p.nome}${p.papel ? ' (' + p.papel + ')' : ''}`));
  (r.porEixo['Extensão'] || []).forEach(a => L.push(`- ${a.descricao} (${periodoTxt(a)})`));
  L.push('', '5. GESTÃO E REPRESENTAÇÃO');
  (r.porEixo['Gestão'] || []).forEach(a => L.push(`- ${a.descricao} (${periodoTxt(a)})`));
  L.push('', '6. BANCAS E PARECERES');
  (r.porEixo['Bancas e pareceres'] || []).forEach(a => L.push(`- ${a.descricao} (${fmtDate(a.data)}${a.local ? ', ' + a.local : ''})`));
  L.push('', '7. PALESTRAS, EVENTOS E COMISSÕES CIENTÍFICAS');
  (r.porEixo['Palestras e eventos'] || []).forEach(a => L.push(`- ${a.descricao} (${fmtDate(a.data)}${a.local ? ', ' + a.local : ''})`));
  L.push('', '8. CAPACITAÇÃO');
  r.cursos.forEach(c => L.push(`- ${c.nome} (${c.plataforma || ''}${c.cargaHoraria ? ', ' + c.cargaHoraria + ' h' : ''})`));
  const outros = Object.keys(r.porEixo).filter(k => !['Ensino', 'Orientação', 'Pesquisa', 'Extensão', 'Gestão', 'Bancas e pareceres', 'Palestras e eventos'].includes(k));
  if (outros.length) { L.push('', '9. OUTRAS ATIVIDADES'); outros.forEach(k => r.porEixo[k].forEach(a => L.push(`- ${a.descricao} (${fmtDate(a.data)})`))); }
  return L.join('\n');
}
function vRelatorio() {
  const anos = [...new Set(live('atividades').map(a => (a.data || '').slice(0, 4)).filter(Boolean))].sort();
  if (!relAno) relAno = String(today().getFullYear());
  if (!anos.includes(relAno)) anos.push(relAno);
  const r = dadosRelatorio(relAno);
  const n = k => (r.porEixo[k] || []).length;
  const linhas = [['Disciplinas', r.disc.length], ['Orientações', r.ori.length], ['Produção bibliográfica', r.prod.length], ['Projetos', r.proj.length], ['Atividades de ensino', n('Ensino')], ['Pesquisa', n('Pesquisa')], ['Extensão', n('Extensão')], ['Gestão', n('Gestão')], ['Bancas e pareceres', n('Bancas e pareceres')], ['Palestras e eventos', n('Palestras e eventos')], ['Cursos concluídos', r.cursos.length]];
  return `
  <div class="view-head"><a class="small" href="#mais">‹ Mais</a><h1 class="titulo-secao">Relatório anual</h1><p>Montado com o que está no app. Serve de base para o relatório do departamento, o probatório e a progressão.</p></div>
  <div class="chips">${anos.sort().map(a => `<button type="button" class="chip-btn" data-act="relAno" data-a="${a}" aria-pressed="${relAno === a}">${a}</button>`).join('')}</div>
  <section class="panel"><table class="resumo"><tbody>${linhas.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${v}</td></tr>`).join('')}</tbody></table>
  ${r.horas ? `<p class="small muted">${r.horas} horas registradas nas atividades do ano.</p>` : ''}</section>
  <div class="stack">
    <button type="button" class="btn primary big" data-act="relDoc">Gerar documento no Drive</button>
    <button type="button" class="btn big" data-act="relCopiar">Copiar texto</button>
  </div>
  <details class="bloco arquivo"><summary><span class="bloco-titulo">Ver o texto</span></summary><pre class="rel-texto">${esc(textoRelatorio(relAno))}</pre></details>
  <p class="small muted">O formato oficial do relatório do DEd pode ser outro [VERIFICAR]. Este texto é para colar e ajustar.</p>`;
}
async function relatorioDoc() {
  if (!navigator.onLine) { toast('Sem internet. Use "Copiar texto".'); return; }
  if (!hasToken()) { const ok = await connect(); if (ok) toast('Conectado. Toque em "Gerar documento" de novo.'); return; }
  toast('Gerando documento no Drive...', 10000);
  try {
    const txt = textoRelatorio(relAno);
    const html = '<html><body>' + txt.split('\n').map(l => /^\d\.|^RELATÓRIO/.test(l) ? `<h2>${esc(l)}</h2>` : l ? `<p>${esc(l)}</p>` : '').join('') + '</body></html>';
    const folder = await ensureFolder(PASTA_RELATORIOS);
    const r = await multipartUpload({ name: `Relatório de atividades ${relAno}`, parents: [folder], mimeType: 'application/vnd.google-apps.document' }, new Blob([html], { type: 'text/html' }), 'text/html');
    toast('Documento criado em "' + PASTA_RELATORIOS + '".', 4000);
    if (r.webViewLink) window.open(r.webViewLink, '_blank', 'noopener');
  } catch (e) { toast(e.status === 401 ? 'A sessão do Google expirou. Tente de novo.' : 'Não consegui gerar o documento.', 5000); }
}

/* Eventos extras para a agenda e pendências das novas seções */
function eventosExtras(iniIso, fimIso) {
  const ev = [];
  const dentro = s => s && s >= iniIso && s <= fimIso;
  for (const e of live('editais')) if (!ED_FEITO.includes(e.situacao) && dentro(e.prazo)) ev.push({ data: e.prazo, txt: (e.tipo === 'Edital aberto' ? 'Edital: ' : 'Prazo: ') + e.nome, cls: 'evedital', col: 'editais', id: e.id, tipo: e.tipo || 'Prazo' });
  for (const c of live('convites')) if (c.situacao === 'Aguardando resposta' && dentro(c.prazoResposta)) ev.push({ data: c.prazoResposta, txt: 'Responder convite: ' + c.descricao, cls: 'evconv', col: 'convites', id: c.id, tipo: 'Convite' });
  for (const f of live('funcional')) {
    if (!f.inicio) continue;
    const a = f.inicio, b = f.fim || f.inicio;
    for (let x = parseDate(a > iniIso ? a : iniIso), k = 0; isoDay(x) <= (b < fimIso ? b : fimIso) && k < 62; x = addDias(x, 1), k++) ev.push({ data: isoDay(x), txt: (f.tipo || '') + (f.descricao ? ': ' + f.descricao : ''), cls: 'evfunc', col: 'funcional', id: f.id, tipo: f.tipo || 'Funcional' });
  }
  for (const m of marcosFuncionais()) if (dentro(m.data) && !/estágio probatório/.test(m.txt)) ev.push({ data: m.data, txt: m.txt, cls: 'evfunc', col: '', id: '', tipo: 'Carreira' });
  return ev.concat(eventosAulas(iniIso, fimIso));
}
function pendenciasExtras(add) {
  for (const e of live('editais')) {
    if (ED_FEITO.includes(e.situacao) || !e.prazo) continue;
    const d = daysUntil(e.prazo);
    if (d <= 15) add({ tipo: 'edital', ord: d < 0 ? 0 : 1, nivel: d < 0 ? 'crit' : 'warn', col: 'editais', id: e.id, eixo: '', titulo: e.nome, sub: d < 0 ? `Prazo passou há ${-d} dia${-d === 1 ? '' : 's'}. Já entregou?` : 'Prazo ' + quando(e.prazo), acoes: [['editalFeito', e.tipo === 'Edital aberto' ? 'Submeti' : 'Já entreguei'], ['editar', 'Abrir']] });
  }
  for (const c of live('convites')) {
    if (c.situacao !== 'Aguardando resposta') continue;
    const d = daysUntil(c.prazoResposta), r = daysUntil(c.recebido);
    if ((d !== null && d <= 3) || (r !== null && r <= -5)) add({ tipo: 'convite', ord: 1, nivel: d !== null && d < 0 ? 'crit' : 'warn', col: 'convites', id: c.id, eixo: '', titulo: 'Responder: ' + c.descricao, sub: d !== null ? 'Resposta ' + quando(c.prazoResposta) : 'Recebido há ' + (-r) + ' dias', acoes: [['convAceitar', 'Aceitar'], ['convRecusar', 'Recusar']] });
  }
  for (const f of live('funcional')) {
    const d = daysUntil(f.inicio);
    if (f.situacao === 'Planejado' && d !== null && d >= 0 && d <= 45) add({ tipo: 'funcional', ord: 2, nivel: 'warn', col: 'funcional', id: f.id, eixo: 'Funcional', titulo: `${f.tipo} a partir de ${fmtDate(f.inicio)}`, sub: 'Ainda não consta como solicitado no sistema.', acoes: [['funcSolicitado', 'Já solicitei'], ['editar', 'Abrir']] });
  }
  for (const p of live('programas')) {
    const d = daysUntil(p.recredenciamento);
    if (d !== null && d >= 0 && d <= 120) add({ tipo: 'recred', ord: 3, nivel: 'info', col: 'programas', id: p.id, eixo: 'Pesquisa', titulo: `Recredenciamento no ${p.sigla || p.nome}`, sub: quando(p.recredenciamento) + '. Confira o painel da pós-graduação.', acoes: [['irPosgrad', 'Ver painel']] });
  }
}

/* ---------- Histórico de documentos de cada orientando ---------- */
const PASTA_ORIENTACOES = '05 Orientações';
let oriAtual = null, oriEtapa = '';
const ETAPAS = ['Projeto', 'Qualificação', 'Dissertação ou tese', 'TCC', 'Artigo', 'Documento', 'Outro'];
function trocasDe(oid) { return live('trocas').filter(t => t.orientandoId === oid).sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criado || '').localeCompare(a.criado || '')); }
function emailDe(o) { if (o.email) return o.email; const t = trocasDe(o.id).find(x => x.email); return t ? t.email : ''; }
function driveIdDe(link) { const m = String(link || '').match(/\/d\/([\w-]{20,})|[?&]id=([\w-]{20,})/); return m ? (m[1] || m[2]) : ''; }
function linkGmail(o) {
  const e = emailDe(o);
  const q = e ? `has:attachment {from:${e} to:${e}}` : `has:attachment "${o.nome.split(' ').slice(0, 2).join(' ')}"`;
  const conta = (S.config && S.config.gmailConta) || '';
  return `https://mail.google.com/mail/${conta ? '?authuser=' + encodeURIComponent(conta) : 'u/0/'}#search/${encodeURIComponent(q)}`;
}
function vOrientando() {
  const o = live('orientandos').find(x => x.id === oriAtual);
  if (!o) return `<div class="view-head"><a class="small" href="#orientandos">‹ Orientandos</a><h1 class="titulo-secao">Orientando não encontrado</h1></div>`;
  const ts = trocasDe(o.id);
  const etapas = ETAPAS.filter(e => ts.some(t => t.etapa === e));
  if (oriEtapa && !etapas.includes(oriEtapa)) oriEtapa = '';
  const vis = oriEtapa ? ts.filter(t => t.etapa === oriEtapa) : ts;
  const paraLer = ts.filter(t => t.status === 'Para ler').length;
  const item = t => {
    const did = t.driveId || driveIdDe(t.link);
    const daGmail = /mail\.google\.com/.test(t.link || '');
    return `<li class="troca ${t.direcao === 'Enviei' ? 'enviei' : 'recebi'}">
      <span class="tr-seta" aria-hidden="true">${t.direcao === 'Enviei' ? '→' : '←'}</span>
      <div class="tr-corpo">
        <span class="ev-meta">${esc(fmtDate(t.data))} · ${t.direcao === 'Enviei' ? 'Você enviou' : 'Você recebeu'}${t.etapa ? ' · ' + esc(t.etapa) : ''}</span>
        <span class="ev-tit">${esc(t.titulo)}</span>
        ${t.arquivoNome ? `<span class="ev-meta">${esc(t.arquivoNome)}</span>` : ''}
        ${t.obs ? `<span class="small muted">${esc(t.obs)}</span>` : ''}
        <span class="tags">${t.status === 'Para ler' ? '<span class="tag warn">Para ler</span>' : t.status === 'Lido e devolvido' ? '<span class="tag ok">Devolvido</span>' : ''}</span>
        <span class="ev-acoes">
          ${t.link ? `<a class="btn small ${did || daGmail ? '' : 'primary'}" href="${esc(t.link)}" target="_blank" rel="noopener">${daGmail ? 'Abrir no e-mail' : 'Abrir'}</a>` : ''}
          ${did ? `<a class="btn small" href="https://drive.google.com/uc?export=download&id=${esc(did)}" target="_blank" rel="noopener">Baixar</a>` : ''}
          ${t.status === 'Para ler' ? `<button class="btn small primary" type="button" data-act="trocaLida" data-id="${esc(t.id)}">Já devolvi</button>` : ''}
          ${t.direcao === 'Recebi' ? `<button class="btn small" type="button" data-act="trocaResponder" data-id="${esc(t.id)}">Enviar minha correção</button>` : ''}
          <button class="btn small ghost" type="button" data-act="editar" data-col="trocas" data-id="${esc(t.id)}">Editar</button>
          <button class="btn small ghost danger" type="button" data-act="apagar" data-col="trocas" data-id="${esc(t.id)}">Excluir</button>
        </span>
      </div></li>`;
  };
  return `
  <div class="view-head"><a class="small" href="#orientandos">‹ Orientandos</a><h1 class="titulo-secao">${esc(o.nome)}</h1><p>${esc([o.nivel, o.programa, o.fase].filter(Boolean).join(' · '))}</p></div>
  ${o.proximoMarco ? `<p class="small"><strong>Próximo passo:</strong> ${esc(o.proximoMarco)}${o.prazoMarco ? ' · ' + esc(quando(o.prazoMarco)) : ''}</p>` : ''}
  <section class="panel trocas-acoes">
    <span class="eyebrow">Adicionar ao histórico</span>
    <div class="grade-acoes">
      <button type="button" class="btn primary" data-act="trocaUpload">Enviar do aparelho</button>
      <button type="button" class="btn" data-act="trocaDrive">Buscar no Drive</button>
      <a class="btn" href="${esc(linkGmail(o))}" target="_blank" rel="noopener">Buscar no e-mail</a>
      <button type="button" class="btn ghost" data-act="novo">Registrar sem arquivo</button>
    </div>
    <p class="small muted">"Buscar no e-mail" abre o seu Gmail já filtrado pelas mensagens com anexo de ${esc(o.nome.split(' ')[0])}. Baixe o anexo e use "Enviar do aparelho", ou copie o link da mensagem e registre.</p>
  </section>
  ${paraLer ? `<p class="small"><strong>${paraLer} arquivo${paraLer === 1 ? '' : 's'} esperando sua leitura.</strong></p>` : ''}
  ${etapas.length > 1 ? `<div class="chips scroll"><button type="button" class="chip-btn" data-act="oriEtapa" data-e="" aria-pressed="${!oriEtapa}">Tudo (${ts.length})</button>${etapas.map(e => `<button type="button" class="chip-btn" data-act="oriEtapa" data-e="${esc(e)}" aria-pressed="${oriEtapa === e}">${esc(e)} (${ts.filter(t => t.etapa === e).length})</button>`).join('')}</div>` : ''}
  ${vis.length ? `<ol class="trocas">${vis.map(item).join('')}</ol>` : '<div class="empty">Nenhuma troca registrada ainda.</div>'}`;
}

async function trocaUpload(preset) {
  if (!navigator.onLine) { toast('Para enviar arquivos é preciso internet.'); return; }
  if (!hasToken()) { const ok = await connect(); if (ok) toast('Conectado ao Google. Toque no botão de novo.'); return; }
  arquivoCtx = { col: 'trocas', orientandoId: oriAtual, preset: preset || null };
  const inp = $('#fileComprovante'); inp.value = ''; inp.click();
}
async function enviarArquivoTroca(ctx, file) {
  if (!file) return;
  if (file.size > 40 * 1024 * 1024) { toast('Arquivo acima de 40 MB. Reduza e tente de novo.'); return; }
  const o = live('orientandos').find(x => x.id === ctx.orientandoId); if (!o) return;
  toast('Enviando para o Drive...', 15000);
  try {
    const raiz = await ensureFolder(PASTA_ORIENTACOES);
    const pasta = await ensureSubfolder(raiz, o.nome);
    const r = await multipartUpload({ name: file.name, parents: [pasta] }, file, file.type || 'application/octet-stream');
    toast('Arquivo no Drive. Agora diga o que é.', 4000);
    openForm('trocas', null, Object.assign({ orientandoId: o.id, data: isoDay(today()), direcao: 'Recebi', status: 'Para ler', titulo: file.name.replace(/\.[a-z0-9]+$/i, ''), arquivoNome: file.name, link: r.webViewLink || '', driveId: r.id, origem: 'Aparelho' }, ctx.preset || {}));
  } catch (e) {
    if (e.status === 404) { L.folders = {}; await saveLocal(); }
    toast(e.status === 401 ? 'A sessão do Google expirou. Tente de novo.' : 'O envio falhou. Tente de novo.', 5000);
  }
}

/* Busca no Drive, dentro do app */
async function abrirBuscaDrive() {
  if (!navigator.onLine) { toast('Sem internet.'); return; }
  if (!hasToken()) { const ok = await connect(); if (ok) toast('Conectado ao Google. Toque no botão de novo.'); return; }
  const o = live('orientandos').find(x => x.id === oriAtual); if (!o) return;
  const dlg = $('#buscaDlg');
  $('#buscaTermo').value = o.nome.split(' ')[0];
  $('#buscaRes').innerHTML = '';
  $('#buscaTermo').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); buscarDrive(); } };
  dlg.showModal();
  buscarDrive();
}
async function buscarDrive() {
  const termo = $('#buscaTermo').value.trim();
  const out = $('#buscaRes');
  if (termo.length < 2) { out.innerHTML = '<p class="small muted">Digite pelo menos 2 letras.</p>'; return; }
  out.innerHTML = '<p class="small"><span class="spin"></span> Procurando no Drive...</p>';
  try {
    const q = `(name contains '${qEsc(termo)}' or fullText contains '${qEsc(termo)}') and trashed=false and mimeType != '${FOLDER_MIME}'`;
    const r = await api(DRIVE + '/files?q=' + encodeURIComponent(q) + '&fields=files(id,name,mimeType,modifiedTime,webViewLink)&orderBy=modifiedTime desc&pageSize=25&spaces=drive');
    const fs = r.files || [];
    out.innerHTML = fs.length ? fs.map(f => `<button type="button" class="resultado" data-act="usarDrive" data-id="${esc(f.id)}" data-nome="${esc(f.name)}" data-link="${esc(f.webViewLink || '')}" data-mod="${esc((f.modifiedTime || '').slice(0, 10))}"><strong>${esc(f.name)}</strong><span class="small muted">Modificado em ${esc(fmtDate((f.modifiedTime || '').slice(0, 10)))}</span></button>`).join('') : '<p class="small muted">Nada encontrado. Tente outra palavra do nome do arquivo.</p>';
  } catch (e) { out.innerHTML = `<p class="small">${e.status === 401 ? 'A sessão do Google expirou. Feche e tente de novo.' : 'A busca falhou. Tente de novo.'}</p>`; }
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
  for (const c of live('cursos')) {
    const d = daysUntil(c.prazo);
    if (c.situacao !== 'Concluído' && d !== null && d < 0) add({ tipo: 'cursoVenc', ord: 1, nivel: c.obrigatorio ? 'crit' : 'warn', col: 'cursos', id: c.id, eixo: 'Funcional',
      titulo: c.nome, sub: `O prazo passou há ${-d} dia${-d === 1 ? '' : 's'}. Já concluiu?`, acoes: [['concluirCurso', 'Sim, concluí'], ['editar', 'Atualizar prazo ou horas']] });
    else if (c.situacao !== 'Concluído' && c.obrigatorio && d !== null && d <= 90) add({ tipo: 'cursoPrazo', ord: 1, nivel: 'warn', col: 'cursos', id: c.id, eixo: 'Funcional',
      titulo: 'Curso do probatório: ' + c.nome, sub: 'Prazo ' + quando(c.prazo), acoes: [['editar', 'Atualizar horas feitas'], ['concluirCurso', 'Já concluí']] });
    if (c.situacao === 'Concluído' && (c.certificadoStatus || 'Pendente') === 'Pendente') add({ tipo: 'certificado', ord: 2, nivel: 'warn', col: 'cursos', id: c.id, eixo: 'Funcional',
      titulo: c.nome, sub: 'Falta o certificado do curso', acoes: [['anexarCert', 'Anexar certificado'], ['certNaoAplica', 'Não terá certificado']] });
  }
  for (const c of live('compromissos')) {
    const d = daysUntil(c.data);
    if (c.tipo === 'Prazo' && !c.feito && d !== null && d <= 3) add({ tipo: 'compPrazo', ord: d < 0 ? 0 : 1, nivel: d < 0 ? 'crit' : 'warn', col: 'compromissos', id: c.id, eixo: '',
      titulo: c.titulo, sub: d < 0 ? `Prazo venceu há ${-d} dia${-d === 1 ? '' : 's'}` : 'Prazo ' + quando(c.data), acoes: [['compFeito', 'Feito'], ['editar', 'Mudar data']] });
  }
  for (const o of live('orientandos')) {
    if (o.situacao === 'Ativo' && !o.prazoMarco && !o.prazoDefesa) add({ tipo: 'semprazo', ord: 5, nivel: 'info', col: 'orientandos', id: o.id, eixo: 'Orientação',
      titulo: `${o.nome}: sem prazos cadastrados`, sub: 'Defina o próximo marco e a data.', acoes: [['editar', 'Completar dados']] });
  }
  pendenciasExtras(add);
  for (const tr of live('trocas')) {
    if (tr.status !== 'Para ler') continue;
    const d = daysUntil(tr.data); const o = live('orientandos').find(x => x.id === tr.orientandoId);
    if (o && d !== null && d <= -7) add({ tipo: 'paraLer', ord: 2, nivel: d <= -14 ? 'crit' : 'warn', col: 'trocas', id: tr.id, eixo: 'Orientação', titulo: `${o.nome.split(' ')[0]} espera sua leitura`, sub: `${tr.titulo} · recebido há ${-d} dias`, acoes: [['abrirOri', 'Abrir histórico'], ['trocaLida', 'Já devolvi']] });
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
  for (const c of live('compromissos')) if (!c.feito && dentro(c.data)) itens.push({ data: c.data, txt: (c.hora ? c.hora + ' ' : '') + c.titulo, cls: 'evc', col: 'compromissos', id: c.id });
  for (const c of live('cursos')) if (c.situacao !== 'Concluído' && dentro(c.prazo)) itens.push({ data: c.prazo, txt: 'Prazo do curso: ' + c.nome, cls: 'evcur', col: 'cursos', id: c.id });
  for (const m of probatorio().marcos) if (dentro(m.data)) itens.push({ data: m.data, txt: m.txt, cls: 'evprob', col: '', id: '' });
  for (const e of eventosExtras(isoDay(today()), isoDay(addDias(today(), n)))) if (e.cls !== 'evaula' && e.col) itens.push({ data: e.data, txt: e.txt, cls: e.cls, col: e.col, id: e.id });
  return itens.sort((a, b) => a.data.localeCompare(b.data) || (a.txt || '').localeCompare(b.txt || ''));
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
const VIEWS = ['hoje', 'atividades', 'orientandos', 'foco', 'dossie', 'mais', 'projetos', 'producao', 'metas', 'config', 'agenda', 'cursos', 'materiais', 'disciplina', 'relatorio', 'posgrad', 'editais', 'convites', 'funcional', 'orientando'];
const TAB_OF = { foco: 'hoje', dossie: 'mais', projetos: 'mais', producao: 'mais', metas: 'mais', config: 'mais', agenda: 'mais', cursos: 'mais', materiais: 'mais', disciplina: 'mais', relatorio: 'mais', posgrad: 'mais', editais: 'mais', convites: 'mais', funcional: 'mais', orientando: 'orientandos' };
let filtro = { q: '', eixo: '', modo: 'todas' };
let dossiePeriodo = null;
let focoPulados = new Set();

function currentView() {
  let h = location.hash.replace('#', '');
  if (h === 'inicio') h = 'hoje';
  if (h.startsWith('orientando/')) { oriAtual = decodeURIComponent(h.slice(11)); return 'orientando'; }
  if (h.startsWith('disciplina/')) { discAtual = decodeURIComponent(h.slice(11)); return 'disciplina'; }
  return VIEWS.includes(h) && h !== 'disciplina' && h !== 'orientando' ? h : 'hoje';
}
function colDaView() {
  const v = currentView();
  return ({ orientandos: 'orientandos', projetos: 'projetos', producao: 'producao', metas: 'metas', cursos: 'cursos', agenda: 'compromissos', materiais: 'materiais', disciplina: 'materiais', posgrad: 'programas', editais: 'editais', convites: 'convites', funcional: 'funcional', relatorio: 'atividades', orientando: 'trocas' })[v] || 'atividades';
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
    projetos: () => vLista('projetos'), producao: () => vLista('producao'), metas: () => vLista('metas'), config: vConfig,
    agenda: vAgenda, cursos: vCursos, materiais: vMateriais, disciplina: vDisciplina,
    relatorio: vRelatorio, posgrad: vPosgrad, editais: vEditais, convites: vConvites, funcional: vFuncional, orientando: vOrientando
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
const SEC_OF = { hoje: 'hoje', foco: 'foco', atividades: 'ativ', orientandos: 'ori', dossie: 'dos', agenda: 'agen', cursos: 'dos', materiais: 'mat', disciplina: 'mat', relatorio: 'dos', posgrad: 'ori', editais: 'ativ', convites: 'agen', funcional: 'hoje', orientando: 'ori' };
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
  const map = { 'Pendente': 'warn', 'Arquivado': 'ok', 'Não se aplica': 'plain', 'Ativo': 'ok', 'Concluído': 'plain', 'Concluída': 'plain', 'Desligado': 'plain', 'Em andamento': 'ok', 'Proposta': 'warn', 'Suspenso': 'crit', 'Aberta': 'warn', 'Publicado': 'ok', 'Aceito': 'ok', 'Recusado': 'crit', 'Submetido': 'warn', 'Em avaliação': 'warn', 'Em correção': 'warn', 'Em elaboração': 'plain', 'A fazer': 'warn', 'Planejada': 'plain', 'Encerrada': 'plain', 'Aguardando resposta': 'warn', 'Aceito': 'ok', 'Recusado': 'plain', 'Acompanhar': 'warn', 'Vou submeter': 'info', 'Entregue': 'ok', 'Não vou': 'plain', 'Planejado': 'warn', 'Solicitado': 'info', 'Aprovado': 'ok', 'Usufruído': 'plain' };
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
    <div class="hello-txt"><p class="data-hoje">${esc(data)}</p><h1 class="titulo-secao">${saudacao()}${S.config && S.config.nome ? ', ' + esc(S.config.nome) : ''}</h1>${sub ? `<p class="sub-titulo">${esc(sub)}</p>` : ''}</div>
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
  ${cabecalhoHoje(pend.length ? '' : 'Nada pendente agora.')}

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
    ${semana.length ? `<ol class="dias">${semana.map(x => { const d = parseDate(x.data); return `<li><button type="button" ${x.col ? `data-act="editar" data-col="${x.col}" data-id="${esc(x.id)}"` : 'data-act="irCursos"'}><span class="dnum">${d.getDate()}</span><span class="dsem">${esc(daysUntil(x.data) === 0 ? 'hoje' : d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''))}</span><span class="dtxt"><span class="dot ${x.cls || eixoClass(x.eixo)}"></span>${esc(x.txt)}</span></button></li>`; }).join('')}</ol>` : '<p class="small muted">Nada agendado.</p>'}
    <a class="seta" href="#agenda">Ver o mês inteiro na agenda →</a>
  </section>
  ${(() => { const pb = probatorio(); const pdi = live('cursos').filter(c => c.obrigatorio && c.situacao !== 'Concluído'); return today() > pb.fim ? '' : `<a class="bloco prob-mini" href="#cursos"><span class="eyebrow">Estágio probatório</span><h2 class="bloco-titulo">${pb.atual ? pb.atual.n + 'º ciclo' : 'Homologação'} · mês ${pb.mes} de 36</h2><span class="prog" aria-hidden="true"><span style="width:${pb.pct}%"></span></span><p class="small muted">${pdi.length ? pdi.length + ' curso' + (pdi.length > 1 ? 's' : '') + ' exigido' + (pdi.length > 1 ? 's' : '') + ' em aberto.' : 'Cursos exigidos em dia.'}</p><span class="seta">Ver cursos e prazos →</span></a>`; })()}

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
      body: [(() => { const ts = trocasDe(o.id); const u = ts[0]; const pl = ts.filter(t => t.status === 'Para ler').length; return `<a class="btn small primary" href="#orientando/${esc(o.id)}">Histórico de documentos (${ts.length})</a>${u ? `<p class="small muted">Última troca: ${u.direcao === 'Enviei' ? 'você enviou' : 'você recebeu'} em ${esc(fmtDate(u.data))}${pl ? ` · <strong>${pl} para ler</strong>` : ''}</p>` : ''}`; })(), o.fase === 'Correções finais' ? `<button class="btn small primary" type="button" data-act="correcoesOk" data-col="orientandos" data-id="${esc(o.id)}">Correções aprovadas: concluir orientação</button>` : '', o.tema ? `<p class="small"><strong>Tema:</strong> ${esc(o.tema)}</p>` : '', o.prazoDefesa ? `<p class="small"><strong>Defesa:</strong> ${esc(fmtDate(o.prazoDefesa))}</p>` : '']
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
// Orientação só conta como concluída depois que as correções finais forem aprovadas.
function orientEncerrado(o) { return o.situacao === 'Desligado' || (o.situacao === 'Concluído' && o.fase !== 'Correções finais'); }
function vLista(col) {
  const recs = live(col).sort(ORDEM[col]);
  const back = col === 'orientandos' ? '' : '<a class="small" href="#mais">‹ Mais</a>';
  const ativos = col === 'orientandos' ? recs.filter(r => !orientEncerrado(r)) : recs;
  const outros = col === 'orientandos' ? recs.filter(r => orientEncerrado(r)) : [];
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
  <button type="button" class="btn primary" data-act="novo">${esc(SCHEMAS[col].novo)}</button>
  <div class="list ${col === 'orientandos' ? 'pessoas' : ''}">${ativos.map(card).join('') || '<div class="empty">Nada cadastrado. Toque na sombrinha para adicionar.</div>'}</div>
  ${outros.length ? `<details class="arquivo"><summary>Concluídos e desligados (${outros.length})</summary><div class="list">${outros.map(card).join('')}</div></details>` : ''}`;
}

function vMais() {
  const ic = {
    dossie: '<path d="M4 6h6l2 2h8v11H4z"/>',
    projetos: '<path d="M4 18 10 8l4 6 2-3 4 7z"/>',
    producao: '<path d="M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4"/>',
    metas: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>',
    agenda: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="8.5" cy="14.5" r="1"/>',
    cursos: '<path d="M3 9.5 12 5l9 4.5-9 4.5z"/><path d="M7 11.5V16c1.5 1.4 3.2 2 5 2s3.5-.6 5-2v-4.5M21 9.5V15"/>',
    materiais: '<path d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z"/><path d="M12 6v13.5"/>',
    config: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>'
  };
  Object.assign(ic, {
    relatorio: '<path d="M6 3h9l3 3v15H6z"/><path d="M9 15v3M12 12v6M15 9v9"/>',
    posgrad: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
    editais: '<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/><circle cx="18" cy="18" r="3.2"/>',
    convites: '<path d="M3 7h18v11H3z"/><path d="m3 7 9 6 9-6"/>',
    funcional: '<path d="M4 8h16v12H4z"/><path d="M9 8V5h6v3M4 13h16"/>'
  });
  const tile = (h, l, n, cls) => `<a class="ladrilho ${cls}" href="#${h}"><svg viewBox="0 0 24 24" aria-hidden="true">${ic[h]}</svg><span class="l">${l}</span>${n !== '' && n !== 0 ? `<span class="n">${n}</span>` : ''}</a>`;
  const convAbertos = live('convites').filter(c => c.situacao === 'Aguardando resposta').length;
  const edAbertos = live('editais').filter(e => !ED_FEITO.includes(e.situacao) && e.prazo && daysUntil(e.prazo) <= 30).length;
  return `
  <div class="view-head"><h1 class="titulo-secao">Mais</h1></div>
  <h2 class="grupo">Dia a dia</h2>
  <nav class="ladrilhos" aria-label="Dia a dia">
    ${tile('agenda', 'Agenda do mês', eventosAgenda(isoDay(today()), isoDay(addDias(today(), 7))).filter(e => !e.feito && e.cls !== 'evaula').length || '', 'l-roxo grande')}
    ${tile('convites', 'Convites', convAbertos || '', 'l-roxo')}
    ${tile('editais', 'Editais e prazos', edAbertos || '', 'l-vermelho')}
  </nav>
  <h2 class="grupo">Ensino</h2>
  <nav class="ladrilhos" aria-label="Ensino">
    ${tile('materiais', 'Disciplinas, horário e materiais', live('disciplinas').filter(d => d.situacao !== 'Encerrada').length, 'l-lima grande')}
  </nav>
  <h2 class="grupo">Pesquisa e pós-graduação</h2>
  <nav class="ladrilhos" aria-label="Pesquisa">
    ${tile('posgrad', 'Painel da pós-graduação', '', 'l-verde grande')}
    ${tile('producao', 'Produção', live('producao').length, 'l-vermelho')}
    ${tile('projetos', 'Projetos e vínculos', live('projetos').length, 'l-verde')}
  </nav>
  <h2 class="grupo">Carreira</h2>
  <nav class="ladrilhos" aria-label="Carreira">
    ${tile('cursos', 'Cursos e probatório', live('cursos').filter(c => c.situacao !== 'Concluído').length, 'l-laranja')}
    ${tile('funcional', 'Vida funcional', '', 'l-amarelo')}
    ${tile('dossie', 'Dossiê de progressão', '', 'l-laranja')}
    ${tile('relatorio', 'Relatório anual', '', 'l-laranja')}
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
    <h2>Seu nome</h2>
    <div class="field"><label for="cNome">Como o app chama você na saudação</label><input id="cNome" type="text" value="${esc((S.config && S.config.nome) || '')}"></div>
    <div><button class="btn" type="button" data-act="salvarNome">Salvar nome</button></div>
  </section>
  <section class="panel">
    <h2>Estágio probatório</h2>
    <div class="field"><label for="cExerc">Início do exercício no cargo</label><input id="cExerc" type="date" value="${esc((S.config && S.config.inicioExercicio) || '')}">
      <span class="hint">Base para os três ciclos e os prazos que aparecem na agenda.</span></div>
    <div><button class="btn" type="button" data-act="salvarExerc">Salvar data</button></div>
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
  } else if (col === 'cursos') {
    const ch = Number(r.cargaHoraria) || 0;
    onde = 'Formação › Formação complementar › ' + (ch && ch >= 360 ? 'Aperfeiçoamento' : 'Curso de curta duração');
    add('Nome do curso', r.nome); add('Instituição', r.plataforma); add('Carga horária', ch ? ch + ' horas' : '');
    add('Ano de início', ano(r.inicio) || ano(r.conclusao)); add('Ano de conclusão', ano(r.conclusao));
    dica = 'No Lattes, menu "Formação", item "Formação complementar". Cursos com menos de 360 h entram como "Curso de curta duração".';
  } else if (col === 'orientandos') {
    const concluida = r.situacao === 'Concluído';
    const nat = { 'Mestrado': 'Dissertação de mestrado', 'Doutorado': 'Tese de doutorado', 'Especialização': 'Monografia de conclusão de curso de aperfeiçoamento/especialização', 'Iniciação científica': 'Iniciação científica', 'Trabalho de conclusão de curso': 'Trabalho de conclusão de curso de graduação', 'Pós-doutorado': 'Supervisão de pós-doutorado', 'Coorientação': 'Dissertação de mestrado' }[r.nivel] || '';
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
  for (const o of live('orientandos')) if (!o.lattes && o.situacao === 'Concluído' && o.fase !== 'Correções finais') f.push(['orientandos', o.id]);
  for (const c of live('cursos')) if (!c.lattes && c.situacao === 'Concluído') f.push(['cursos', c.id]);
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
  const opts = typeof f.options === 'function' ? f.options() : (f.options || []);
  if (f.type === 'chips') {
    return `<fieldset class="field chips-field" id="${id}"><legend>${esc(f.label)}${f.req ? ' *' : ''}</legend><div class="chips">${opts.map((o, i) =>
      `<label class="chip-radio"><input type="radio" name="${f.k}" value="${esc(o)}" ${String(v) === o ? 'checked' : ''}${req && i === 0 ? ' required' : ''}><span>${f.k === 'eixo' ? `<span class="dot ${eixoClass(o)}"></span>` : ''}${esc(o)}</span></label>`).join('')}</div></fieldset>`;
  }
  if (f.type === 'textarea') input = `<textarea id="${id}" name="${f.k}"${req} rows="${f.basic ? 3 : 2}" placeholder="${esc(f.ph || '')}">${esc(v)}</textarea>`;
  else if (f.type === 'select') input = `<select id="${id}" name="${f.k}"${req}><option value="">Escolha</option>${opts.map(o => { const ov = typeof o === 'object' ? o.v : o, ol = typeof o === 'object' ? o.l : o; return `<option value="${esc(ov)}" ${String(v) === String(ov) ? 'selected' : ''}>${esc(ol)}</option>`; }).join('')}</select>`;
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
function presetDaView() {
  const v = currentView();
  if (v === 'agenda') return { data: agendaSel || isoDay(today()) };
  if (v === 'disciplina') { const d = live('disciplinas').find(x => x.id === discAtual); return { disciplinaId: discAtual, semestre: d && d.semestre || '' }; }
  if (v === 'cursos') return { obrigatorio: false };
  if (v === 'convites') return { recebido: isoDay(today()) };
  if (v === 'orientando') return { orientandoId: oriAtual, data: isoDay(today()), direcao: 'Recebi', status: 'Só registro' };
  return {};
}
function openForm(col, id, preset) {
  const sch = SCHEMAS[col];
  const rec = id ? S[col].find(r => r.id === id) : null;
  editCtx = { col, id: rec ? rec.id : null };
  armedDelete = false;
  const vals = Object.assign({}, preset || {}, rec || {});
  if (!rec) editCtx.extra = Object.assign({}, preset || {});
  if (!rec && col === 'atividades') vals.data = isoDay(new Date());
  const basicos = sch.fields.filter(f => f.basic), extras = sch.fields.filter(f => !f.basic);
  let html = '';
  if (!rec && col === 'atividades') html += `<div class="ler-arquivo"><button type="button" class="btn ler" data-act="lerArquivo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h4"/></svg><span><strong>Tem um print ou PDF?</strong><br><span class="small">Envie e eu preencho o que der para ler.</span></span></button><input type="file" id="fileLeitura" accept="image/*,application/pdf" hidden><div id="leitura" class="leitura" hidden aria-live="polite"></div></div>`;
  html += camposHTML(basicos, vals);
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
  const arquivo = editCtx.arquivo || null;
  const sch = SCHEMAS[col];
  const base = id ? Object.assign({}, S[col].find(r => r.id === id)) : Object.assign({}, editCtx.extra || {}, { id: uid(), criado: now() });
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
  if (col === 'compromissos' && base.dataFim && base.dataFim < base.data) { toast('O dia final está antes do dia de início.'); return; }
  if (col === 'cursos' && base.situacao === 'Concluído' && !base.conclusao) base.conclusao = isoDay(today());
  if (col === 'atividades' && base.dataFim && base.data && base.dataFim < base.data) { toast('A data de término está antes da data de início.'); return; }
  if (col === 'atividades' && !id && !base.comprovanteStatus) base.comprovanteStatus = 'Pendente';
  upsert(col, base);
  closeForm();
  await commit();
  if (arquivo && col === 'atividades') {
    if (hasToken() && navigator.onLine) { anexarId = base.id; arquivoCtx = null; await uploadComprovante(arquivo); }
    else toast('Registrado. Para guardar o arquivo no Drive, toque em Sincronizar e depois em "Anexar comprovante".', 8000);
    return;
  }
  if (arquivo && col === 'cursos') {
    if (hasToken() && navigator.onLine) await enviarArquivoGenerico({ col: 'cursos', id: base.id }, arquivo);
    else toast('Curso salvo. Conecte o Drive para guardar o certificado.', 7000);
    return;
  }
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
  if (act === 'novo') { ev.preventDefault(); openForm(colDaView(), null, presetDaView()); }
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
  else if (act === 'diaAgenda') { agendaSel = t.dataset.d; render(); }
  else if (act === 'novoCompromisso') { prepAgenda(); openForm('compromissos', null, { data: agendaSel }); }
  else if (act === 'lerArquivo') { const i = $('#fileLeitura'); if (i) { i.value = ''; i.click(); } }
  else if (act === 'irCampo') { const el = document.getElementById('f_' + t.dataset.k) || document.querySelector(`#modalBody input[name="${t.dataset.k}"]`); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => el.focus(), 250); } }
  else if (act === 'leituraIgnorarDup') { const a = t.closest('.leitura-alerta'); if (a) a.remove(); }
  else if (act === 'leituraAnexarEm') {
    const f = editCtx && editCtx.arquivo; const alvo = t.dataset.id; closeForm();
    if (!f) return;
    if (!hasToken()) { const ok = await connect(); if (!ok) return; }
    anexarId = alvo; arquivoCtx = null; await uploadComprovante(f);
  }
  else if (act === 'leituraCurso') {
    const f = editCtx && editCtx.arquivo; const sug = editCtx && editCtx.leitura && editCtx.leitura.curso; closeForm();
    openForm('cursos', null, Object.assign({ certificadoStatus: 'Pendente' }, sug || {}));
    if (editCtx) editCtx.arquivo = f;
  }
  else if (act === 'mesAgenda') {
    const n = Number(t.dataset.n);
    if (n === 0) { const h = today(); agendaMes = new Date(h.getFullYear(), h.getMonth(), 1); agendaSel = isoDay(h); }
    else { agendaMes = new Date(agendaMes.getFullYear(), agendaMes.getMonth() + n, 1); agendaSel = isoDay(agendaMes); }
    render();
  }
  else if (act === 'abrirOri') { const r = S.trocas.find(x => x.id === t.dataset.id); if (r) location.hash = 'orientando/' + r.orientandoId; }
  else if (act === 'trocaUpload') trocaUpload();
  else if (act === 'trocaDrive') abrirBuscaDrive();
  else if (act === 'buscaIr') buscarDrive();
  else if (act === 'buscaFechar') $('#buscaDlg').close();
  else if (act === 'usarDrive') {
    $('#buscaDlg').close();
    openForm('trocas', null, { orientandoId: oriAtual, data: t.dataset.mod || isoDay(today()), direcao: 'Recebi', status: 'Só registro', titulo: t.dataset.nome.replace(/\.[a-z0-9]+$/i, ''), arquivoNome: t.dataset.nome, link: t.dataset.link, driveId: t.dataset.id, origem: 'Drive' });
  }
  else if (act === 'trocaLida') mudar('trocas', t.dataset.id, { status: 'Lido e devolvido', devolvido: isoDay(today()) }, 'Marcado como devolvido.');
  else if (act === 'trocaResponder') { const r = S.trocas.find(x => x.id === t.dataset.id); if (r) trocaUpload({ direcao: 'Enviei', status: 'Só registro', etapa: r.etapa || '', respostaA: r.id, titulo: 'Minhas correções: ' + r.titulo }); }
  else if (act === 'oriEtapa') { oriEtapa = t.dataset.e; render(); }
  else if (act === 'convAceitar') aceitarConvite(t.dataset.id);
  else if (act === 'convRecusar') mudar('convites', t.dataset.id, { situacao: 'Recusado', respondido: isoDay(today()) }, 'Recusado. Tempo protegido.');
  else if (act === 'salvarLimite') { const v = Number($('#cLimite').value); if (!(v > 0)) { toast('Informe um número.'); return; } S.config = Object.assign({}, S.config, { limiteConvites: v, upd: now() }); await commit('Limite salvo.'); }
  else if (act === 'editalFeito') editalFeito(t.dataset.id);
  else if (act === 'funcSolicitado') mudar('funcional', t.dataset.id, { situacao: 'Solicitado' }, 'Marcado como solicitado.');
  else if (act === 'irPosgrad') location.hash = 'posgrad';
  else if (act === 'quad') { quadIni = Number(t.dataset.q); render(); }
  else if (act === 'relAno') { relAno = t.dataset.a; render(); }
  else if (act === 'relDoc') relatorioDoc();
  else if (act === 'relCopiar') { if (await copiarTexto(textoRelatorio(relAno))) toast('Texto copiado.'); else toast('Não consegui copiar.'); }
  else if (act === 'correcoesOk') mudar('orientandos', t.dataset.id, { situacao: 'Concluído', fase: 'Concluído' }, 'Orientação concluída. Já entra na fila do Lattes.');
  else if (act === 'compFeito') mudar('compromissos', t.dataset.id, { feito: true }, 'Resolvido.');
  else if (act === 'concluirCurso') { const c = S.cursos.find(x => x.id === t.dataset.id); if (c) mudar('cursos', c.id, { situacao: 'Concluído', conclusao: c.conclusao || isoDay(today()), horasFeitas: c.cargaHoraria || c.horasFeitas || '' }, 'Curso concluído. Anexe o certificado quando chegar.'); }
  else if (act === 'comecarCurso') { const c = S.cursos.find(x => x.id === t.dataset.id); if (c) mudar('cursos', c.id, { situacao: 'Em andamento', inicio: c.inicio || isoDay(today()) }, 'Bom começo.'); }
  else if (act === 'certNaoAplica') mudar('cursos', t.dataset.id, { certificadoStatus: 'Não se aplica' }, 'Ok, sem certificado.');
  else if (act === 'anexarCert') startArquivo({ col: 'cursos', id: t.dataset.id });
  else if (act === 'anexarMaterial') startArquivo({ col: 'materiais', id: t.dataset.id });
  else if (act === 'enviarMaterial') startArquivo({ col: 'materiais', id: null, disciplinaId: discAtual });
  else if (act === 'novaDisciplina') openForm('disciplinas', null, { situacao: 'Em andamento' });
  else if (act === 'tipoMat') { discTipo = t.dataset.t; render(); }
  else if (act === 'irCursos') location.hash = 'cursos';
  else if (act === 'editarExercicio') { location.hash = 'config'; setTimeout(() => { const e = $('#cExerc'); if (e) e.focus(); }, 80); }
  else if (act === 'salvarNome') { S.config = Object.assign({}, S.config, { nome: $('#cNome').value.trim(), upd: now() }); await commit('Nome salvo.'); }
  else if (act === 'salvarExerc') {
    const v = $('#cExerc').value;
    if (!v) { toast('Informe a data de início do exercício.'); return; }
    S.config = Object.assign({}, S.config, { inicioExercicio: v, upd: now() });
    await commit('Data do estágio probatório salva.');
  }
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
  else if (id === 'fileComprovante') {
    if (arquivoCtx) { const c = arquivoCtx; arquivoCtx = null; if (c.col === 'trocas') enviarArquivoTroca(c, ev.target.files[0]); else enviarArquivoGenerico(c, ev.target.files[0]); }
    else uploadComprovante(ev.target.files[0]);
  }
  else if (id === 'fileFoto') salvarFoto(ev.target.files[0]);
  else if (id === 'fileLeitura') lerArquivoNoForm(ev.target.files[0]);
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
$('#modal').addEventListener('close', () => { if (!$('#modal').open) editCtx = null; });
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
