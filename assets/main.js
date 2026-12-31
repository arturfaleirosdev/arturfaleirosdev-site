/* Monta a página com o que está em dados/.
   conteudo.json é salvo pela administração; sem ele, vale o inicial.json. */
(() => {
  const $ = id => document.getElementById(id);
  const poucoMovimento = matchMedia('(prefers-reduced-motion: reduce)');
  const NIVEIS = ['', 'Começando', 'Aprendendo', 'Praticando', 'Uso com segurança'];
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const ICONES = {
    github: 'M9 19c-4 1.3-4-2.2-6-2.6M15 22v-3.6a3.2 3.2 0 0 0-.9-2.5c3-.3 6.1-1.4 6.1-6.6a5.1 5.1 0 0 0-1.4-3.6 4.8 4.8 0 0 0-.1-3.5s-1.1-.4-3.7 1.3a12.700 12.700 0 0 0-6 0C6.400 1.800 5.300 2.200 5.300 2.200a4.800 4.800 0 0 0-.1 3.500 5.100 5.100 0 0 0-1.400 3.600c0 5.200 3.100 6.300 6.100 6.600a3.200 3.200 0 0 0-.9 2.500V22',
    linkedin: 'M4 9v11M4 4v.5M9 20V9M9 13a4 4 0 0 1 8 0v7',
    instagram: 'M7 3h10l4 4v10l-4 4H7l-4-4V7zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM17 7v.1',
    email: 'M3 5h18v14H3zM3 6l9 7 9-7',
    site: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    jogar: 'M7 4l13 8-13 8z'
  };

  /* cria elemento: texto do usuário entra sempre como texto, nunca como HTML */
  const el = (nome, attrs = {}, ...filhos) => {
    const e = document.createElement(nome);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    e.append(...filhos.filter(f => f !== null && f !== ''));
    return e;
  };
  const svg = (nome, attrs = {}, ...filhos) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', nome);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    e.append(...filhos);
    return e;
  };
  const icone = nome => svg('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'aria-hidden': 'true' }, svg('path', { d: ICONES[nome] }));
  const linkSeguro = u => /^https?:\/\//i.test(u || '') ? u : '';
  /* caminho do site ou link http; qualquer outro tipo de endereço é recusado */
  const destinoSeguro = u => { try { return /^https?:$/.test(new URL(u, document.baseURI).protocol) ? u : ''; } catch { return ''; } };
  const botaoLink = (href, texto, qual, classe = 'botao', rotulo = null) =>
    el('a', { class: classe, href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': rotulo }, icone(qual), texto);

  const guarda = {
    ler: k => { try { return localStorage.getItem(k); } catch { return null; } },
    por: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* navegador sem armazenamento */ } }
  };

  async function carregar() {
    for (const arquivo of ['dados/conteudo.json', 'dados/inicial.json']) {
      try {
        const r = await fetch(arquivo, { cache: 'no-cache' });
        const d = r.ok ? await r.json() : null;
        if (d?.perfil) return d;
      } catch { /* tenta o próximo */ }
    }
    return null;
  }

  /* ---------- sobre ---------- */
  function montarPerfil(p) {
    if (p.nome) { $('nome').textContent = p.nome; document.title = `${p.nome} | Portfólio de tecnologia`; }
    if (p.chamada) $('chamada').textContent = p.chamada;
    $('resumo').replaceChildren(...(p.resumo || '').split(/\n\s*\n/).filter(t => t.trim()).map(t => el('p', {}, t.trim())));
    $('foto').replaceChildren(p.foto
      ? el('img', { src: p.foto, alt: `Foto de ${p.nome}`, loading: 'lazy' })
      : el('img', { src: 'assets/img/logo.svg', alt: '', class: 'sem-foto' }));

    const c = p.contatos || {};
    const nomes = { github: 'GitHub', linkedin: 'LinkedIn', instagram: 'Instagram', email: 'E-mail' };
    const links = classe => Object.keys(nomes).flatMap(k => {
      const href = k === 'email' ? (c.email ? `mailto:${c.email}` : '') : linkSeguro(c[k]);
      return href ? [el('li', {}, botaoLink(href, nomes[k], k, classe))] : [];
    });
    $('contatos').replaceChildren(...links('botao'));
    $('rodape-links').replaceChildren(...links('rodape-link'));
  }

  /* contorno chanfrado da moldura, no tamanho real dela */
  function contornarMoldura() {
    const m = $('moldura'), l = m.clientWidth, a = m.clientHeight, c = 54;
    const d = `M${c} 1H${l - 1}V${a - c}L${l - c} ${a - 1}H1V${c}Z`;
    m.querySelectorAll('path').forEach(p => { p.setAttribute('d', d); p.setAttribute('pathLength', 100); });
  }

  /* ---------- habilidades ---------- */
  function montarHabilidades(lista) {
    $('lista-habilidades').replaceChildren(...lista.map(h => {
      const n = Math.min(4, Math.max(1, h.nivel | 0));
      const barras = el('span', { class: 'nivel-barras', 'aria-hidden': 'true' }, ...[1, 2, 3, 4].map(i => el('i', { class: i <= n ? 'cheia' : '', style: `--n:${i}` })));
      return el('article', { class: 'linguagem' },
        svg('svg', { class: 'ligacoes', 'aria-hidden': 'true' }),
        el('div', { class: 'chip cortado' }, el('div', { class: 'chip-dentro cortado' },
          el('h3', {}, h.nome),
          h.descricao ? el('p', {}, h.descricao) : null,
          el('div', { class: 'nivel' }, el('span', {}, `Nível: ${NIVEIS[n].toLowerCase()}`), barras))),
        el('ul', { class: 'tecnologias' }, ...(h.tecnologias || []).map((t, i) =>
          el('li', { style: `--i:${i}` }, el('h4', {}, t.nome), t.descricao ? el('p', {}, t.descricao) : null))));
    }));

    const visao = new IntersectionObserver(es => es.forEach(e => {
      e.target.classList.toggle('visivel', e.isIntersecting);
      if (e.isIntersecting) e.target.classList.add('ligada');
    }), { threshold: 0.25 });
    const medida = new ResizeObserver(es => es.forEach(e => ligar(e.target)));
    document.querySelectorAll('.linguagem').forEach(l => {
      ligar(l); visao.observe(l); medida.observe(l);
      l.querySelectorAll('.tecnologias li').forEach((li, i) => {
        li.addEventListener('pointerenter', () => l.querySelectorAll('.ligacoes g')[i]?.classList.add('acesa'));
        li.addEventListener('pointerleave', () => l.querySelectorAll('.ligacoes g')[i]?.classList.remove('acesa'));
      });
    });
  }

  /* fios do chip até cada tecnologia, sempre com dobra de 45 graus */
  function ligar(linguagem) {
    const base = linguagem.getBoundingClientRect();
    const chip = linguagem.querySelector('.chip').getBoundingClientRect();
    const pinos = [...linguagem.querySelectorAll('.tecnologias li')];
    const estreito = innerWidth <= 900;
    const caminhos = pinos.map((li, i) => {
      const r = li.getBoundingClientRect();
      const x2 = r.left - base.left - 5, y2 = r.top - base.top + 14;
      if (estreito) {
        const x1 = 22, y1 = chip.bottom - base.top - 2;
        return `M${x1} ${y1}V${y2 - 14}L${x1 + 14} ${y2}H${x2}`;
      }
      const x1 = chip.right - base.left, meio = chip.top - base.top + chip.height / 2;
      const y1 = meio + (i - (pinos.length - 1) / 2) * 20;
      const dy = y2 - y1, sentido = Math.sign(dy), vao = x2 - x1;
      /* fios de fora dobram primeiro, para nunca se cruzarem */
      const ordem = Math.abs(i - (pinos.length - 1) / 2);
      const inicio = x1 + Math.max(14, vao * 0.42 - ordem * 16);
      const diagonal = Math.min(Math.abs(dy), 34);
      if (Math.abs(dy) <= 34) return `M${x1} ${y1}H${inicio}L${inicio + diagonal} ${y2}H${x2}`;
      return `M${x1} ${y1}H${inicio}L${inicio + 17} ${y1 + 17 * sentido}V${y2 - 17 * sentido}L${inicio + 34} ${y2}H${x2}`;
    });
    const quadro = linguagem.querySelector('.ligacoes');
    if (quadro.childElementCount === caminhos.length) {
      [...quadro.children].forEach((g, i) => [...g.children].forEach(p => p.setAttribute('d', caminhos[i])));
    } else {
      quadro.replaceChildren(...caminhos.map((d, i) => svg('g', { style: `--i:${i}` },
        svg('path', { class: 'fio-ligacao', d, pathLength: 1 }), svg('path', { class: 'pulso aura', d, pathLength: 1 }), svg('path', { class: 'pulso', d, pathLength: 1 }))));
    }
  }

  /* ---------- projetos ---------- */
  /* capa desenhada para projeto sem imagem: circuito que nasce do próprio título */
  function capaDesenhada(titulo) {
    let s = [...titulo].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    const desenho = svg('svg', { viewBox: '0 0 800 450', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' }, svg('rect', { width: 800, height: 450, fill: '#0a1430' }));
    for (let i = 0; i < 16; i++) {
      const y = 20 + i * 27, x = 90 + r() * 260, d = (20 + r() * 110) * (r() > 0.5 ? 1 : -1), f = x + Math.abs(d) + 60 + r() * 220;
      const cor = r() > 0.7 ? '#35bfff' : '#2a50b8';
      desenho.append(svg('path', { d: `M0 ${y}H${x}L${x + Math.abs(d)} ${y + d}H${f}`, fill: 'none', stroke: cor, 'stroke-width': 2 }), svg('circle', { cx: f + 6, cy: y + d, r: 6, fill: '#0a1430', stroke: cor, 'stroke-width': 2 }));
    }
    return desenho;
  }

  function montarProjetos(lista) {
    if (!lista.length) return $('lista-projetos').replaceChildren(el('p', { class: 'vazio' }, 'Os primeiros projetos chegam em breve.'));
    $('lista-projetos').replaceChildren(...lista.map(p => {
      const site = linkSeguro(p.link), codigo = linkSeguro(p.github), destino = site || codigo;
      const imagem = p.imagem ? el('img', { src: p.imagem, alt: `Tela do projeto ${p.titulo}`, loading: 'lazy' }) : capaDesenhada(p.titulo);
      const capa = destino
        ? el('a', { class: 'capa cortado', href: destino, target: '_blank', rel: 'noopener noreferrer', tabindex: '-1', 'aria-hidden': 'true' }, imagem)
        : el('div', { class: 'capa cortado' }, imagem);
      capa.addEventListener('pointermove', e => {
        const c = capa.getBoundingClientRect();
        capa.style.setProperty('--mx', `${e.clientX - c.left}px`);
        capa.style.setProperty('--my', `${e.clientY - c.top}px`);
      });
      return el('article', { class: 'projeto' }, capa, el('div', {},
        el('h3', {}, p.titulo),
        p.descricao ? el('p', {}, p.descricao) : null,
        p.tecnologias?.length ? el('ul', { class: 'feito-com', 'aria-label': 'Feito com' }, ...p.tecnologias.map(t => el('li', {}, t))) : null,
        destino ? el('div', { class: 'links' },
          site ? botaoLink(site, 'Abrir site', 'site', 'botao botao-cheio', `Abrir site de ${p.titulo}`) : null,
          codigo ? botaoLink(codigo, 'Ver código', 'github', 'botao', `Ver código de ${p.titulo}`) : null) : null));
    }));
  }

  /* ---------- certificados ---------- */
  const dataPorExtenso = d => { const m = /^(\d{4})-(\d{2})$/.exec(d || ''); return m ? `${MESES[m[2] - 1]} de ${m[1]}` : ''; };
  const detalhe = c => [c.instituicao, dataPorExtenso(c.data)].filter(Boolean).join(', ');

  function montarCertificados(lista) {
    if (!lista.length) return $('lista-certificados').replaceChildren(el('p', { class: 'vazio' }, 'Os primeiros certificados chegam em breve.'));
    const comImagem = lista.filter(c => c.imagem);
    $('lista-certificados').replaceChildren(...lista.map(c => {
      let quadro = null;
      if (c.imagem) {
        quadro = el('button', { type: 'button', class: 'cortado', 'aria-label': `Ampliar certificado ${c.titulo}` },
          el('img', { src: c.imagem, alt: '', loading: 'lazy' }), el('span', {}, 'Ampliar'));
        quadro.addEventListener('click', () => abrirVisor(comImagem, comImagem.indexOf(c)));
      }
      return el('article', { class: 'certificado' }, quadro, el('h3', {}, c.titulo), detalhe(c) ? el('p', {}, detalhe(c)) : null,
        !c.imagem && linkSeguro(c.link) ? el('div', { class: 'links' }, botaoLink(c.link, 'Verificar certificado', 'site')) : null);
    }));
  }

  let doVisor = [], atual = 0;
  function abrirVisor(lista, i) { doVisor = lista; mostrarNoVisor(i); $('visor').showModal(); }
  function mostrarNoVisor(i) {
    atual = (i + doVisor.length) % doVisor.length;
    const c = doVisor[atual];
    $('visor-titulo').textContent = c.titulo;
    $('visor-detalhe').textContent = detalhe(c);
    $('visor-imagem').src = c.imagem;
    $('visor-imagem').alt = `Certificado ${c.titulo}${c.instituicao ? `, ${c.instituicao}` : ''}`;
    $('visor-anterior').hidden = $('visor-proximo').hidden = doVisor.length < 2;
    $('visor-link').hidden = !linkSeguro(c.link);
    if (linkSeguro(c.link)) $('visor-link').href = c.link;
  }
  $('visor-fechar').addEventListener('click', () => $('visor').close());
  $('visor-anterior').addEventListener('click', () => mostrarNoVisor(atual - 1));
  $('visor-proximo').addEventListener('click', () => mostrarNoVisor(atual + 1));
  $('visor').addEventListener('click', e => {
    if (e.target !== $('visor')) return;
    const r = $('visor').getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) $('visor').close();
  });
  $('visor').addEventListener('keydown', e => {
    if (doVisor.length < 2) return;
    if (e.key === 'ArrowLeft') mostrarNoVisor(atual - 1);
    if (e.key === 'ArrowRight') mostrarNoVisor(atual + 1);
  });

  /* ---------- fliperama: digite "jogar" ou toque 3 vezes no </> da logo ---------- */
  function montarJogos(lista) {
    $('lista-jogos').replaceChildren(...lista.flatMap(j => {
      const destino = destinoSeguro(j.endereco);
      return destino ? [el('li', {}, el('a', { href: destino }, el('strong', {}, j.nome), el('span', {}, j.descricao || ''), icone('jogar')))] : [];
    }));
  }
  function mostrarJogos(ir) {
    const primeira = $('fliperama').hidden;
    $('fliperama').hidden = $('aba-secreta').hidden = false;
    guarda.por('fliperama', '1');
    if (!ir) return;
    if (primeira) $('fliperama').classList.add('descoberto');
    $('fliperama').scrollIntoView({ behavior: poucoMovimento.matches ? 'auto' : 'smooth' });
    $('fliperama').focus({ preventScroll: true });
  }
  let digitado = '';
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.target.closest?.('input, textarea')) return;
    digitado = (digitado + e.key.toLowerCase()).slice(-5);
    if (digitado === 'jogar') mostrarJogos(true);
  });
  let toques = 0, prazo;
  $('segredo').addEventListener('click', () => {
    clearTimeout(prazo);
    prazo = setTimeout(() => { toques = 0; }, 1500);
    if (++toques === 3) { toques = 0; mostrarJogos(true); }
  });
  $('esconder').addEventListener('click', () => {
    guarda.por('fliperama', null);
    $('fliperama').hidden = $('aba-secreta').hidden = true;
    history.replaceState(null, '', location.pathname + location.search);
    scrollTo({ top: 0 });
    $('conteudo').focus({ preventScroll: true });
  });

  /* ---------- contato ---------- */
  const formulario = $('formulario'), retorno = $('envio-retorno');
  const marcar = (campo, texto) => {
    $(`e-${campo}`).textContent = texto || '';
    texto ? $(`c-${campo}`).setAttribute('aria-invalid', 'true') : $(`c-${campo}`).removeAttribute('aria-invalid');
  };
  const marcarTodos = erros => {
    const com = ['nome', 'email', 'mensagem'].filter(k => { marcar(k, erros[k]); return erros[k]; });
    if (com.length) $(`c-${com[0]}`).focus();
    return com.length > 0;
  };
  formulario.addEventListener('input', e => { if (e.target.hasAttribute('aria-invalid')) marcar(e.target.name, ''); });
  formulario.addEventListener('submit', async e => {
    e.preventDefault();
    const enviar = formulario.querySelector('button');
    if (enviar.getAttribute('aria-disabled')) return;
    const dados = Object.fromEntries([...new FormData(formulario)].map(([k, v]) => [k, v.trim()]));
    retorno.textContent = retorno.className = '';
    if (marcarTodos({
      nome: dados.nome ? '' : 'Escreva seu nome.',
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email) ? '' : 'Confira o e-mail. Exemplo: nome@email.com',
      mensagem: dados.mensagem ? '' : 'Escreva sua mensagem.'
    })) return;
    enviar.setAttribute('aria-disabled', 'true');
    retorno.textContent = 'Enviando...';
    let r = null;
    try {
      const resposta = await fetch('contato.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
      r = await resposta.json();
    } catch { /* sem internet ou servidor sem PHP */ }
    enviar.removeAttribute('aria-disabled');
    retorno.className = r?.ok ? 'deu-certo' : 'deu-errado';
    retorno.textContent = r?.ok ? 'Mensagem enviada. Obrigado!' : r?.erro || 'Não foi possível enviar agora. Seu texto continua aqui, tente de novo daqui a pouco.';
    if (r?.ok) formulario.reset();
    else if (r?.erros) marcarTodos(r.erros);
  });

  /* ---------- menu, seção atual, pausa ---------- */
  const menu = $('menu'), botaoMenu = document.querySelector('.topo-menu');
  const abrirMenu = v => { menu.classList.toggle('aberto', v); botaoMenu.setAttribute('aria-expanded', v); };
  botaoMenu.addEventListener('click', () => abrirMenu(!menu.classList.contains('aberto')));
  menu.addEventListener('click', e => { if (e.target.closest('a')) abrirMenu(false); });
  document.addEventListener('click', e => { if (!e.target.closest('.topo')) abrirMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('aberto')) { abrirMenu(false); botaoMenu.focus(); } });

  const olho = new IntersectionObserver(es => es.forEach(e => {
    const a = menu.querySelector(`a[href="#${e.target.id}"]`);
    if (a) e.isIntersecting ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
  }), { rootMargin: '-45% 0px -54% 0px' });
  document.querySelectorAll('main > section').forEach(s => olho.observe(s));

  function pausar(v) {
    document.documentElement.classList.toggle('parado', v);
    $('pausar').textContent = v ? 'Retomar animações' : 'Pausar animações';
    guarda.por('animacoes-pausadas', v ? '1' : null);
    document.dispatchEvent(new CustomEvent('animacoes', { detail: { pausadas: v } }));
  }
  $('pausar').removeAttribute('aria-pressed');
  $('pausar').hidden = poucoMovimento.matches;
  $('pausar').addEventListener('click', () => pausar(!document.documentElement.classList.contains('parado')));
  if (guarda.ler('animacoes-pausadas')) pausar(true);

  /* as peças da logo se afastam de leve conforme o mouse */
  const inicio = $('inicio');
  inicio.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || poucoMovimento.matches || document.documentElement.classList.contains('parado')) return;
    const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
    document.querySelectorAll('.marca .peca').forEach(p => { p.style.transform = `translate(${x * p.dataset.fundo}px, ${y * p.dataset.fundo}px)`; });
  });
  inicio.addEventListener('pointerleave', () => document.querySelectorAll('.marca .peca').forEach(p => { p.style.transform = ''; }));

  /* o nome se decifra junto com a montagem da logo */
  function decifrar(alvo) {
    if (poucoMovimento.matches || document.documentElement.classList.contains('parado')) return;
    const texto = alvo.textContent, sinais = '<>/{}[]=+*#01', comeco = performance.now();
    const visual = el('span', { 'aria-hidden': 'true' }), leitor = el('span', { class: 'so-leitor' }, texto);
    alvo.style.minHeight = `${alvo.offsetHeight}px`;
    alvo.replaceChildren(leitor, visual);
    const passo = agora => {
      const feito = Math.floor((agora - comeco - 150) / 1000 * texto.length);
      if (feito >= texto.length) { alvo.textContent = texto; alvo.style.minHeight = ''; return; }
      visual.textContent = [...texto].map((c, i) => c === ' ' || i < feito ? c : i < feito + 4 ? sinais[Math.floor(Math.random() * sinais.length)] : '\u00a0').join('');
      setTimeout(() => requestAnimationFrame(passo), 35);
    };
    requestAnimationFrame(passo);
  }

  carregar().then(d => {
    if (!d) {
      $('lista-projetos').replaceChildren(el('p', { class: 'vazio' }, 'Não foi possível carregar o conteúdo. Confira a internet e recarregue a página.'));
      return;
    }
    /* uma parte com defeito não impede as outras de aparecer */
    for (const [montar, parte] of [[montarPerfil, d.perfil], [montarHabilidades, d.habilidades], [montarProjetos, d.projetos], [montarCertificados, d.certificados], [montarJogos, d.jogos]]) {
      try { montar(parte || []); } catch (erro) { console.error('Parte do conteúdo com defeito:', erro); }
    }
    decifrar($('nome'));
    contornarMoldura();
    new ResizeObserver(contornarMoldura).observe($('moldura'));
    if (location.hash === '#fliperama') mostrarJogos(true);
    else {
      if (guarda.ler('fliperama')) mostrarJogos(false);
      if (location.hash.length > 1) $(location.hash.slice(1))?.scrollIntoView({ behavior: 'auto' });
    }
  });
})();
