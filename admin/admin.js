// Editor do site. Os textos da pessoa entram sempre por value ou textContent, nunca como HTML.
'use strict';

const $ = (seletor, base = document) => base.querySelector(seletor);
const inicio = JSON.parse($('#dados').textContent);
const limites = inicio.limites;
let versao = inicio.versao;
let csrf = inicio.csrf;

/* ---------- montar elementos ---------- */

function el(tag, atributos = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (nome.startsWith('on')) no.addEventListener(nome.slice(2), valor);
    else if (nome === 'value') no.value = valor;
    else no.setAttribute(nome, valor === true ? '' : valor);
  }
  no.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return no;
}

function icone(nome) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const uso = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  svg.setAttribute('class', 'icone');
  svg.setAttribute('aria-hidden', 'true');
  uso.setAttribute('href', `#i-${nome}`);
  svg.append(uso);
  return svg;
}

const botao = (texto, desenho, aoClicar, extra = {}) =>
  el('button', { type: 'button', class: 'botao', onclick: aoClicar, ...extra }, desenho && icone(desenho), texto);

const botaoIcone = (verbo, desenho, aoClicar, extra = {}) =>
  el('button', { type: 'button', class: 'so-icone', 'data-verbo': verbo, onclick: aoClicar, ...extra }, icone(desenho));

// O botão só de ícone diz a quem se refere ("Subir pandas"), mesmo quando o nome muda
function rotular(base, nome) {
  for (const b of base.querySelectorAll('[data-verbo]')) {
    if (b.closest('li') !== base) continue;
    b.title = `${b.dataset.verbo} ${nome}`;
    b.setAttribute('aria-label', b.title);
  }
  return base;
}

const anunciar = (texto) => { $('#anuncio').textContent = texto; };

/* ---------- estado ---------- */

let contador = 0;
// Cada item ganha um número fixo, para o erro e o foco acharem o campo depois de reordenar
const embrulhar = (dados) => ({ id: ++contador, dados, removido: false });
const vivos = (lista) => lista.filter((item) => !item.removido);

let estado;
const erros = new Map(); // id do campo -> mensagem
const aberto = {}; // seção -> id do item aberto

function carregar(conteudo) {
  estado = structuredClone(conteudo);
  for (const nome of ['habilidades', 'projetos', 'certificados', 'jogos']) estado[nome] = estado[nome].map(embrulhar);
  // Antes o nível era um só, de 1 a 4, para a habilidade inteira.
  for (const { dados } of estado.habilidades) dados.tecnologias = dados.tecnologias.map((t) => embrulhar({ ...t, nivel: t.nivel ?? (dados.nivel >= 3 ? 2 : 1) }));
  for (const { dados } of estado.projetos) dados.tecnologias = dados.tecnologias.join(', ');
  for (const { dados } of estado.certificados) [dados.ano = '', dados.mes = ''] = dados.data.split('-');
}

const separar = (texto) => texto.split(',').map((t) => t.trim()).filter(Boolean);

// Volta ao formato do arquivo conteudo.json
function montar() {
  return {
    perfil: estado.perfil,
    habilidades: vivos(estado.habilidades).map(({ dados: d }) => ({
      nome: d.nome, descricao: d.descricao, tecnologias: vivos(d.tecnologias).map((t) => t.dados),
    })),
    projetos: vivos(estado.projetos).map(({ dados: d }) => ({ ...d, tecnologias: separar(d.tecnologias) })),
    certificados: vivos(estado.certificados).map(({ dados: d }) => ({
      titulo: d.titulo, instituicao: d.instituicao, data: d.ano || d.mes ? `${d.ano}-${d.mes}` : '', imagem: d.imagem, link: d.link,
    })),
    jogos: vivos(estado.jogos).map((j) => j.dados),
  };
}

carregar(inicio.conteudo);
let salvo = JSON.stringify(montar());
let salvando = false;
let enviando = 0; // imagens a caminho
const mudou = () => JSON.stringify(montar()) !== salvo;

/* ---------- barra de salvar ---------- */

const barra = { estado: $('#estado'), salvar: $('#salvar'), conflito: $('#conflito') };
const desenhos = { salvo: 'certo', pendente: 'editar', salvando: 'espera', erro: 'alerta' };
let falhou = false; // mantém o erro à vista até a próxima tentativa ou mudança

function mostrarEstado(tipo, texto) {
  if (barra.estado.dataset.texto === tipo + texto) return;
  barra.estado.dataset.texto = tipo + texto;
  barra.estado.dataset.estado = tipo;
  barra.estado.replaceChildren(icone(desenhos[tipo]), el('span', {}, texto));
}

function atualizarBarra() {
  if (salvando) return mostrarEstado('salvando', 'Salvando');
  if (falhou) return;
  if (enviando) return mostrarEstado('salvando', 'Enviando imagem');
  if (mudou()) mostrarEstado('pendente', 'Alterações não salvas');
  else mostrarEstado('salvo', 'Tudo salvo');
}

function houveMudanca() {
  falhou = false;
  usou = Date.now();
  atualizarBarra();
}

function mostrarFalha(texto) {
  falhou = true;
  mostrarEstado('erro', texto);
}

/* ---------- conversa com o servidor ---------- */

class ErroServidor extends Error {
  constructor(mensagem, http, dados = {}) { super(mensagem); this.http = http; this.dados = dados; }
}

