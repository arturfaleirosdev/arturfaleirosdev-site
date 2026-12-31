// Tetris do Artur Faleiros, desenhado em canvas.
(function () {
  'use strict';

  const LINHAS = 20, COLUNAS = 10;
  const TEMPO_INICIAL = 500;   // ms para a peça descer uma casa no nível 1
  const TEMPO_TRAVA = 450;     // ms que a peça ainda aceita ajuste no chão
  const TEMPO_LIMPEZA = 240;   // ms da luz que apaga a linha
  const PONTOS_LINHA = [0, 100, 300, 500, 800];

  // As peças ficam em quadrados para girar em torno do próprio centro.
  const PECAS = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    O: [[1, 1], [1, 1]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]]
  };

  // Cor clara, principal e escura de cada peça.
  const CORES = {
    I: ['#b5ecff', '#35bfff', '#0a6ea6'],
    O: ['#ffffff', '#d5daea', '#7483ad'],
    T: ['#dcc9ff', '#9a6bff', '#5327b8'],
    S: ['#c0ffe2', '#40d597', '#0c7a50'],
    Z: ['#ffc6ce', '#ff5d74', '#a31d35'],
    J: ['#a9c4ff', '#2d64ff', '#0f2fa0'],
    L: ['#ffe6b5', '#ffad33', '#a35e04']
  };

  // Sinal gravado em cada bloco, para não depender só da cor.
  // Os de J, S e L vêm do </> da logo. Medidas de 0 a 1 dentro do bloco.
  const SINAIS = {
    I: [[.3, .5], [.7, .5]],
    O: [[.5, .32], [.68, .5], [.5, .68], [.32, .5], [.5, .32]],
    T: [[.32, .6], [.5, .4], [.68, .6]],
    S: [[.36, .68], [.64, .32]],
    Z: [[.36, .32], [.64, .68]],
    J: [[.6, .32], [.4, .5], [.6, .68]],
    L: [[.4, .32], [.6, .5], [.4, .68]]
  };

  // Tela de abertura: as letras AF montadas com blocos.
  const ABERTURA = [
    '...OO.OIJJ',
    '..O.O.O...',
    '.OOOO.OIJ.',
    'O...O.J...',
    'O...O.J...',
    '..........',
    '.T......ZZ',
    'TTTL.SSZZJ',
    'IIIISS.JJJ'
  ];

  const $ = id => document.getElementById(id);
  const jogo = $('jogo'), palco = $('palco'), moldura = $('moldura');
  const tabuleiro = $('tabuleiro'), ctx = tabuleiro.getContext('2d');
  const telaProxima = $('proxima'), ctxProxima = telaProxima.getContext('2d');
  const aviso = $('aviso'), botaoJogar = $('jogar'), botaoPausa = $('pausa');
  const menosMovimento = matchMedia('(prefers-reduced-motion: reduce)');

  let estado = 'inicio'; // inicio, jogando, pausado, fim
  let campo = campoVazio();
  let peca = null, proxima = null, saco = [];
  let pontos = 0, linhas = 0, nivel = 1;
  let recorde = lerRecorde(), recordeAntes = recorde;
  let tempoQueda = 0, tempoTrava = 0, ajustes = 0, maisBaixo = 0;
  let limpeza = null, rastro = null;
  let lados = [], tempoLado = 0, descendo = false;
  let ultimoQuadro = 0, quadro = 0;
  let casa = 20; // tamanho da casa em pixels reais da tela
  let blocos = {};

  /* ---------- regras ---------- */

  function campoVazio() {
    return Array.from({ length: LINHAS }, () => Array(COLUNAS).fill(''));
  }

  // Sorteia por sacos: as sete peças saem antes de repetir.
  function sortear() {
    if (!saco.length) {
      saco = Object.keys(PECAS);
      for (let i = saco.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [saco[i], saco[j]] = [saco[j], saco[i]];
      }
    }
    return saco.pop();
  }

  function colide(nx, ny, forma) {
    for (let l = 0; l < forma.length; l++) {
      for (let c = 0; c < forma.length; c++) {
        if (!forma[l][c]) continue;
        const x = nx + c, y = ny + l;
        if (x < 0 || x >= COLUNAS || y >= LINHAS) return true;
        if (y >= 0 && campo[y][x]) return true;
      }
    }
    return false;
  }

  function novaPeca() {
    const tipo = proxima || sortear();
    proxima = sortear();
    const forma = PECAS[tipo];
    peca = { tipo, forma, x: Math.floor((COLUNAS - forma.length) / 2), y: tipo === 'I' ? -1 : 0 };
    tempoQueda = tempoTrava = ajustes = 0;
    maisBaixo = peca.y;
    descendo = false;
    desenharProxima();
    if (colide(peca.x, peca.y, peca.forma)) terminar();
  }

  // Mexer na peça encostada dá mais um tempinho antes de travar.
  function renovarTrava() {
    if (ajustes < 15) { tempoTrava = 0; ajustes++; }
  }

  function moverLado(dx) {
    if (!peca || colide(peca.x + dx, peca.y, peca.forma)) return;
    peca.x += dx;
    renovarTrava();
  }

  function girar() {
    if (!peca) return;
    const t = peca.forma.length;
    const forma = peca.forma.map((_, l) => peca.forma.map((_, c) => peca.forma[t - 1 - c][l]));
    // Se não couber no lugar, a parede (ou o chão) empurra a peça.
    const empurroes = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [-1, -1], [1, -1]];
    if (peca.tipo === 'I') empurroes.push([0, -2]);
    for (const [dx, dy] of empurroes) {
      if (!colide(peca.x + dx, peca.y + dy, forma)) {
        peca.forma = forma;
        peca.x += dx;
        peca.y += dy;
        renovarTrava();
        return;
      }
    }
  }

  function alturaDeQueda() {
    let y = peca.y;
    while (!colide(peca.x, y + 1, peca.forma)) y++;
    return y;
  }

  function soltar() {
    if (!peca) return;
    const destino = alturaDeQueda();
    pontos += (destino - peca.y) * 2;
    if (!menosMovimento.matches && destino > peca.y) {
      rastro = { tipo: peca.tipo, forma: peca.forma, x: peca.x, de: peca.y, ate: destino, tempo: 0 };
    }
    peca.y = destino;
    fixar();
  }

  function fixar() {
    let passouDoTopo = false;
    peca.forma.forEach((linha, l) => linha.forEach((cheio, c) => {
      if (!cheio) return;
      if (peca.y + l < 0) passouDoTopo = true;
      else campo[peca.y + l][peca.x + c] = peca.tipo;
    }));
    peca = null;
    if (passouDoTopo) return terminar();

    const cheias = [];
    campo.forEach((linha, l) => { if (linha.every(Boolean)) cheias.push(l); });
    if (!cheias.length) novaPeca();
    else if (menosMovimento.matches) limparLinhas(cheias);
    else limpeza = { cheias, tempo: 0 };
    mostrarPlacar();
  }

  function limparLinhas(cheias) {
    campo = campo.filter((_, l) => !cheias.includes(l));
    while (campo.length < LINHAS) campo.unshift(Array(COLUNAS).fill(''));
    limpeza = null;
    pontos += PONTOS_LINHA[cheias.length] * nivel;
    linhas += cheias.length;
    const novoNivel = Math.floor(linhas / 10) + 1;
    if (novoNivel > nivel) {
      nivel = novoNivel;
      anunciar('Nível ' + nivel);
    }
    novaPeca();
    mostrarPlacar();
  }

  function tempoDoNivel() {
    return Math.max(65, TEMPO_INICIAL * Math.pow(.86, nivel - 1));
  }

  function passo(dt) {
    if (rastro && (rastro.tempo += dt) > 200) rastro = null;

    if (limpeza) {
      limpeza.tempo += dt;
      if (limpeza.tempo >= TEMPO_LIMPEZA) limparLinhas(limpeza.cheias);
      return;
    }

    // Lado segurado: espera um pouco e depois repete rápido.
    if (lados.length) {
      tempoLado += dt;
      while (tempoLado >= 170) { tempoLado -= 45; moverLado(lados[lados.length - 1]); }
    }

    const espera = descendo ? Math.min(45, tempoDoNivel()) : tempoDoNivel();
    if (colide(peca.x, peca.y + 1, peca.forma)) {
      tempoQueda = 0;
      tempoTrava += dt;
      if (tempoTrava >= TEMPO_TRAVA) fixar();
      return;
    }
    tempoQueda += dt;
    while (tempoQueda >= espera && !colide(peca.x, peca.y + 1, peca.forma)) {
      tempoQueda -= espera;
      peca.y++;
      if (descendo) { pontos++; mostrarPlacar(); }
      if (peca.y > maisBaixo) { maisBaixo = peca.y; tempoTrava = ajustes = 0; }
    }
  }

  /* ---------- andamento ---------- */

  function rodar(agora) {
    if (estado !== 'jogando') return;
    passo(Math.min(100, agora - ultimoQuadro));
    ultimoQuadro = agora;
    desenhar();
    if (estado === 'jogando') quadro = requestAnimationFrame(rodar);
  }

  function seguir() {
    estado = 'jogando';
    soltarTudo();
    aviso.hidden = true;
    botaoPausa.disabled = false;
    botaoPausa.setAttribute('aria-label', 'Pausar');
    jogo.classList.remove('pausado');
    tabuleiro.focus({ preventScroll: true });
    cancelAnimationFrame(quadro);
    ultimoQuadro = performance.now();
    quadro = requestAnimationFrame(rodar);
  }

  function comecar() {
    campo = campoVazio();
    pontos = linhas = 0;
    nivel = 1;
    limpeza = rastro = null;
    recordeAntes = recorde;
    novaPeca();
    mostrarPlacar();
    seguir();
  }

  function pausar() {
    if (estado !== 'jogando') return;
    estado = 'pausado';
    soltarTudo();
    guardarRecorde();
    jogo.classList.add('pausado');
    botaoPausa.setAttribute('aria-label', 'Continuar');
    mostrarAviso('pausa', 'Pausado', 'Seu jogo está guardado aqui.', 'Continuar');
    botaoJogar.focus({ preventScroll: true });
    anunciar('Jogo pausado');
  }

  function terminar() {
    estado = 'fim';
    soltarTudo();
    desenhar();
    mostrarPlacar();
    guardarRecorde();
    botaoPausa.disabled = true;
    const total = numero(pontos) + (pontos === 1 ? ' ponto' : ' pontos');
    const feitas = linhas + (linhas === 1 ? ' linha' : ' linhas');
    const bateu = pontos > recordeAntes;
    mostrarAviso('fim', bateu ? 'Novo recorde' : 'Fim de jogo', total + ' e ' + feitas + '.', 'Jogar de novo');
    anunciar('Fim de jogo. ' + (bateu ? 'Novo recorde: ' : '') + total + ' e ' + feitas + '.');
    // Uma pausa curta evita recomeçar sem querer com a tecla que soltou a peça.
    botaoJogar.disabled = true;
    setTimeout(() => {
      botaoJogar.disabled = false;
      if (estado === 'fim') botaoJogar.focus({ preventScroll: true });
    }, 500);
  }

  function mostrarAviso(tipo, titulo, texto, botao) {
    aviso.dataset.tipo = tipo;
    $('aviso-titulo').textContent = titulo;
    $('aviso-texto').textContent = texto;
    botaoJogar.textContent = botao;
    aviso.hidden = false;
  }

  function anunciar(texto) { $('anuncio').textContent = texto; }
  function numero(n) { return n.toLocaleString('pt-BR'); }

  function mostrarPlacar() {
    recorde = Math.max(recorde, pontos);
    $('pontos').textContent = numero(pontos);
    $('linhas').textContent = numero(linhas);
    $('nivel').textContent = nivel;
    $('recorde').textContent = numero(recorde);
  }

  // O navegador pode bloquear o armazenamento; o jogo segue sem recorde salvo.
  function lerRecorde() {
    try { return Math.max(0, parseInt(localStorage.getItem('tetris-recorde'), 10) || 0); } catch { return 0; }
  }
  function guardarRecorde() {
    try { localStorage.setItem('tetris-recorde', recorde); } catch { /* sem armazenamento */ }
  }

  /* ---------- comandos ---------- */

  function apertar(acao) {
    if (estado !== 'jogando') return;
    if (acao === 'esquerda' || acao === 'direita') {
      const dx = acao === 'esquerda' ? -1 : 1;
      lados = lados.filter(d => d !== dx).concat(dx);
      tempoLado = 0;
      moverLado(dx);
    } else if (acao === 'descer') {
      descendo = true;
      tempoQueda = 45; // desce já no próximo quadro
    } else if (acao === 'girar') girar();
    else if (acao === 'soltar') soltar();
  }

  function largar(acao) {
    if (acao === 'descer') descendo = false;
    else if (acao === 'esquerda' || acao === 'direita') {
      const dx = acao === 'esquerda' ? -1 : 1;
      lados = lados.filter(d => d !== dx);
      tempoLado = 0;
    }
  }

  function soltarTudo() {
    lados = [];
    descendo = false;
    document.querySelectorAll('.apertado').forEach(b => b.classList.remove('apertado'));
  }

  const TECLAS = {
    ArrowLeft: 'esquerda', ArrowRight: 'direita', ArrowDown: 'descer',
    ArrowUp: 'girar', ' ': 'girar', Enter: 'soltar'
  };

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const emControle = e.target.closest && e.target.closest('a, button');
    if (emControle && (e.key === ' ' || e.key === 'Enter')) {
      if (e.repeat) e.preventDefault(); // tecla presa não aciona o botão
      return;
    }
    const acao = TECLAS[e.key];
    if (acao) {
      e.preventDefault(); // setas e espaço não rolam a página
      if (!e.repeat) apertar(acao);
    } else if ((e.key === 'Escape' || e.key.toLowerCase() === 'p') && !e.repeat) {
      if (estado === 'pausado') seguir();
      else pausar();
    }
  });
  addEventListener('keyup', e => { if (TECLAS[e.key]) largar(TECLAS[e.key]); });

  document.querySelectorAll('[data-acao]').forEach(botao => {
    const acao = botao.dataset.acao;
    const fim = () => {
      if (!botao.classList.contains('apertado')) return;
      botao.classList.remove('apertado');
      largar(acao);
    };
    botao.addEventListener('pointerdown', e => {
      if (e.button) return;
      e.preventDefault();
      botao.setPointerCapture(e.pointerId);
      botao.classList.add('apertado');
      apertar(acao);
    });
    botao.addEventListener('pointerup', fim);
    botao.addEventListener('pointercancel', fim);
    botao.addEventListener('contextmenu', e => e.preventDefault());
    // Clique vindo do teclado ou de leitor de tela.
    botao.addEventListener('click', e => { if (e.detail === 0) { apertar(acao); largar(acao); } });
  });

  botaoJogar.addEventListener('click', () => { estado === 'pausado' ? seguir() : comecar(); });
  botaoPausa.addEventListener('click', () => { estado === 'pausado' ? seguir() : pausar(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });
  addEventListener('blur', pausar);
  addEventListener('pagehide', pausar);

  /* ---------- desenho ---------- */

  // Quadrado com dois cantos em 45 graus, como na logo.
  function contorno(c, x, y, t, corte) {
    c.beginPath();
    c.moveTo(x + corte, y);
    c.lineTo(x + t, y);
    c.lineTo(x + t, y + t - corte);
    c.lineTo(x + t - corte, y + t);
    c.lineTo(x, y + t);
    c.lineTo(x, y + corte);
    c.closePath();
  }

  // Desenha cada tipo de bloco uma vez só; depois é só copiar.
  function criarBloco(tipo, t) {
    const tela = document.createElement('canvas');
    tela.width = tela.height = t;
    const c = tela.getContext('2d');
    const [claro, cor, escuro] = CORES[tipo];
    const folga = Math.max(1, Math.round(t * .035)), lado = t - folga * 2, corte = Math.round(t * .24);
    contorno(c, folga, folga, lado, corte);
    c.save();
    c.clip();
    const luz = c.createLinearGradient(0, 0, t, t);
    luz.addColorStop(0, claro);
    luz.addColorStop(.34, cor);
    luz.addColorStop(.66, cor);
    luz.addColorStop(1, escuro);
    c.fillStyle = luz;
    c.fillRect(0, 0, t, t);
    // fio de luz na borda de cima e sombra embaixo
    const fio = Math.max(1, Math.round(t * .06));
    c.fillStyle = claro;
    c.globalAlpha = .85;
    c.fillRect(0, folga, t, fio);
    c.fillStyle = escuro;
    c.globalAlpha = .7;
    c.fillRect(0, t - folga - fio, t, fio);
    c.restore();
    c.strokeStyle = escuro;
    c.lineWidth = Math.max(1.5, t * .085);
    c.beginPath();
    SINAIS[tipo].forEach(([x, y], i) => i ? c.lineTo(x * t, y * t) : c.moveTo(x * t, y * t));
    c.stroke();
    return tela;
  }

  function paraCada(forma, fazer) {
    forma.forEach((linha, l) => linha.forEach((cheio, c) => { if (cheio) fazer(c, l); }));
  }

  function desenhar() {
    const larg = tabuleiro.width, alt = tabuleiro.height;
    ctx.fillStyle = '#050918';
    ctx.fillRect(0, 0, larg, alt);
    ctx.fillStyle = '#101a38';
    const fio = Math.max(1, Math.round(casa / 26));
    for (let c = 1; c < COLUNAS; c++) ctx.fillRect(c * casa, 0, fio, alt);
    for (let l = 1; l < LINHAS; l++) ctx.fillRect(0, l * casa, larg, fio);

    if (estado === 'inicio') {
      ABERTURA.forEach((linha, l) => [...linha].forEach((tipo, c) => {
        if (tipo !== '.') ctx.drawImage(blocos[tipo], c * casa, (LINHAS - ABERTURA.length + l) * casa);
      }));
      return;
    }

    if (rastro) {
      const forca = 1 - rastro.tempo / 200;
      paraCada(rastro.forma, (c, l) => {
        const topo = (rastro.de + l) * casa, base = (rastro.ate + l) * casa;
        const luz = ctx.createLinearGradient(0, topo, 0, base);
        luz.addColorStop(0, 'rgba(47,134,255,0)');
        luz.addColorStop(1, CORES[rastro.tipo][1]);
        ctx.globalAlpha = forca * .4;
        ctx.fillStyle = luz;
        ctx.fillRect((rastro.x + c) * casa, topo, casa, base - topo);
      });
      ctx.globalAlpha = 1;
    }

    campo.forEach((linha, l) => {
      const apagando = limpeza && limpeza.cheias.includes(l);
      if (!apagando) {
        linha.forEach((tipo, c) => { if (tipo) ctx.drawImage(blocos[tipo], c * casa, l * casa); });
        return;
      }
      // A linha se abre do meio para os lados, com luz na ponta.
      const p = 1 - Math.pow(1 - limpeza.tempo / TEMPO_LIMPEZA, 3);
      const abertura = p * larg / 2, ponta = Math.min(casa * .9, larg / 2 - abertura);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, l * casa, larg / 2 - abertura, casa);
      ctx.rect(larg / 2 + abertura, l * casa, larg / 2 - abertura, casa);
      ctx.clip();
      linha.forEach((tipo, c) => ctx.drawImage(blocos[tipo], c * casa, l * casa));
      ctx.fillStyle = '#eceef4';
      ctx.fillRect(larg / 2 - abertura - ponta, l * casa + fio, ponta, casa - fio * 2);
      ctx.fillRect(larg / 2 + abertura, l * casa + fio, ponta, casa - fio * 2);
      ctx.restore();
    });

    if (!peca) return;
    const sombra = alturaDeQueda();
    if (sombra !== peca.y) {
      ctx.fillStyle = CORES[peca.tipo][1];
      ctx.strokeStyle = CORES[peca.tipo][0];
      ctx.lineWidth = Math.max(1, casa * .06);
      const folga = casa * .1;
      paraCada(peca.forma, (c, l) => {
        contorno(ctx, (peca.x + c) * casa + folga, (sombra + l) * casa + folga, casa - folga * 2, casa * .22);
        ctx.globalAlpha = .12;
        ctx.fill();
        ctx.globalAlpha = .6;
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }
    paraCada(peca.forma, (c, l) => ctx.drawImage(blocos[peca.tipo], (peca.x + c) * casa, (peca.y + l) * casa));
  }

  function desenharProxima() {
    const larg = telaProxima.width, alt = telaProxima.height;
    ctxProxima.clearRect(0, 0, larg, alt);
    if (!proxima) return;
    const forma = PECAS[proxima].filter(linha => linha.some(Boolean));
    const t = Math.floor(Math.min(larg / 4, alt / 2.2));
    const bloco = criarBloco(proxima, t);
    // Encostada à esquerda, alinhada com o texto acima.
    const topo = Math.round((alt - forma.length * t) / 2);
    paraCada(forma, (c, l) => ctxProxima.drawImage(bloco, c * t, topo + l * t));
    telaProxima.setAttribute('aria-label', 'Próxima peça: ' + proxima);
  }

  // Ajusta o tabuleiro ao espaço livre, sempre em pixels inteiros da tela.
  function ajustar() {
    const densidade = Math.min(3, window.devicePixelRatio || 1);
    const css = getComputedStyle(jogo);
    const borda = parseFloat(getComputedStyle(moldura).paddingLeft) * 2;
    const largura = jogo.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
      - parseFloat(css.getPropertyValue('--reserva')) - borda;
    const altura = palco.clientHeight - borda;
    casa = Math.max(8, Math.floor(Math.min(largura / COLUNAS, altura / LINHAS) * densidade));
    tabuleiro.width = casa * COLUNAS;
    tabuleiro.height = casa * LINHAS;
    tabuleiro.style.width = tabuleiro.width / densidade + 'px';
    tabuleiro.style.height = tabuleiro.height / densidade + 'px';
    blocos = {};
    for (const tipo in PECAS) blocos[tipo] = criarBloco(tipo, casa);
    telaProxima.width = Math.round(telaProxima.clientWidth * densidade);
    telaProxima.height = Math.round(telaProxima.clientHeight * densidade);
    desenhar();
    desenharProxima();
  }

  addEventListener('resize', ajustar);
  new ResizeObserver(ajustar).observe(palco);
  proxima = sortear();
  ajustar();
  mostrarPlacar();
})();
