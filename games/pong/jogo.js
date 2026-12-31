// Pong do Artur Faleiros, desenhado em canvas.
(function () {
  'use strict';

  // Medidas da mesa. O jogo sempre calcula deitado: x vai de você (0) até o
  // computador (640) e y é o lado para onde a raquete anda. Com a tela em pé,
  // só o desenho é girado.
  const COMPRIDO = 640;
  const VITORIA = 7;
  const RAIO = 7, GROSSURA = 10, RECUO = 20;
  const VELOCIDADE = 330, ACELERA = 1.055, VELOCIDADE_MAXIMA = 620; // por segundo
  const ANGULO_MAXIMO = 52 * Math.PI / 180;
  const PASSO = 1 / 240; // o tempo é fatiado para a bola nunca pular a raquete
  const ESPERA_SAQUE = .8;

  const $ = id => document.getElementById(id);
  const jogo = $('jogo'), palco = $('palco'), moldura = $('moldura');
  const mesa = $('mesa'), ctx = mesa.getContext('2d');
  const aviso = $('aviso'), botaoJogar = $('jogar'), botaoPausa = $('pausa');
  const menosMovimento = matchMedia('(prefers-reduced-motion: reduce)');

  let estado = 'inicio'; // inicio, jogando, pausado, fim
  let largo = 320;       // tamanho da mesa no sentido das raquetes
  let raqueteAlt = 60;
  let emPe = false, escala = 1;
  let pontosVoce = 0, pontosComputador = 0;
  const voce = { y: 160, alvo: 160 };
  const computador = { y: 160, erro: 0 };
  const bola = { x: 320, y: 160, vx: 0, vy: 0, velocidade: VELOCIDADE };
  let saque = 0, ladoSaque = 1;
  let rastro = [], clarao = null;
  let teclas = new Set();
  let ultimoQuadro = 0, sobra = 0, quadro = 0;

  const limitar = (v, min, max) => Math.max(min, Math.min(max, v));

  /* ---------- regras ---------- */

  function prepararSaque(lado) {
    ladoSaque = lado; // -1 vai para você, 1 vai para o computador
    saque = ESPERA_SAQUE;
    bola.x = COMPRIDO / 2;
    bola.y = largo / 2;
    bola.vx = bola.vy = 0;
    bola.velocidade = VELOCIDADE;
    computador.erro = sortearErro();
    rastro = [];
  }

  function sacar() {
    const angulo = (Math.random() - .5) * 50 * Math.PI / 180;
    bola.vx = Math.cos(angulo) * bola.velocidade * ladoSaque;
    bola.vy = Math.sin(angulo) * bola.velocidade;
  }

  // O computador nunca mira exatamente no centro.
  function sortearErro() { return (Math.random() - .5) * raqueteAlt * .9; }

  // Quanto mais longe do centro da raquete, mais aberto o ângulo de volta.
  function rebater(raqueteY, sentido) {
    const ponto = limitar((bola.y - raqueteY) / (raqueteAlt / 2), -1, 1);
    const angulo = ponto * ANGULO_MAXIMO;
    bola.velocidade = Math.min(VELOCIDADE_MAXIMA, bola.velocidade * ACELERA);
    bola.vx = Math.cos(angulo) * bola.velocidade * sentido;
    bola.vy = Math.sin(angulo) * bola.velocidade;
  }

  function moverRaquetes(dt) {
    const sentido = (teclas.has('mais') ? 1 : 0) - (teclas.has('menos') ? 1 : 0);
    const min = raqueteAlt / 2, max = largo - raqueteAlt / 2;
    if (sentido) voce.alvo = voce.y + sentido * 440 * dt;
    voce.alvo = limitar(voce.alvo, min, max);
    voce.y += limitar(voce.alvo - voce.y, -2000 * dt, 2000 * dt);

    // O computador só corre atrás da bola que vem para ele, e tem fôlego
    // limitado: ângulo aberto e bola rápida vencem.
    const vindo = bola.vx > 0 && bola.x > COMPRIDO * .35;
    const destino = vindo ? bola.y + computador.erro : largo / 2;
    const ritmo = (vindo ? 220 : 120) * largo / 320 * dt;
    if (Math.abs(destino - computador.y) > 3) computador.y += limitar(destino - computador.y, -ritmo, ritmo);
    computador.y = limitar(computador.y, min, max);
  }

  function moverBola(dt) {
    if (saque > 0) {
      saque -= dt;
      if (saque <= 0) sacar();
      return;
    }
    const antes = bola.x;
    bola.x += bola.vx * dt;
    bola.y += bola.vy * dt;

    // Paredes: a velocidade sempre aponta para dentro, então a bola não gruda.
    if (bola.y < RAIO) { bola.y = RAIO; bola.vy = Math.abs(bola.vy); }
    if (bola.y > largo - RAIO) { bola.y = largo - RAIO; bola.vy = -Math.abs(bola.vy); }

    // Só há batida no instante em que a bola cruza a frente da raquete.
    const frenteVoce = RECUO + GROSSURA + RAIO, frenteComputador = COMPRIDO - frenteVoce;
    const alcance = raqueteAlt / 2 + RAIO * .8;
    if (bola.vx < 0 && antes >= frenteVoce && bola.x < frenteVoce && Math.abs(bola.y - voce.y) <= alcance) {
      bola.x = frenteVoce;
      rebater(voce.y, 1);
      computador.erro = sortearErro();
    } else if (bola.vx > 0 && antes <= frenteComputador && bola.x > frenteComputador && Math.abs(bola.y - computador.y) <= alcance) {
      bola.x = frenteComputador;
      rebater(computador.y, -1);
    }

    if (bola.x < -RAIO * 2) marcar('computador');
    else if (bola.x > COMPRIDO + RAIO * 2) marcar('voce');
  }

  function marcar(quem) {
    if (quem === 'voce') pontosVoce++;
    else pontosComputador++;
    if (!menosMovimento.matches) clarao = { lado: quem === 'voce' ? 1 : -1, tempo: 0 };
    mostrarPlacar();
    if (pontosVoce === VITORIA || pontosComputador === VITORIA) return terminar();
    anunciar('Você ' + pontosVoce + ', computador ' + pontosComputador);
    prepararSaque(quem === 'voce' ? 1 : -1); // saca para quem levou o ponto
  }

  function passo(dt) {
    moverRaquetes(dt);
    moverBola(dt);
  }

  /* ---------- andamento ---------- */

  function rodar(agora) {
    if (estado !== 'jogando') return;
    const dt = Math.min(.1, (agora - ultimoQuadro) / 1000);
    ultimoQuadro = agora;
    sobra += dt;
    while (sobra >= PASSO && estado === 'jogando') { passo(PASSO); sobra -= PASSO; }
    if (clarao && (clarao.tempo += dt) > .5) clarao = null;
    if (saque <= 0) rastro.push({ x: bola.x, y: bola.y, t: agora });
    rastro = rastro.filter(p => agora - p.t < 130);
    desenhar();
    if (estado === 'jogando') quadro = requestAnimationFrame(rodar);
  }

  function seguir() {
    estado = 'jogando';
    teclas.clear();
    aviso.hidden = true;
    botaoPausa.disabled = false;
    botaoPausa.setAttribute('aria-label', 'Pausar');
    jogo.classList.remove('pausado');
    jogo.classList.add('jogando');
    mesa.focus({ preventScroll: true });
    cancelAnimationFrame(quadro);
    rastro = [];
    sobra = 0;
    ultimoQuadro = performance.now();
    quadro = requestAnimationFrame(rodar);
  }

  function comecar() {
    pontosVoce = pontosComputador = 0;
    clarao = null;
    voce.y = voce.alvo = computador.y = largo / 2;
    mostrarPlacar();
    prepararSaque(Math.random() < .5 ? -1 : 1);
    seguir();
  }

  function pausar() {
    if (estado !== 'jogando') return;
    estado = 'pausado';
    teclas.clear();
    jogo.classList.remove('jogando');
    jogo.classList.add('pausado');
    botaoPausa.setAttribute('aria-label', 'Continuar');
    mostrarAviso('pausa', 'Pausado', 'O placar está ' + pontosVoce + ' a ' + pontosComputador + '.', 'Continuar');
    botaoJogar.focus({ preventScroll: true });
    anunciar('Jogo pausado');
  }

  function terminar() {
    estado = 'fim';
    clarao = null;
    teclas.clear();
    jogo.classList.remove('jogando');
    botaoPausa.disabled = true;
    const ganhou = pontosVoce > pontosComputador;
    const titulo = ganhou ? 'Você venceu' : 'O computador venceu';
    const resultado = ganhou
      ? 'Foi ' + pontosVoce + ' a ' + pontosComputador + '.'
      : 'Foi ' + pontosComputador + ' a ' + pontosVoce + '. Rebata com a ponta da raquete para abrir o ângulo.';
    mostrarAviso('fim', titulo, resultado, 'Jogar de novo');
    anunciar('Fim de jogo. ' + titulo + '. ' + resultado);
    desenhar();
    // Uma pausa curta evita recomeçar sem querer.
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

  function mostrarPlacar() {
    $('pontos-voce').textContent = pontosVoce;
    $('pontos-computador').textContent = pontosComputador;
    // Uma marca acesa por ponto.
    [...$('marcas-voce').children].forEach((m, i) => m.classList.toggle('feito', i < pontosVoce));
    [...$('marcas-computador').children].forEach((m, i) => m.classList.toggle('feito', i < pontosComputador));
  }

  /* ---------- comandos ---------- */

  const TECLAS = {
    ArrowUp: 'menos', ArrowLeft: 'menos', w: 'menos', a: 'menos',
    ArrowDown: 'mais', ArrowRight: 'mais', s: 'mais', d: 'mais'
  };
  const nomeTecla = e => e.key.length === 1 ? e.key.toLowerCase() : e.key;

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tecla = nomeTecla(e);
    const emControle = e.target.closest && e.target.closest('a, button');
    if (emControle && (tecla === ' ' || tecla === 'Enter')) {
      if (e.repeat) e.preventDefault(); // tecla presa não aciona o botão
      return;
    }
    if (tecla === ' ' || tecla.startsWith('Arrow')) e.preventDefault(); // não rolam a página
    if (TECLAS[tecla]) { if (estado === 'jogando') teclas.add(TECLAS[tecla]); }
    else if ((tecla === 'Escape' || tecla === 'p') && !e.repeat) {
      if (estado === 'pausado') seguir();
      else pausar();
    }
  });
  addEventListener('keyup', e => teclas.delete(TECLAS[nomeTecla(e)]));

  // Mouse e dedo valem na página toda, então o dedo não precisa cobrir a raquete.
  function seguirPonteiro(e) {
    if (estado !== 'jogando') return;
    const area = mesa.getBoundingClientRect();
    voce.alvo = (emPe ? e.clientX - area.left : e.clientY - area.top) / (emPe ? area.width : area.height) * largo;
  }
  addEventListener('pointermove', seguirPonteiro);
  addEventListener('pointerdown', e => { if (!e.target.closest('a, button')) seguirPonteiro(e); });

  botaoJogar.addEventListener('click', () => { estado === 'pausado' ? seguir() : comecar(); });
  botaoPausa.addEventListener('click', () => { estado === 'pausado' ? seguir() : pausar(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });
  addEventListener('blur', pausar);
  addEventListener('pagehide', pausar);

  /* ---------- desenho ---------- */

  // Retângulo com dois cantos em 45 graus, como na logo.
  function placa(x, y, l, a, corte) {
    ctx.beginPath();
    ctx.moveTo(x + corte, y);
    ctx.lineTo(x + l, y);
    ctx.lineTo(x + l, y + a - corte);
    ctx.lineTo(x + l - corte, y + a);
    ctx.lineTo(x, y + a);
    ctx.lineTo(x, y + corte);
    ctx.closePath();
  }

  function losango(x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
  }

  function desenharRaquete(x, y, cores) {
    const luz = ctx.createLinearGradient(0, y - raqueteAlt / 2, 0, y + raqueteAlt / 2);
    cores.forEach((cor, i) => luz.addColorStop(i / (cores.length - 1), cor));
    ctx.fillStyle = luz;
    placa(x, y - raqueteAlt / 2, GROSSURA, raqueteAlt, 6);
    ctx.fill();
  }

  function desenhar() {
    // Em pé, a mesa gira: você fica embaixo e o computador em cima.
    if (emPe) ctx.setTransform(0, -escala, escala, 0, 0, COMPRIDO * escala);
    else ctx.setTransform(escala, 0, 0, escala, 0, 0);

    const fundo = ctx.createLinearGradient(0, 0, COMPRIDO, 0);
    fundo.addColorStop(0, '#0b1430');
    fundo.addColorStop(.5, '#050918');
    fundo.addColorStop(1, '#071a42');
    ctx.fillStyle = fundo;
    ctx.fillRect(0, 0, COMPRIDO, largo);

    // Rede feita de barras inclinadas, a mesma barra do </> da logo.
    ctx.fillStyle = '#24366e';
    const barras = Math.round(largo / 26), vao = largo / barras;
    for (let i = 0; i < barras; i++) {
      const y = i * vao + vao * .2, meio = COMPRIDO / 2;
      ctx.beginPath();
      ctx.moveTo(meio + 1, y);
      ctx.lineTo(meio + 6, y);
      ctx.lineTo(meio - 1, y + vao * .6);
      ctx.lineTo(meio - 6, y + vao * .6);
      ctx.closePath();
      ctx.fill();
    }

    // Trilhas de circuito nos dois cantos opostos.
    ctx.strokeStyle = '#1b2a5a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(70, 0); ctx.lineTo(70, 34); ctx.lineTo(100, 64); ctx.lineTo(190, 64);
    ctx.moveTo(86, 0); ctx.lineTo(86, 28); ctx.lineTo(106, 48); ctx.lineTo(150, 48);
    ctx.moveTo(COMPRIDO - 70, largo); ctx.lineTo(COMPRIDO - 70, largo - 34); ctx.lineTo(COMPRIDO - 100, largo - 64); ctx.lineTo(COMPRIDO - 190, largo - 64);
    ctx.moveTo(COMPRIDO - 86, largo); ctx.lineTo(COMPRIDO - 86, largo - 28); ctx.lineTo(COMPRIDO - 106, largo - 48); ctx.lineTo(COMPRIDO - 150, largo - 48);
    ctx.stroke();

    if (clarao) {
      const x = clarao.lado > 0 ? COMPRIDO : 0;
      const luz = ctx.createLinearGradient(x, 0, x - clarao.lado * 120, 0);
      luz.addColorStop(0, '#2f86ff');
      luz.addColorStop(1, 'rgba(47,134,255,0)');
      ctx.globalAlpha = Math.pow(1 - clarao.tempo / .5, 2) * .6;
      ctx.fillStyle = luz;
      ctx.fillRect(clarao.lado > 0 ? COMPRIDO - 120 : 0, 0, 120, largo);
      ctx.globalAlpha = 1;
    }

    desenharRaquete(RECUO, voce.y, ['#ffffff', '#d9deec', '#8fb4ff']);
    desenharRaquete(COMPRIDO - RECUO - GROSSURA, computador.y, ['#7cc8ff', '#2f86ff', '#1f5bff']);

    if (estado === 'inicio' || estado === 'fim') return;

    // Rastro de luz da bola.
    if (!menosMovimento.matches) {
      rastro.forEach((p, i) => {
        const f = (i + 1) / rastro.length;
        ctx.globalAlpha = f * .3;
        ctx.fillStyle = '#2f86ff';
        losango(p.x, p.y, RAIO * 1.2 * f);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }

    // Antes do saque, uma mira se fecha em volta da bola.
    if (saque > 0) {
      const r = menosMovimento.matches ? 16 : 13 + 22 * saque / ESPERA_SAQUE;
      ctx.strokeStyle = '#35bfff';
      ctx.lineWidth = 2;
      losango(bola.x, bola.y, r);
      ctx.stroke();
      ctx.fillStyle = '#35bfff';
      losango(bola.x + ladoSaque * (r + 9), bola.y, 3.5);
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    losango(bola.x, bola.y, RAIO * 1.25);
    ctx.fill();
  }

  // Ajusta a mesa ao espaço livre, com nitidez em telas de alta densidade.
  function ajustar() {
    const densidade = Math.min(3, window.devicePixelRatio || 1);
    const borda = parseFloat(getComputedStyle(moldura).paddingLeft) * 2;
    const larguraLivre = palco.clientWidth - borda, alturaLivre = palco.clientHeight - borda;
    const virou = emPe !== alturaLivre > larguraLivre;
    emPe = alturaLivre > larguraLivre;

    const novoLargo = emPe ? 420 : 320;
    if (novoLargo !== largo) {
      // Mantém cada coisa na mesma proporção quando o celular vira.
      const k = novoLargo / largo;
      for (const coisa of [voce, computador, bola]) coisa.y *= k;
      voce.alvo *= k;
      largo = novoLargo;
      raqueteAlt = largo * .1875;
      rastro = [];
    }
    const caixa = emPe ? [largo, COMPRIDO] : [COMPRIDO, largo];
    escala = Math.max(.2, Math.min(larguraLivre / caixa[0], alturaLivre / caixa[1])) * densidade;
    mesa.width = Math.floor(caixa[0] * escala);
    mesa.height = Math.floor(caixa[1] * escala);
    mesa.style.width = mesa.width / densidade + 'px';
    mesa.style.height = mesa.height / densidade + 'px';
    if (virou) pausar();
    desenhar();
  }

  for (const lado of ['marcas-voce', 'marcas-computador']) {
    for (let i = 0; i < VITORIA; i++) $(lado).append(document.createElement('i'));
  }
  addEventListener('resize', ajustar);
  new ResizeObserver(ajustar).observe(palco);
  ajustar();
  mostrarPlacar();
})();