async function pedir(acao, corpo) {
  const formulario = corpo instanceof FormData;
  let resposta;
  try {
    resposta = await fetch(`api.php?acao=${acao}`, corpo === undefined ? { cache: 'no-store' } : {
      method: 'POST',
      headers: { 'X-CSRF': csrf, ...(formulario ? {} : { 'Content-Type': 'application/json' }) },
      body: formulario ? corpo : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroServidor('Sem resposta do servidor. Confira a internet e tente de novo.', 0);
  }
  let dados = null;
  try { dados = await resposta.json(); } catch { /* resposta que não é do editor */ }
  if (dados?.csrf) csrf = dados.csrf;
  if (!resposta.ok || !dados) {
    const reserva = resposta.status === 413 ? 'O envio é grande demais para este servidor.' : `O servidor respondeu com um erro (${resposta.status}). Espere um pouco e tente de novo.`;
    throw new ErroServidor(dados?.erro ?? reserva, resposta.status, dados ?? {});
  }
  return dados;
}

async function salvar() {
  if (salvando) return;
  // Ctrl+S com o cursor num campo: arruma e confere esse campo antes, sem tirar o cursor dele
  if (document.activeElement?.matches('[data-entrada]')) document.activeElement.dispatchEvent(new Event('blur'));
  if (enviando) return mostrarFalha('Espere a imagem terminar de enviar e salve de novo.');
  if (!mudou() && !falhou) return anunciar('Tudo já está salvo.');
  falhou = false;
  salvando = true;
  barra.conflito.hidden = true;
  barra.salvar.setAttribute('aria-disabled', 'true');
  atualizarBarra();
  const conteudo = montar();
  const enviado = JSON.stringify(conteudo);
  try {
    const resposta = await pedir('salvar', { versao, conteudo });
    versao = resposta.versao;
    trocarErros({});
    if (JSON.stringify(montar()) === enviado) receberSalvo(resposta.conteudo, enviado);
    else salvo = enviado; // a pessoa continuou escrevendo enquanto salvava
  } catch (erro) {
    salvando = false;
    tratarFalha(erro);
  } finally {
    salvando = false;
    barra.salvar.removeAttribute('aria-disabled');
    atualizarBarra();
  }
}

// O servidor pode ter ajustado algo (espaços, https://). A tela passa a mostrar o que ficou gravado.
function receberSalvo(conteudo, enviado) {
  const posicoes = Object.fromEntries(Object.keys(LISTAS).map((n) => [n, vivos(estado[n]).findIndex((i) => i.id === aberto[n])]));
  const tinhaRemovido = Object.keys(LISTAS).some((n) => estado[n].some((i) => i.removido || i.dados.tecnologias?.some?.((t) => t.removido)));
  if (JSON.stringify(conteudo) !== enviado || tinhaRemovido) {
    const focado = document.activeElement?.closest('main') ? caminhoDoFoco() : null;
    carregar(conteudo);
    for (const [nome, posicao] of Object.entries(posicoes)) aberto[nome] = estado[nome][posicao]?.id;
    desenharTudo();
    if (focado) focarCaminho(focado);
  }
  salvo = JSON.stringify(montar());
}

function tratarFalha(erro) {
  if (erro.http === 401) {
    mostrarFalha('Sessão encerrada. Entre de novo para salvar.');
    $('#reentrar').showModal();
    return;
  }
  if (erro.http === 403 && erro.dados.csrf === false) {
    // O código de segurança mudou em outra aba: pega o novo e deixa tentar de novo
    pedir('sessao').catch(() => {});
    return mostrarFalha('A sessão foi renovada em outra aba. Toque em Salvar de novo.');
  }
  mostrarFalha(erro.http === 409 ? 'Não foi salvo' : erro.message);
  if (erro.http === 409) mostrarConflito(erro.dados.versao);
  if (erro.dados.erros) {
    trocarErros(erro.dados.erros);
    focarCaminho(Object.keys(erro.dados.erros)[0]);
  }
}

function mostrarConflito(nova) {
  barra.conflito.replaceChildren(
    el('p', {}, el('strong', {}, 'O site foi salvo em outra aba ou aparelho.'), ' Ficar com a sua grava por cima da outra. Abrir a de lá descarta o que você mudou aqui.'),
    el('div', { class: 'linha-botoes' },
      botao('Ficar com a minha', null, () => { versao = nova; barra.conflito.hidden = true; salvar(); }),
      botao('Abrir a versão de lá', null, () => { salvo = JSON.stringify(montar()); location.reload(); })),
  );
  barra.conflito.hidden = false;
}

// Enquanto a pessoa usa o editor, a sessão não vence. Parou de usar, vence em 2 horas.
let usou = Date.now();
setInterval(() => { if (Date.now() - usou < 6e5) pedir('sessao').catch(() => {}); }, 6e5);

/* ---------- campos ---------- */

function mudarErro(id, mensagem) {
  if (mensagem) erros.set(id, mensagem); else erros.delete(id);
  const caixa = $(`#caixa-${id}`);
  if (!caixa) return;
  const entrada = $('[data-entrada]', caixa);
  const aviso = $('.erro', caixa);
  entrada.toggleAttribute('aria-invalid', false);
  if (mensagem) entrada.setAttribute('aria-invalid', 'true');
  aviso.replaceChildren(...(mensagem ? [icone('alerta'), el('span', {}, mensagem)] : []));
  aviso.hidden = !mensagem;
}

/**
 * Caixa de um campo: rótulo, dica, entrada e erro.
 * dados[chave] é atualizado a cada tecla. conferir(valor) devolve um erro ao sair do campo.
 */
function campo(id, rotulo, dados, chave, { dica, max, linhas, tipo = 'text', conferir, arrumar, aoMudar, ...extra } = {}) {
  const descricao = [dica && `dica-${id}`, `erro-${id}`].filter(Boolean).join(' ');
  const entrada = el(linhas ? 'textarea' : 'input', {
    id, 'data-entrada': true, rows: linhas, type: linhas ? null : tipo, maxlength: max, 'aria-describedby': descricao,
    'aria-invalid': erros.has(id) ? 'true' : null, value: dados[chave], ...extra,
  });
  entrada.addEventListener('input', () => {
    dados[chave] = entrada.value;
    if (erros.has(id)) mudarErro(id, conferir ? conferir(arrumar ? arrumar(entrada.value) : entrada.value) : '');
    aoMudar?.();
    houveMudanca();
  });
  entrada.addEventListener('blur', () => {
    const certo = arrumar ? arrumar(entrada.value) : entrada.value;
    if (certo !== entrada.value) { entrada.value = dados[chave] = certo; houveMudanca(); }
    if (conferir) mudarErro(id, conferir(certo));
  });
  return caixaCampo(id, el('label', { for: id }, rotulo), dica, entrada);
}

function caixaCampo(id, rotulo, dica, ...conteudo) {
  const mensagem = erros.get(id);
  return el('div', { class: 'campo', id: `caixa-${id}` },
    rotulo,
    dica && el('p', { class: 'dica', id: `dica-${id}` }, dica),
    ...conteudo,
    el('p', { class: 'erro', id: `erro-${id}`, hidden: !mensagem }, mensagem && icone('alerta'), mensagem && el('span', {}, mensagem)));
}

// "github.com/artur" vira "https://github.com/artur"
const arrumarLink = (v) => (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]\S*)?$/i.test(v.trim()) ? `https://${v.trim()}` : v.trim());
const conferirLink = (v) => (v === '' || /^https?:\/\/[^\s/?#@:<>"'\\]+(:\d{1,5})?([/?#][^\s<>"'\\]*)?$/i.test(v) ? '' : 'Este link não parece certo. Cole o endereço completo, começando com https://');
const conferirEmail = (v) => (v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Este e-mail não parece certo. Exemplo: nome@email.com');
const campoLink = (id, rotulo, dados, chave, extra = {}) =>
  campo(id, rotulo, dados, chave, { max: limites.link, tipo: 'url', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', arrumar: arrumarLink, conferir: conferirLink, ...extra });

const emMb = (bytes) => `${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

/** Envio de imagem com prévia. A imagem só aparece no site depois de salvar. */
function campoImagem(id, rotulo, dados, chave, { dica, formato = '', aoMudar } = {}) {
  const previa = el('div', { class: `previa ${formato}` });
  const seletor = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
  const enviar = botao('', null, () => { if (enviar.getAttribute('aria-disabled') !== 'true') seletor.click(); }, { id, 'data-entrada': true, 'aria-describedby': `dica-${id} erro-${id}` });
  const tirar = botao('Tirar imagem', null, () => { dados[chave] = ''; mudarErro(id, ''); mostrar(); aoMudar?.(); houveMudanca(); enviar.focus(); });

  function mostrar() {
    const caminho = dados[chave];
    const vazio = (texto) => el('p', {}, icone('imagem'), texto);
    if (caminho) {
      const foto = el('img', { src: `../${caminho}`, alt: `Prévia: ${rotulo.toLowerCase()}` });
      foto.addEventListener('error', () => previa.replaceChildren(vazio('Imagem não encontrada')));
      previa.replaceChildren(foto);
    } else previa.replaceChildren(vazio('Sem imagem'));
    enviar.replaceChildren(icone('enviar'), caminho ? 'Trocar imagem' : 'Enviar imagem');
    tirar.hidden = !caminho;
  }

  seletor.addEventListener('change', async () => {
    const arquivo = seletor.files[0];
    seletor.value = '';
    if (!arquivo) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type)) return mudarErro(id, 'Escolha uma imagem JPG, PNG ou WebP.');
    if (arquivo.size > inicio.pesoImagem) return mudarErro(id, `A imagem tem ${emMb(arquivo.size)} e o limite é ${emMb(inicio.pesoImagem)}. Diminua o tamanho e envie de novo.`);
    mudarErro(id, '');
    enviando++;
    enviar.setAttribute('aria-disabled', 'true');
    enviar.replaceChildren(icone('espera'), 'Enviando');
    houveMudanca();
    const pacote = new FormData();
    pacote.append('imagem', arquivo);
    let mensagem = '';
    try {
      dados[chave] = (await pedir('imagem', pacote)).caminho;
      anunciar('Imagem enviada. Salve para ela aparecer no site.');
    } catch (erro) {
      mensagem = erro.message;
      if (erro.http === 401) $('#reentrar').showModal();
    }
    enviando--;
    enviar.removeAttribute('aria-disabled');
    mudarErro(id, mensagem);
    mostrar();
    aoMudar?.();
    houveMudanca();
  });

  mostrar();
  return caixaCampo(id, el('p', { class: 'rotulo' }, rotulo), `${dica ? `${dica} ` : ''}JPG, PNG ou WebP de até ${emMb(inicio.pesoImagem)}.`,
    el('div', { class: 'envio' }, previa, el('div', { class: 'envio-botoes' }, enviar, tirar, seletor)));
}

/* ---------- erros vindos do servidor ("projetos.2.link") ---------- */

function idDoCaminho(caminho) {
  const partes = caminho.split('.');
  if (partes[0] === 'perfil') return `perfil-${partes[1]}`;
  const item = vivos(estado[partes[0]])[partes[1]];
  if (!item) return null;
  if (partes[2] === 'tecnologias' && partes[4]) return `c${vivos(item.dados.tecnologias)[partes[3]]?.id}-${partes[4]}`;
  return `c${item.id}-${partes[2]}`;
}

function trocarErros(novos) {
  const antes = erros.size;
  erros.clear();
  for (const [caminho, mensagem] of Object.entries(novos)) {
    const id = idDoCaminho(caminho);
    if (id) erros.set(id, mensagem);
    else mostrarFalha(mensagem); // erro da lista inteira, sem campo próprio
  }
  if (antes || erros.size) desenharTudo();
}

function focarCaminho(caminho) {
  const [parte, posicao] = caminho.split('.');
  const secao = parte === 'perfil' ? 'sobre' : parte;
  const item = parte !== 'perfil' && vivos(estado[parte])[posicao];
  if (item && aberto[parte] !== item.id) { aberto[parte] = item.id; desenharLista(parte); }
  if (secaoAtual() !== secao) { history.replaceState(null, '', `#${secao}`); mostrarSecao(false); }
  document.getElementById(idDoCaminho(caminho))?.focus();
}

// Caminho do campo em foco, para devolver o foco depois de redesenhar
function caminhoDoFoco() {
  const id = document.activeElement.id;
  if (id.startsWith('perfil-')) return id.replace('-', '.');
  for (const nome of Object.keys(LISTAS)) {
    for (const [i, item] of vivos(estado[nome]).entries()) {
      if (id.startsWith(`c${item.id}-`)) return `${nome}.${i}.${id.split('-')[1]}`;
      for (const [k, t] of (Array.isArray(item.dados.tecnologias) ? vivos(item.dados.tecnologias) : []).entries()) {
        if (id.startsWith(`c${t.id}-`)) return `${nome}.${i}.tecnologias.${k}.${id.split('-')[1]}`;
      }
    }
  }
  return null;
}

/* ---------- Sobre mim ---------- */

function desenharSobre() {
  const p = estado.perfil;
  const c = p.contatos;
  corpoDaSecao('sobre').replaceChildren(
    el('p', { class: 'explica' }, 'O que aparece na apresentação e no contato do site.'),
    el('div', { class: 'bloco' },
      campo('perfil-nome', 'Nome', p, 'nome', { max: limites.nome, autocomplete: 'name' }),
      campo('perfil-chamada', 'Frase de abertura', p, 'chamada', { max: limites.chamada, linhas: 3, dica: 'Uma ou duas frases. É a primeira coisa que a pessoa lê.' }),
      campo('perfil-resumo', 'Sobre você', p, 'resumo', { max: limites.resumo, linhas: 8, dica: 'Deixe uma linha em branco para começar outro parágrafo.' }),
      campoImagem('perfil-foto', 'Sua foto', p, 'foto', { formato: 'quadrada', dica: 'Opcional.' })),
    el('div', { class: 'bloco' },
      el('h2', {}, 'Contatos'),
      el('p', { class: 'explica' }, 'O que ficar vazio não aparece no site.'),
      campoLink('perfil-github', 'GitHub', c, 'github', { dica: 'Exemplo: https://github.com/seu-usuario' }),
      campoLink('perfil-linkedin', 'LinkedIn', c, 'linkedin', { dica: 'Exemplo: https://www.linkedin.com/in/seu-nome' }),
      campoLink('perfil-instagram', 'Instagram', c, 'instagram', { dica: 'Exemplo: https://www.instagram.com/seu-usuario' }),
      campo('perfil-email', 'E-mail', c, 'email', { max: limites.email, tipo: 'email', autocomplete: 'email', arrumar: (v) => v.trim(), conferir: conferirEmail })),
  );
}

/* ---------- listas ---------- */

const NIVEIS = ['Básico', 'Intermediário', 'Avançado'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const juntar = (partes) => partes.filter(Boolean).join(' · ');

const LISTAS = {
  habilidades: {
    um: 'habilidade', adicionar: 'Adicionar habilidade', semNome: 'Habilidade sem nome',
    explica: 'As áreas que você estuda e, dentro de cada uma, as tecnologias que usa. No site, cada área vira uma aba.',
    vazio: 'Nenhuma habilidade ainda',
    convite: 'Comece pela que você mais estuda hoje.',
    novo: () => ({ nome: '', descricao: '', tecnologias: [] }),
    nome: (d) => d.nome,
    resumo: (d) => vivos(d.tecnologias).map((t) => t.dados.nome).filter(Boolean).join(', '),
    campos: (item, k, aoMudar) => [
      campo(k('nome'), 'Nome', item.dados, 'nome', { max: limites.nome, aoMudar, dica: 'Exemplo: Python, Web, Banco de dados.' }),
      campo(k('descricao'), 'O que você faz com ela', item.dados, 'descricao', { max: limites.descricao, linhas: 2 }),
      el('div', { class: 'tecnologias', id: `tec-${item.id}` }, conteudoTecnologias(item, aoMudar)),
    ],
  },
  projetos: {
    um: 'projeto', adicionar: 'Adicionar projeto', semNome: 'Projeto sem título', capa: 'imagem',
    explica: 'Cada projeto aparece no site com a capa e os links. O primeiro da lista aparece primeiro.',
    vazio: 'Escolha seus primeiros projetos',
    convite: 'Importe do GitHub e marque quais entram no site, ou adicione um preenchendo título e link. A capa você envia quando quiser.',
    novo: () => ({ titulo: '', descricao: '', tecnologias: '', imagem: '', link: '', github: '' }),
    nome: (d) => d.titulo,
    resumo: (d) => juntar([separar(d.tecnologias).join(', '), d.link && 'No ar', d.github && 'GitHub', !d.link && !d.github && 'Sem link']),
    campos: (item, k, aoMudar) => [
      campo(k('titulo'), 'Título', item.dados, 'titulo', { max: limites.titulo, aoMudar }),
      campo(k('descricao'), 'Descrição', item.dados, 'descricao', { max: limites.descricao, linhas: 3, dica: 'O que o projeto faz, em uma ou duas frases.' }),
      campo(k('tecnologias'), 'Tecnologias', item.dados, 'tecnologias', { aoMudar, dica: 'Separe com vírgula. Exemplo: Python, SQLite', autocapitalize: 'off' }),
      campoImagem(k('imagem'), 'Capa', item.dados, 'imagem', { aoMudar, dica: 'Um print da tela do projeto, deitado, funciona bem.' }),
      campoLink(k('link'), 'Link do site no ar', item.dados, 'link', { aoMudar, dica: 'O endereço onde o projeto abre, como Vercel, Netlify ou GitHub Pages. Pode ficar vazio.' }),
      campoLink(k('github'), 'Link do GitHub', item.dados, 'github', { aoMudar, dica: 'O endereço do repositório com o código. Pode ficar vazio.' }),
    ],
  },
  certificados: {
    um: 'certificado', adicionar: 'Adicionar certificado', semNome: 'Certificado sem título', capa: 'imagem',
    explica: 'Os cursos que você terminou, com a foto do certificado.',
    vazio: 'Nenhum certificado ainda',
    convite: 'Adicione o primeiro com o título e uma foto.',
    novo: () => ({ titulo: '', instituicao: '', data: '', mes: '', ano: '', imagem: '', link: '' }),
    nome: (d) => d.titulo,
    resumo: (d) => juntar([d.instituicao, d.ano && d.mes && `${MESES[d.mes - 1].toLowerCase()} de ${d.ano}`]),
    campos: (item, k, aoMudar) => [
      campo(k('titulo'), 'Título', item.dados, 'titulo', { max: limites.titulo, aoMudar }),
      campo(k('instituicao'), 'Instituição', item.dados, 'instituicao', { max: limites.instituicao, aoMudar, dica: 'Quem emitiu. Exemplo: SENAI, Udemy, Alura.' }),
      campoData(k('data'), item.dados, aoMudar),
      campoImagem(k('imagem'), 'Foto do certificado', item.dados, 'imagem', { aoMudar, dica: 'Se o certificado é um PDF, envie um print dele.' }),
      campoLink(k('link'), 'Link de verificação', item.dados, 'link', { dica: 'A página da instituição que confirma o certificado. Pode ficar vazio.' }),
    ],
  },
  jogos: {
    um: 'jogo', adicionar: 'Adicionar jogo', semNome: 'Jogo sem nome',
    explica: 'Os jogos que ficam escondidos no site, para quem descobrir.',
    vazio: 'Nenhum jogo ainda',
    convite: 'Adicione um para ter o que descobrir no site.',
    novo: () => ({ nome: '', descricao: '', endereco: '' }),
    nome: (d) => d.nome,
    resumo: (d) => d.endereco,
    campos: (item, k, aoMudar) => [
      campo(k('nome'), 'Nome', item.dados, 'nome', { max: limites.nome, aoMudar }),
      campo(k('descricao'), 'Descrição', item.dados, 'descricao', { max: limites.descricao, linhas: 2 }),
      campo(k('endereco'), 'Endereço do jogo', item.dados, 'endereco', { max: limites.link, aoMudar, autocapitalize: 'off', spellcheck: 'false', arrumar: (v) => v.trim(), dica: 'A pasta do jogo dentro do site (exemplo: games/tetris/) ou um link começando com https://' }),
    ],
  },
};

function campoNivel(id, dados) {
  const escolha = el('select', { id, onchange: () => { dados.nivel = Number(escolha.value); houveMudanca(); } },
    NIVEIS.map((nome, i) => el('option', { value: i + 1 }, nome)));
  escolha.value = dados.nivel;
  return el('div', { class: 'campo' }, el('label', { for: id }, 'Nível'), escolha);
}

function campoData(id, dados, aoMudar) {
  const mudar = (chave) => (evento) => { dados[chave] = evento.target.value.trim(); if (erros.has(id)) mudarErro(id, ''); aoMudar(); houveMudanca(); };
  const mes = el('select', { id, 'data-entrada': true, 'aria-label': 'Mês de conclusão', 'aria-describedby': `erro-${id}`, 'aria-invalid': erros.has(id) ? 'true' : null, onchange: mudar('mes') },
    el('option', { value: '' }, 'Mês'), MESES.map((nome, i) => el('option', { value: String(i + 1).padStart(2, '0') }, nome)));
  mes.value = dados.mes;
  const ano = el('input', { type: 'text', inputmode: 'numeric', maxlength: 4, placeholder: 'Ano', 'aria-label': 'Ano de conclusão', value: dados.ano, oninput: mudar('ano') });
  return caixaCampo(id, el('p', { class: 'rotulo' }, 'Quando terminou'), null, el('div', { class: 'data' }, mes, ano));
}

/* Tecnologias dentro de uma habilidade */
function conteudoTecnologias(item, aoMudar) {
  const lista = item.dados.tecnologias;
  const redesenhar = () => { $(`#tec-${item.id}`).replaceChildren(...conteudoTecnologias(item, aoMudar)); aoMudar(); houveMudanca(); };
  const ativos = vivos(lista);
  return [
    el('h3', {}, 'Tecnologias'),
    el('p', { class: 'dica' }, 'Para cada uma, escolha o nível e diga em poucas palavras o que ela faz. Exemplo: pandas, analisa dados em tabelas.'),
    lista.length ? el('ul', { class: 'lista-tec' }, lista.map((tec) => {
      const nome = () => tec.dados.nome.trim() || 'Tecnologia sem nome';
      if (tec.removido) {
        return el('li', {}, avisoRemovido(tec, nome(), () => { redesenhar(); $(`#c${tec.id}-nome`).focus(); }));
      }
      const posicao = ativos.indexOf(tec);
      const mover = (passo) => () => { if (trocarLugar(lista, tec, passo)) { redesenhar(); focarMover(`tec-${tec.id}`, passo); anunciar(`${nome()}: posição ${vivos(lista).indexOf(tec) + 1} de ${ativos.length}.`); } };
      const linha = el('li', { class: 'tec', id: `tec-${tec.id}` },
        campo(`c${tec.id}-nome`, 'Nome', tec.dados, 'nome', { max: limites.tecnologia, aoMudar: () => { rotular(linha, nome()); aoMudar(); }, autocapitalize: 'off' }),
        campoNivel(`c${tec.id}-nivel`, tec.dados),
        campo(`c${tec.id}-descricao`, 'O que faz', tec.dados, 'descricao', { max: limites.descricao, linhas: 1 }),
        el('div', { class: 'tec-botoes' },
          botaoIcone('Subir', 'subir', mover(-1), { 'data-passo': -1, 'aria-disabled': posicao === 0 ? 'true' : null }),
          botaoIcone('Descer', 'descer', mover(1), { 'data-passo': 1, 'aria-disabled': posicao === ativos.length - 1 ? 'true' : null }),
          botaoIcone('Remover', 'remover', () => { tec.removido = true; redesenhar(); $(`#desfazer-${tec.id}`).focus(); })));
      return rotular(linha, nome());
    })) : null,
    ativos.length < limites.tecnologias && botao('Adicionar tecnologia', 'mais', () => {
      const tec = embrulhar({ nome: '', nivel: 1, descricao: '' });
      lista.push(tec);
      redesenhar();
      $(`#c${tec.id}-nome`).focus();
    }),
  ].filter(Boolean);
}

function avisoRemovido(item, nome, depois) {
  return el('div', { class: 'removido' },
    el('p', {}, el('strong', {}, nome), ' vai sair do site quando você salvar.'),
    botao('Desfazer', null, () => { item.removido = false; depois(); anunciar(`${nome} voltou para a lista.`); }, { id: `desfazer-${item.id}`, 'aria-label': `Desfazer: manter ${nome}` }));
}

// Troca com o vizinho visível. Devolve false quando já está na ponta.
function trocarLugar(lista, item, passo) {
  const ativos = vivos(lista);
  const vizinho = ativos[ativos.indexOf(item) + passo];
  if (!vizinho) return false;
  const a = lista.indexOf(item);
  const b = lista.indexOf(vizinho);
  [lista[a], lista[b]] = [lista[b], lista[a]];
  return true;
}

const focarMover = (id, passo) => $(`#${id} [data-passo="${passo}"]`)?.focus();

const corpoDaSecao = (nome) => {
  const secao = $(`#secao-${nome}`);
  return $(':scope > .corpo', secao) ?? secao.appendChild(el('div', { class: 'corpo' }));
};

function desenharLista(nome) {
  const tipo = LISTAS[nome];
  const lista = estado[nome];
  const ativos = vivos(lista);
  const botoes = el('div', { class: 'linha-botoes' },
    botao(tipo.adicionar, 'mais', () => adicionar(nome), { id: `adicionar-${nome}` }),
    nome === 'projetos' && botao('Importar do GitHub', 'importar', abrirImportar, { id: 'importar', 'aria-expanded': String(!!importar), 'aria-controls': 'painel-importar' }));
  const painel = nome === 'projetos' ? [painelImportar()] : [];
  corpoDaSecao(nome).replaceChildren(
    el('p', { class: 'explica' }, tipo.explica),
    ...(lista.length
      ? [botoes, ...painel, el('ul', { class: 'lista' }, lista.map((item) => desenharItem(nome, item, ativos)))]
      : [el('div', { class: 'vazio' }, el('h2', {}, tipo.vazio), el('p', {}, tipo.convite), botoes), ...painel]),
  );
}

function desenharItem(nome, item, ativos) {
  const tipo = LISTAS[nome];
  const redesenhar = () => { desenharLista(nome); houveMudanca(); };
  const titulo = () => tipo.nome(item.dados).trim() || tipo.semNome;
  if (item.removido) {
    return el('li', {}, avisoRemovido(item, titulo(), () => { redesenhar(); $(`#abrir-${item.id}`).focus(); }));
  }
  const estaAberto = aberto[nome] === item.id;
  const posicao = ativos.indexOf(item);

  const texto = el('span', { class: 'item-texto' });
  const capa = tipo.capa ? el('span', { class: 'item-capa' }) : null;
  const temErro = [...erros.keys()].some((id) => id.startsWith(`c${item.id}-`) || (Array.isArray(item.dados.tecnologias) && item.dados.tecnologias.some((t) => id.startsWith(`c${t.id}-`))));
  let no = null;
  const atualizar = () => {
    const resumo = tipo.resumo(item.dados);
    texto.replaceChildren(el('span', { class: 'item-titulo' }, titulo()), resumo ? el('span', { class: 'item-resumo' }, resumo) : '',
      temErro && !estaAberto ? el('span', { class: 'erro' }, icone('alerta'), 'Precisa de ajuste') : '');
    if (no) rotular(no, titulo());
    if (!capa) return;
    const caminho = item.dados[tipo.capa];
    const foto = caminho && el('img', { src: `../${caminho}`, alt: '', loading: 'lazy' });
    if (foto) foto.addEventListener('error', () => capa.replaceChildren(icone('imagem')));
    if (capa.dataset.caminho !== caminho) capa.replaceChildren(foto || icone('imagem'));
    capa.dataset.caminho = caminho;
  };
  atualizar();

  const mover = (passo) => () => {
    if (!trocarLugar(estado[nome], item, passo)) return;
    redesenhar();
    focarMover(`item-${item.id}`, passo);
    anunciar(`${titulo()}: posição ${vivos(estado[nome]).indexOf(item) + 1} de ${ativos.length}.`);
  };
  const alternar = () => {
    // Fechar um item acima muda a altura da página: mantém este no mesmo ponto da tela
    const antes = $(`#item-${item.id}`).getBoundingClientRect().top;
    aberto[nome] = estaAberto ? null : item.id;
    desenharLista(nome);
    scrollBy({ top: $(`#item-${item.id}`).getBoundingClientRect().top - antes, behavior: 'instant' });
    $(`#abrir-${item.id}`).focus({ preventScroll: true });
  };

  no = el('li', { class: `item${estaAberto ? ' item-aberto' : ''}`, id: `item-${item.id}` },
    el('div', { class: 'item-topo' },
      el('button', { type: 'button', class: 'item-abrir', id: `abrir-${item.id}`, 'aria-expanded': String(estaAberto), 'aria-controls': estaAberto ? `form-${item.id}` : null, onclick: alternar }, icone('abrir'), capa, texto),
      botaoIcone('Subir', 'subir', mover(-1), { 'data-passo': -1, 'aria-disabled': posicao === 0 ? 'true' : null }),
      botaoIcone('Descer', 'descer', mover(1), { 'data-passo': 1, 'aria-disabled': posicao === ativos.length - 1 ? 'true' : null })),
    estaAberto && el('div', { class: 'item-form', id: `form-${item.id}` },
      tipo.campos(item, (chave) => `c${item.id}-${chave}`, atualizar),
      el('div', { class: 'item-fim' },
        botao('Fechar', null, alternar),
        botao(`Remover ${tipo.um}`, 'remover', () => {
          item.removido = true;
          aberto[nome] = null;
          redesenhar();
          $(`#desfazer-${item.id}`).focus();
        }, { class: 'botao perigo' }))));
  return rotular(no, titulo());
}

function adicionar(nome) {
  if (vivos(estado[nome]).length >= limites[nome]) return mostrarFalha(`São no máximo ${limites[nome]} itens nesta lista. Remova um para adicionar outro.`);
  const item = embrulhar(LISTAS[nome].novo());
  estado[nome].unshift(item);
  aberto[nome] = item.id;
  desenharLista(nome);
  houveMudanca();
  $(`#form-${item.id} [data-entrada]`).focus();
}

/* ---------- importar do GitHub ---------- */

let importar = null; // null = fechado; { situacao, mensagem, repos, marcados }

function redesenharImportar() {
  $('#painel-importar').replaceWith(painelImportar());
  $('#importar').setAttribute('aria-expanded', String(!!importar));
}

function fecharImportar() {
  importar = null;
  redesenharImportar();
  $('#importar').focus();
}

async function abrirImportar() {
  if (importar) return fecharImportar();
  const usuario = estado.perfil.contatos.github.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([a-z\d](?:[a-z\d-]{0,38}))\/?(?:[?#].*)?$/i)?.[1];
  if (!usuario) {
    importar = { situacao: 'erro', mensagem: 'Primeiro coloque o link do seu GitHub em Sobre mim, assim: https://github.com/seu-usuario', irPara: true };
    return redesenharImportar();
  }
  const este = importar = { situacao: 'buscando', usuario, repos: [], marcados: new Set() };
  redesenharImportar();
  try {
    for (let pagina = 1; pagina <= 5; pagina++) {
      const lote = await buscarRepos(usuario, pagina);
      este.repos.push(...lote.filter((r) => !r.fork));
      if (lote.length < 100) break;
    }
    este.situacao = 'pronto';
  } catch (erro) {
    este.situacao = 'erro';
    este.mensagem = erro.message;
  }
  if (importar === este) redesenharImportar();
}

async function buscarRepos(usuario, pagina) {
  let resposta;
  try {
    resposta = await fetch(`https://api.github.com/users/${encodeURIComponent(usuario)}/repos?per_page=100&sort=updated&page=${pagina}`, {
      headers: { Accept: 'application/vnd.github+json' }, credentials: 'omit', referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new Error('Não deu para falar com o GitHub. Confira a internet e tente de novo.');
  }
  if (resposta.status === 404) throw new Error(`O GitHub não encontrou o usuário "${usuario}". Confira o link em Sobre mim.`);
  if (resposta.status === 403 || resposta.status === 429) {
    const volta = Number(resposta.headers.get('x-ratelimit-reset')) * 1000;
    const minutos = volta ? Math.max(1, Math.ceil((volta - Date.now()) / 60000)) : 60;
    throw new Error(`O GitHub limita quantas buscas dá para fazer por hora. Tente de novo em ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`);
  }
  if (!resposta.ok) throw new Error(`O GitHub respondeu com um erro (${resposta.status}). Tente de novo daqui a pouco.`);
  const lista = await resposta.json();
  return Array.isArray(lista) ? lista : [];
}

const mesmoLink = (a, b) => a.toLowerCase().replace(/^https?:\/\/(www\.)?|(\.git)?\/*$/g, '') === b.toLowerCase().replace(/^https?:\/\/(www\.)?|(\.git)?\/*$/g, '');
// "estoque-cli" vira "Estoque cli"
const nomeBonito = (nome) => nome.replace(/[-_]+/g, ' ').trim().replace(/^\p{Ll}/u, (letra) => letra.toUpperCase());

function painelImportar() {
  const caixa = el('div', { class: 'importar', id: 'painel-importar', hidden: !importar });
  if (!importar) return caixa;
  const { situacao, repos, marcados } = importar;
  const fechar = botao('Fechar', null, fecharImportar);

  if (situacao === 'buscando') {
    caixa.append(el('p', { role: 'status', class: 'com-icone' }, icone('espera'), `Buscando os repositórios de ${importar.usuario}`));
  } else if (situacao === 'erro') {
    caixa.append(el('p', { role: 'alert', class: 'com-icone erro' }, icone('alerta'), el('span', {}, importar.mensagem)),
      el('div', { class: 'linha-botoes' },
        importar.irPara
          ? botao('Ir para Sobre mim', null, () => { importar = null; redesenharImportar(); location.hash = '#sobre'; setTimeout(() => $('#perfil-github').focus()); })
          : botao('Tentar de novo', null, () => { importar = null; abrirImportar(); }), fechar));
  } else if (!repos.length) {
    caixa.append(el('p', { role: 'status' }, `Nenhum repositório público de ${importar.usuario} foi encontrado.`), el('div', { class: 'linha-botoes' }, fechar));
  } else {
    const usar = botao('', 'mais', () => {
      const escolhidos = repos.filter((r) => marcados.has(r.id));
      if (!escolhidos.length) return anunciar('Marque pelo menos um repositório.');
      const vagas = limites.projetos - vivos(estado.projetos).length;
      const novos = escolhidos.slice(0, vagas).map((r) => embrulhar({
        titulo: nomeBonito(r.name).slice(0, limites.titulo),
        descricao: (r.description ?? '').slice(0, limites.descricao),
        tecnologias: r.language ?? '',
        imagem: '',
        link: conferirLink(arrumarLink(r.homepage ?? '')) ? '' : arrumarLink(r.homepage ?? ''),
        github: r.html_url,
      }));
      estado.projetos.unshift(...novos);
      importar = null;
      if (novos.length === 1) aberto.projetos = novos[0].id;
      desenharLista('projetos');
      houveMudanca();
      anunciar(`${novos.length} ${novos.length === 1 ? 'projeto adicionado' : 'projetos adicionados'}. Confira os textos e salve.`);
      if (novos.length) $(`#abrir-${novos[0].id}`).focus();
    }, { class: 'botao botao-cheio' });
    const contar = () => { usar.replaceChildren(icone('mais'), marcados.size ? `Adicionar ${marcados.size} ${marcados.size === 1 ? 'projeto' : 'projetos'}` : 'Adicionar marcados'); };
    contar();
    caixa.append(
      el('fieldset', {}, el('legend', {}, 'Quais viram projeto no site?'),
        el('ul', { class: 'repos' }, repos.map((r) => {
          const ja = vivos(estado.projetos).some((p) => p.dados.github && mesmoLink(p.dados.github, r.html_url));
          return el('li', {}, el('label', { class: ja ? 'repo repo-ja' : 'repo' },
            el('input', { type: 'checkbox', disabled: ja, checked: ja || marcados.has(r.id), onchange: (ev) => { if (ev.target.checked) marcados.add(r.id); else marcados.delete(r.id); contar(); } }),
            el('span', {}, el('strong', {}, r.name),
              el('span', { class: 'item-resumo' }, ja ? 'Já está na lista' : juntar([r.language, r.description]) || 'Sem descrição'))));
        }))),
      el('div', { class: 'linha-botoes' }, usar, fechar));
  }
  return caixa;
}

/* ---------- conta ---------- */

const nova = { atual: '', senha: '', confirmacao: '' };

function campoSenha(id, rotulo, dados, chave, autocomplete, dica) {
  const caixa = campo(id, rotulo, dados, chave, { tipo: 'password', max: 72, autocomplete, dica });
  const entrada = $('input', caixa);
  const mostrar = el('button', { type: 'button', class: 'mostrar', 'aria-pressed': 'false', 'aria-label': `Mostrar: ${rotulo}`, onclick: () => {
    const ver = entrada.type === 'password';
    entrada.type = ver ? 'text' : 'password';
    mostrar.textContent = ver ? 'Esconder' : 'Mostrar';
    mostrar.setAttribute('aria-pressed', String(ver));
  } }, 'Mostrar');
  const junto = el('div', { class: 'com-botao' });
  entrada.replaceWith(junto);
  junto.append(entrada, mostrar);
  return caixa;
}

function desenharSenha() {
  Object.assign(nova, { atual: '', senha: '', confirmacao: '' });
  $('#campos-senha').replaceChildren(
    campoSenha('senha-atual', 'Senha atual', nova, 'atual', 'current-password'),
    campoSenha('senha-senha', 'Senha nova', nova, 'senha', 'new-password', 'Pelo menos 10 caracteres. Três ou quatro palavras juntas funcionam bem.'),
    campoSenha('senha-confirmacao', 'Repita a senha nova', nova, 'confirmacao', 'new-password'));
}

$('#form-senha').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const envio = $('[type=submit]', evento.target);
  if (envio.disabled) return;
  const retorno = $('#retorno-senha');
  retorno.textContent = '';
  for (const chave of Object.keys(nova)) mudarErro(`senha-${chave}`, '');
  if (!nova.atual) { mudarErro('senha-atual', 'Escreva a senha que você usa hoje.'); return $('#senha-atual').focus(); }
  envio.disabled = true;
  try {
    await pedir('senha', nova);
    desenharSenha();
    retorno.textContent = 'Senha trocada. Os outros aparelhos vão pedir a senha nova.';
  } catch (erro) {
    if (erro.http === 401) $('#reentrar').showModal();
    const id = `senha-${erro.dados.campo ?? 'atual'}`;
    mudarErro(id, erro.message);
    $(`#${id}`).focus();
  } finally {
    envio.disabled = false;
  }
});

/* Sessão terminou no meio da edição: entra de novo sem perder nada */
const volta = { senha: '' };
$('#reentrar-campo').append(campoSenha('volta-senha', 'Senha', volta, 'senha', 'current-password'));
$('#reentrar-fechar').addEventListener('click', () => $('#reentrar').close());
$('#reentrar form').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const envio = $('[type=submit]', evento.target);
  if (envio.disabled) return;
  envio.disabled = true;
  try {
    await pedir('sessao');
    await pedir('entrar', volta);
    volta.senha = $('#volta-senha').value = '';
    mudarErro('volta-senha', '');
    $('#reentrar').close();
    if (secaoAtual() === 'mensagens') carregarMensagens();
    if (mudou() || falhou) salvar();
  } catch (erro) {
    mudarErro('volta-senha', erro.message);
    $('#volta-senha').focus();
  } finally {
    envio.disabled = false;
  }
});

/* ---------- mensagens do site ---------- */

function cartaoMensagem(m) {
  const quando = new Date(m.quando * 1000);
  const apagar = botao('Apagar', 'remover', async () => {
    if (!apagar.dataset.certeza) {
      apagar.dataset.certeza = '1';
      apagar.lastChild.textContent = 'Apagar mesmo?';
      return anunciar(`Toque de novo para apagar a mensagem de ${m.nome}.`);
    }
    apagar.disabled = true;
    try {
      await pedir('apagar-mensagem', { id: m.id });
      cartao.remove();
      anunciar('Mensagem apagada.');
      if (!$('.mensagem')) carregarMensagens();
      $('#titulo-mensagens').focus({ preventScroll: true });
    } catch (erro) {
      apagar.disabled = false;
      tratarFalha(erro);
    }
  });
  const cartao = el('article', { class: m.lida ? 'mensagem' : 'mensagem mensagem-nova' },
    el('h2', {}, m.nome, !m.lida && el('span', { class: 'novas' }, 'Nova')),
    el('p', { class: 'mensagem-dados' }, m.email, ' · ', el('time', { datetime: quando.toISOString() }, quando.toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' }))),
    el('p', { class: 'mensagem-texto' }, m.texto),
    el('div', { class: 'linha-botoes' },
      el('a', { class: 'botao', href: `mailto:${encodeURIComponent(m.email).replace('%40', '@')}?subject=${encodeURIComponent('Sua mensagem no meu site')}` }, icone('mensagens'), 'Responder por e-mail'),
      apagar));
  return cartao;
}

const aviso = { email: '' };

function desenharAviso() {
  $('#campo-aviso').replaceChildren(campo('aviso-email', 'Receber cópia no meu e-mail', aviso, 'email', {
    max: limites.email, tipo: 'email', autocomplete: 'email', arrumar: (v) => v.trim(), conferir: conferirEmail,
    dica: 'Cada mensagem chega também no seu e-mail, e o botão Responder já vai para quem escreveu. Este endereço não aparece no site. Deixe vazio para desligar.' }));
}

$('#form-aviso').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const envio = $('[type=submit]', evento.target);
  const retorno = $('#retorno-aviso');
  aviso.email = $('#aviso-email').value.trim();
  if (envio.disabled || conferirEmail(aviso.email)) return mudarErro('aviso-email', conferirEmail(aviso.email));
  mudarErro('aviso-email', '');
  envio.disabled = true;
  retorno.textContent = 'Enviando...';
  try {
    await pedir('aviso', { email: aviso.email });
    retorno.textContent = aviso.email ? 'Teste enviado. Confira sua caixa de entrada e o spam.' : 'Cópia por e-mail desligada.';
  } catch (erro) {
    retorno.textContent = '';
    if (erro.http === 401) $('#reentrar').showModal();
    mudarErro('aviso-email', erro.message);
  } finally {
    envio.disabled = false;
  }
});

async function carregarMensagens() {
  const lista = $('#lista-mensagens');
  if (!lista.children.length) lista.replaceChildren(el('p', {}, 'Carregando...'));
  try {
    const { mensagens, aviso: destino } = await pedir('mensagens', {});
    if (!$('#aviso-email') || !aviso.email) { aviso.email = destino; desenharAviso(); }
    lista.replaceChildren(...(mensagens.length ? mensagens.map(cartaoMensagem)
      : [el('div', { class: 'vazio' }, el('h2', {}, 'Nenhuma mensagem ainda'), el('p', {}, 'Quando alguém usar o formulário de contato do site, a mensagem aparece aqui.'))]));
    $('#novas')?.remove();
  } catch (erro) {
    lista.replaceChildren(el('p', { class: 'erro' }, erro.message), el('div', { class: 'linha-botoes' }, botao('Tentar de novo', null, carregarMensagens)));
    if (erro.http === 401) $('#reentrar').showModal();
  }
}

/* ---------- navegação ---------- */

const secoes = [...document.querySelectorAll('main > section')].map((s) => s.id.replace('secao-', ''));
const secaoAtual = () => (secoes.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'sobre');

function mostrarSecao(focar = true) {
  const atual = secaoAtual();
  for (const nome of secoes) $(`#secao-${nome}`).hidden = nome !== atual;
  for (const link of document.querySelectorAll('.secoes a')) {
    if (link.hash === `#${atual}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (atual === 'mensagens') carregarMensagens();
  document.title = `${$(`#titulo-${atual}`).textContent} | Administração`;
  if (focar) { scrollTo({ top: 0, behavior: 'instant' }); $(`#titulo-${atual}`).focus({ preventScroll: true }); }
}

function desenharTudo() {
  desenharSobre();
  for (const nome of Object.keys(LISTAS)) desenharLista(nome);
}

addEventListener('hashchange', () => mostrarSecao());
$('#pular').addEventListener('click', (evento) => { evento.preventDefault(); $(`#titulo-${secaoAtual()}`).focus(); });
barra.salvar.addEventListener('click', salvar);
addEventListener('keydown', (evento) => {
  if ((evento.ctrlKey || evento.metaKey) && !evento.altKey && !evento.shiftKey && evento.key.toLowerCase() === 's') {
    evento.preventDefault();
    if (!$('#reentrar').open) salvar();
  }
});
addEventListener('beforeunload', (evento) => { if (mudou() || enviando) evento.preventDefault(); });

desenharTudo();
desenharSenha();
mostrarSecao(false);
atualizarBarra();
