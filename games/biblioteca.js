/* Mostra os jogos cadastrados na administração.
   O print de cada um fica em games/capas/, com o nome da pasta do jogo: games/tetris/ usa capas/tetris.webp */
(() => {
  const $ = id => document.getElementById(id);
  const raiz = new URL('../', location.href);

  async function carregar() {
    for (const arquivo of ['dados/conteudo.json', 'dados/inicial.json']) {
      try {
        const r = await fetch(new URL(arquivo, raiz), { cache: 'no-cache' });
        const d = r.ok ? await r.json() : null;
        if (d?.perfil) return Array.isArray(d.jogos) ? d.jogos : [];
      } catch { /* tenta o próximo */ }
    }
    return [];
  }

  function preparar(j) {
    try {
      const url = new URL(j.endereco, raiz);
      if (!j.nome || !/^https?:$/.test(url.protocol)) return [];
      const pasta = url.href.startsWith(raiz.href) && url.pathname.match(/\/games\/([\w-]+)\/?(index\.html)?$/);
      return [{ nome: String(j.nome), descricao: String(j.descricao || ''), url: url.href, print: pasta ? `capas/${pasta[1]}.webp` : '' }];
    } catch { return []; }
  }

  function imagem(jogo) {
    const reserva = document.createElement('span');
    reserva.className = 'sem-print';
    reserva.setAttribute('aria-hidden', 'true');
    reserva.textContent = jogo.nome.slice(0, 2);
    if (!jogo.print) return reserva;
    const img = new Image();
    img.alt = '';
    img.onerror = () => img.replaceWith(reserva);
    img.src = jogo.print;
    return img;
  }

  carregar().then(lista => {
    const jogos = lista.filter(Boolean).flatMap(preparar);
    if (!jogos.length) { $('vazio').hidden = false; return; }

    const botoes = jogos.map(jogo => {
      const quadro = document.createElement('span');
      quadro.className = 'quadro';
      quadro.append(imagem(jogo));
      const nome = document.createElement('span');
      nome.textContent = jogo.nome;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'capa';
      b.append(quadro, nome);
      return b;
    });

    function escolher(i) {
      const jogo = jogos[i];
      botoes.forEach((b, n) => b.setAttribute('aria-pressed', n === i));
      $('tela').replaceChildren(imagem(jogo));
      $('nome').textContent = jogo.nome;
      $('descricao').textContent = jogo.descricao;
      $('descricao').hidden = !jogo.descricao;
      $('jogar').href = jogo.url;
      $('jogar-nome').textContent = ` ${jogo.nome}`;
    }

    botoes.forEach((b, i) => {
      b.addEventListener('click', () => {
        escolher(i);
        $('destaque').scrollIntoView({ block: 'nearest' });
      });
      b.addEventListener('dblclick', () => { location.href = jogos[i].url; });
      b.addEventListener('keydown', e => {
        const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!passo) return;
        e.preventDefault();
        const n = (i + passo + jogos.length) % jogos.length;
        botoes[n].focus();
        escolher(n);
      });
    });

    $('capas').append(...botoes.map(b => { const li = document.createElement('li'); li.append(b); return li; }));
    escolher(0);
    $('destaque').hidden = false;
  });
})();
