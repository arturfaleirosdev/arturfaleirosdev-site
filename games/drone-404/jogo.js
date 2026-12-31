// Drone 404, jogo do Artur Faleiros desenhado em canvas. Nenhuma imagem de fora.
(function () {
  'use strict';

  const L = 360, A = 560, CHAO = 72;             // tamanho do mundo
  const PX = 104, RAIO = 13;                     // posição e corpo do drone
  const GRAVIDADE = 1500, PULO = -430, QUEDA = 620;
  const TORRE = 62, ENTRE = 210;                  // largura da torre e distância entre elas
  const MEIO = (TORRE + ENTRE) / 2;              // onde fica a bateria, entre duas torres
  const PASSO = 1 / 240;                         // tempo fatiado para não atravessar torre

  const $ = id => document.getElementById(id);
  const jogo = $('jogo'), palco = $('palco'), moldura = $('moldura');
  const tela = $('tela'), ctx = tela.getContext('2d');
  const aviso = $('aviso'), botaoJogar = $('jogar'), botaoPausa = $('pausa');
  const menosMovimento = matchMedia('(prefers-reduced-motion: reduce)');
  const guarda = {
    ler: () => { try { return Number(localStorage.getItem('drone-recorde')) || 0; } catch { return 0; } },
    por: v => { try { localStorage.setItem('drone-recorde', v); } catch { /* sem armazenamento */ } }
  };

  let estado = 'inicio'; // inicio, espera, jogando, caindo, pausado, fim
  let antesDaPausa = 'espera';
  let y = A * .42, vy = 0, motor = 0, andou = 0, tempo = 0;
  let torres = [], pontos = 0, recorde = guarda.ler(), clarao = 0;
  let escala = 1, ultimo = 0, sobra = 0, quadro = 0;

  const limitar = (v, min, max) => Math.max(min, Math.min(max, v));
  // Fica mais difícil aos poucos e para de apertar em 30 pontos.
  const aperto = () => Math.min(1, pontos / 30);
  const vao = () => 158 - 34 * aperto();
  const velocidade = () => 142 + 46 * aperto();

  /* ---------- regras ---------- */

  function novaTorre(x) {
    const abertura = vao(), margem = 56;
    const anterior = torres.length ? torres[torres.length - 1].meio : A * .42;
    const min = margem + abertura / 2, max = A - CHAO - margem - abertura / 2;
    // O próximo vão nunca fica longe demais do anterior.
    const meio = limitar(anterior + (Math.random() - .5) * 340, min, max);
    // De vez em quando há uma bateria no caminho até a próxima torre. Vale 2 pontos.
    const bateria = Math.random() < .4 ? { y: limitar(meio + (Math.random() - .5) * 150, 40, A - CHAO - 40), pega: false } : null;
    torres.push({ x, meio, abertura, passou: false, bateria });
  }

  function bateu() {
    if (y + RAIO >= A - CHAO) return true;
    return torres.some(c => {
      for (const [topo, base] of [[-400, c.meio - c.abertura / 2], [c.meio + c.abertura / 2, A]]) {
        const dx = PX - limitar(PX, c.x, c.x + TORRE), dy = y - limitar(y, topo, base);
        if (dx * dx + dy * dy < RAIO * RAIO) return true;
      }
      return false;
    });
  }

  function passo(dt) {
    vy = Math.min(QUEDA, vy + GRAVIDADE * dt);
    y += vy * dt;
    if (y < RAIO) { y = RAIO; vy = Math.max(0, vy); }
    if (estado === 'caindo') {
      if (y + RAIO >= A - CHAO) { y = A - CHAO - RAIO; terminar(); }
      return;
    }
    const d = velocidade() * dt;
    andou += d;
    for (const c of torres) {
      c.x -= d;
      if (!c.passou && c.x + TORRE / 2 < PX) {
        c.passou = true;
        somar(1);
      }
      const b = c.bateria;
      if (b && !b.pega && Math.hypot(c.x + MEIO - PX, b.y - y) < RAIO + 13) { b.pega = true; somar(2); }
    }
    if (torres.length && torres[0].x < -ENTRE) torres.shift();
    if (torres[torres.length - 1].x < L + 60) novaTorre(torres[torres.length - 1].x + ENTRE);
    if (bateu()) {
      estado = 'caindo';
      if (!menosMovimento.matches) clarao = 1;
      if (y + RAIO >= A - CHAO) { y = A - CHAO - RAIO; terminar(); }
      else vy = Math.min(vy, -120);
    }
  }

  function somar(n) {
    pontos += n;
    $('pontos').textContent = pontos;
  }

  function subir() {
    if (estado === 'espera') { estado = 'jogando'; novaTorre(L + 80); }
    if (estado !== 'jogando') return;
    vy = PULO;
    motor = 1;
  }

  /* ---------- andamento ---------- */

  function rodar(agora) {
    if (!['espera', 'jogando', 'caindo'].includes(estado)) return;
    const dt = Math.min(.1, (agora - ultimo) / 1000);
    ultimo = agora;
    tempo += dt;
    motor = Math.max(0, motor - dt * 4);
    clarao = Math.max(0, clarao - dt * 5);
    if (estado === 'espera') {
      andou += velocidade() * dt;
      y = A * .42 + (menosMovimento.matches ? 0 : Math.sin(tempo * 4) * 7);
    } else {
      sobra += dt;
      while (sobra >= PASSO && (estado === 'jogando' || estado === 'caindo')) { passo(PASSO); sobra -= PASSO; }
    }
    desenhar();
    quadro = requestAnimationFrame(rodar);
  }

  function seguir(novo) {
    estado = novo;
    aviso.hidden = true;
    botaoPausa.disabled = false;
    botaoPausa.setAttribute('aria-label', 'Pausar');
    jogo.classList.remove('pausado');
    jogo.classList.add('jogando');
    tela.focus({ preventScroll: true });
    cancelAnimationFrame(quadro);
    sobra = 0;
    ultimo = performance.now();
    quadro = requestAnimationFrame(rodar);
  }

  function comecar() {
    pontos = vy = motor = clarao = 0;
    torres = [];
    y = A * .42;
    $('pontos').textContent = 0;
    seguir('espera');
  }

  function pausar() {
    if (estado !== 'jogando' && estado !== 'espera') return;
    antesDaPausa = estado;
    estado = 'pausado';
    jogo.classList.remove('jogando');
    jogo.classList.add('pausado');
    botaoPausa.setAttribute('aria-label', 'Continuar');
    mostrarAviso('pausa', 'Pausado', 'Você está com ' + contar(pontos) + '.', 'Continuar');
    botaoJogar.focus({ preventScroll: true });
    $('anuncio').textContent = 'Jogo pausado';
  }

  const contar = n => n === 1 ? '1 ponto' : n + ' pontos';

  function terminar() {
    estado = 'fim';
    clarao = 0;
    jogo.classList.remove('jogando');
    botaoPausa.disabled = true;
    const novo = pontos > recorde;
    if (novo) { recorde = pontos; guarda.por(recorde); $('recorde').textContent = recorde; }
    const texto = 'Você fez ' + contar(pontos) + (novo ? ', seu novo recorde!' : '. Seu recorde é ' + recorde + '.');
    mostrarAviso('fim', novo ? 'Novo recorde' : 'Bateu!', texto, 'Voar de novo');
    $('anuncio').textContent = 'Fim de jogo. ' + texto;
    // Uma pausa curta evita recomeçar sem querer.
    botaoJogar.disabled = true;
    setTimeout(() => {
      botaoJogar.disabled = false;
      if (estado === 'fim') botaoJogar.focus({ preventScroll: true });
    }, 450);
  }

  function mostrarAviso(tipo, titulo, texto, botao) {
    aviso.dataset.tipo = tipo;
    $('aviso-titulo').textContent = titulo;
    $('aviso-texto').textContent = texto;
    botaoJogar.textContent = botao;
    aviso.hidden = false;
  }

  /* ---------- comandos ---------- */

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tecla = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (e.target.closest?.('a, button') && (tecla === ' ' || tecla === 'Enter')) {
      if (e.repeat) e.preventDefault();
      return;
    }
    if ([' ', 'ArrowUp', 'w'].includes(tecla)) {
      e.preventDefault();
      if (!e.repeat) subir();
    } else if ((tecla === 'Escape' || tecla === 'p') && !e.repeat) {
      estado === 'pausado' ? seguir(antesDaPausa) : pausar();
    }
  });
  addEventListener('pointerdown', e => { if (e.isPrimary && e.button === 0 && !e.target.closest('a, button')) subir(); });
  botaoJogar.addEventListener('click', () => { estado === 'pausado' ? seguir(antesDaPausa) : comecar(); });
  botaoPausa.addEventListener('click', () => { estado === 'pausado' ? seguir(antesDaPausa) : pausar(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });
  addEventListener('blur', pausar);
  addEventListener('pagehide', pausar);

  /* ---------- desenho ---------- */

  function forma(cor, pontosDaForma) {
    ctx.fillStyle = cor;
    ctx.beginPath();
    pontosDaForma.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
    ctx.closePath();
    ctx.fill();
  }

  // Prédios ao longe. Cada camada se repete e anda numa velocidade.
  function cidade(ritmo, cor, luz, base, semente) {
    const largura = 44, desvio = (andou * ritmo) % (largura * 12);
    for (let i = -1; i < 24; i++) {
      const n = ((i % 12) + 12) % 12, x = i * largura - desvio;
      if (x > L || x < -largura) continue;
      const alto = base + ((n * semente) % 7) * 13, topo = A - CHAO - alto;
      forma(cor, [[x, A - CHAO], [x, topo + 9], [x + 9, topo], [x + largura - 3, topo], [x + largura - 3, A - CHAO]]);
      ctx.fillStyle = luz;
      for (let j = 0; j < 4; j++) if ((n * 5 + j * semente) % 3) ctx.fillRect(x + 10 + (j % 2) * 15, topo + 18 + j * 15, 6, 6);
    }
  }

  function desenharTorre(c) {
    const fim = c.meio - c.abertura / 2, inicio = c.meio + c.abertura / 2, x = c.x, d = x + TORRE;
    // Racks de servidor com luzes. A ponta tem os cantos em 45 graus, como na logo.
    forma('#aab6d6', [[x, -10], [d, -10], [d, fim - 10], [d - 10, fim], [x + 10, fim], [x, fim - 10]]);
    forma('#aab6d6', [[x + 10, inicio], [d - 10, inicio], [d, inicio + 10], [d, A - CHAO], [x, A - CHAO], [x, inicio + 10]]);
    ctx.fillStyle = '#ff5d6c';
    ctx.fillRect(x + 10, fim - 5, TORRE - 20, 5);
    ctx.fillRect(x + 10, inicio, TORRE - 20, 5);
    const modulo = (topo, n) => {
      ctx.fillStyle = '#101a3c';
      ctx.fillRect(x + 5, topo, TORRE - 10, 18);
      ctx.fillStyle = '#2b3d78';
      for (let i = 0; i < 3; i++) ctx.fillRect(x + 11, topo + 4 + i * 4, 22, 2);
      const pisca = menosMovimento.matches || (Math.floor(tempo * 3) + n * 7) % 5;
      ctx.fillStyle = pisca ? '#4be08a' : '#1c5a3b';
      ctx.fillRect(d - 23, topo + 7, 5, 5);
      ctx.fillStyle = n % 3 ? '#35bfff' : '#ffb23e';
      ctx.fillRect(d - 14, topo + 7, 5, 5);
    };
    for (let t = fim - 32, n = 0; t > -20; t -= 21, n++) modulo(t, n);
    for (let t = inicio + 14, n = 1; t < A - CHAO - 17; t += 21, n++) modulo(t, n);
  }

  function desenharBateria(c) {
    if (!c.bateria || c.bateria.pega) return;
    const x = c.x + MEIO, y = c.bateria.y + (menosMovimento.matches ? 0 : Math.sin(tempo * 3 + c.meio) * 3);
    forma('#eceef4', [[x - 4, y - 15], [x + 4, y - 15], [x + 4, y - 11], [x + 9, y - 11], [x + 9, y + 9], [x + 5, y + 13], [x - 9, y + 13], [x - 9, y - 11], [x - 4, y - 11]]);
    forma('#4be08a', [[x + 2, y - 8], [x - 6, y + 3], [x - 1, y + 3], [x - 3, y + 10], [x + 6, y - 1], [x + 1, y - 1]]);
  }

  function desenharDrone() {
    ctx.save();
    ctx.translate(PX, y);
    ctx.rotate(estado === 'espera' ? 0 : limitar(vy / 900, -.3, .6));
    const caiu = estado === 'caindo' || estado === 'fim';
    // Hélices: a largura muda rápido e parece que giram.
    const giro = caiu || menosMovimento.matches ? 13 : 7 + Math.abs(Math.sin(tempo * 38)) * 8;
    for (const lado of [-15, 15]) {
      ctx.fillStyle = '#7f8db5';
      ctx.fillRect(lado - 1.5, -12, 3, 9);
      ctx.fillStyle = '#d7e4ff';
      ctx.fillRect(lado - giro, -14, giro * 2, 3);
      if (motor) forma('rgba(53,191,255,' + motor * .8 + ')', [[lado - 4, 3], [lado + 4, 3], [lado, 6 + motor * 12]]);
    }
    forma('#7f8db5', [[-18, -5], [18, -5], [18, 0], [12, 3], [-12, 3], [-18, 0]]);
    forma('#eceef4', [[-10, -9], [10, -9], [14, -5], [14, 6], [8, 12], [-8, 12], [-14, 6], [-14, -5]]);
    forma('#0b1430', [[-4, -5], [9, -5], [12, -2], [12, 4], [8, 8], [-4, 8], [-7, 5], [-7, -2]]);
    ctx.fillStyle = caiu ? '#ff5d6c' : '#35bfff';
    if (caiu) ctx.fillRect(-2, 1, 11, 3); else ctx.fillRect(3, -2, 6, 7);
    ctx.restore();
  }

  function desenhar() {
    ctx.setTransform(escala, 0, 0, escala, 0, 0);
    const ceu = ctx.createLinearGradient(0, 0, 0, A - CHAO);
    ceu.addColorStop(0, '#071033');
    ceu.addColorStop(.6, '#12307c');
    ceu.addColorStop(1, '#2f78d8');
    ctx.fillStyle = ceu;
    ctx.fillRect(0, 0, L, A);
    ctx.fillStyle = '#c9dcff';
    for (let i = 0; i < 26; i++) ctx.fillRect((i * 97 + 31) % L, (i * 53 + 17) % 230, i % 4 ? 1.5 : 2.5, i % 4 ? 1.5 : 2.5);
    forma('#eceef4', [[276, 58], [300, 58], [314, 72], [314, 96], [300, 110], [276, 110], [262, 96], [262, 72]]);
    forma('#c5cfe8', [[284, 70], [292, 70], [296, 74], [296, 82], [292, 86], [284, 86], [280, 82], [280, 74]]);

    cidade(.12, '#163a86', '#3f7fd6', 88, 5);
    cidade(.3, '#0b1f52', '#ffd23e', 40, 4);
    torres.forEach(c => { desenharTorre(c); desenharBateria(c); });

    // Chão com as barras inclinadas do </> da logo.
    ctx.fillStyle = '#0a1128';
    ctx.fillRect(0, A - CHAO, L, CHAO);
    ctx.fillStyle = '#35bfff';
    ctx.fillRect(0, A - CHAO, L, 3);
    for (let x = -(andou % 28) - 28; x < L + 28; x += 28) forma('#1e3a86', [[x + 12, A - CHAO + 3], [x + 26, A - CHAO + 3], [x + 14, A - CHAO + 20], [x, A - CHAO + 20]]);

    if (estado !== 'inicio') desenharDrone(); // no começo ele ficaria atrás do texto
    if (estado === 'espera') {
      ctx.fillStyle = '#eceef4';
      ctx.font = "600 21px 'Chakra Petch', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillText(matchMedia('(pointer: coarse)').matches ? 'Toque para voar' : 'Clique ou Espaço para voar', L / 2, A * .6);
    }
    if (clarao) { ctx.fillStyle = 'rgba(255,255,255,' + clarao * .7 + ')'; ctx.fillRect(0, 0, L, A); }
  }

  // Ajusta o jogo ao espaço livre, com nitidez em telas de alta densidade.
  function ajustar() {
    const densidade = Math.min(3, devicePixelRatio || 1);
    const borda = parseFloat(getComputedStyle(moldura).paddingLeft) * 2;
    const lado = innerWidth <= 760 ? palco.clientWidth : innerWidth - 340;
    escala = Math.max(.3, Math.min((lado - borda) / L, (palco.clientHeight - borda) / A)) * densidade;
    tela.width = Math.floor(L * escala);
    tela.height = Math.floor(A * escala);
    tela.style.width = tela.width / densidade + 'px';
    tela.style.height = tela.height / densidade + 'px';
    desenhar();
  }

  $('recorde').textContent = recorde;
  addEventListener('resize', ajustar);
  new ResizeObserver(ajustar).observe(palco);
  ajustar();
})();
