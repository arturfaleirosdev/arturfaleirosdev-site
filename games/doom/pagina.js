// Página do DOOM: baixa o jogo só quando a pessoa pede, liga o motor e os comandos.
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const jogo = $('jogo'), palco = $('palco'), tela = $('canvas'), aviso = $('aviso'), botaoJogar = $('jogar'), barra = $('barra');
  const toque = matchMedia('(pointer: coarse)');
  let ligado = false;

  /* ---------- carregar ---------- */

  async function baixar(nome, andamento) {
    const r = await fetch('motor/' + nome);
    if (!r.ok) throw new Error(nome + ' ' + r.status);
    const total = Number(r.headers.get('Content-Encoding') ? 0 : r.headers.get('Content-Length'));
    if (!r.body || !total) { const b = new Uint8Array(await r.arrayBuffer()); andamento(1); return b; }
    const partes = [], leitor = r.body.getReader();
    let lido = 0;
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      partes.push(value);
      andamento((lido += value.length) / total);
    }
    const tudo = new Uint8Array(lido);
    let onde = 0;
    for (const p of partes) { tudo.set(p, onde); onde += p.length; }
    return tudo;
  }

  const esperar = (texto) => { $('aviso-texto').textContent = texto; };

  async function comecar() {
    if (ligado) return location.reload();
    ligado = true;
    botaoJogar.hidden = $('teclas').hidden = true;
    barra.hidden = false;
    esperar('Baixando o jogo...');
    try {
      const feito = [0, 0, 1];
      const marcar = i => v => { feito[i] = v; barra.value = feito[0] * .66 + feito[1] * .34; };
      const [episodio, motor, ajustes] = await Promise.all([baixar('doom1.wad', marcar(0)), baixar('doom.wasm', marcar(1)), baixar('default.cfg', () => {})]);
      esperar('Ligando o motor...');
      await ligar(episodio, motor, ajustes);
    } catch (erro) {
      console.error(erro);
      parar('Não carregou', 'Confira a internet e tente de novo.', 'Tentar de novo');
    }
  }

  function ligar(episodio, motor, ajustes) {
    return new Promise((certo, errado) => {
      window.Module = {
        canvas: tela,
        wasmBinary: motor.buffer,
        noInitialRun: true,
        print: () => {},
        printErr: t => console.warn(t),
        onAbort: () => parar('O jogo parou', 'O motor teve um problema. O que você salvou continua guardado.', 'Abrir de novo'),
        quit: () => parar('Até a próxima', 'O que você salvou continua guardado neste navegador.', 'Jogar de novo'),
        onRuntimeInitialized() {
          const FS = Module.FS;
          FS.writeFile('/doom1.wad', episodio);
          FS.writeFile('/default.cfg', ajustes);
          FS.mkdir('/salvos');
          // Os jogos salvos ficam neste navegador. Sem armazenamento, o jogo roda e só não guarda.
          const guardar = () => FS.syncfs(false, () => {});
          const rodar = pode => {
            if (pode) {
              setInterval(guardar, 4000);
              addEventListener('pagehide', guardar);
            }
            mostrarJogo();
            Module.callMain(['-iwad', 'doom1.wad', '-window', '-geometry', '960x720', '-config', 'default.cfg', '-savedir', '/salvos']);
            certo();
          };
          try {
            FS.mount(FS.filesystems.IDBFS, {}, '/salvos');
            FS.syncfs(true, e => rodar(!e));
          } catch { rodar(false); }
        }
      };
      const s = document.createElement('script');
      s.src = 'motor/doom.js';
      s.onerror = () => errado(new Error('doom.js'));
      document.body.append(s);
    });
  }

  function mostrarJogo() {
    aviso.hidden = true;
    jogo.classList.add('jogando');
    $('toque').hidden = false;
    $('cheia').hidden = !document.fullscreenEnabled;
    tela.focus({ preventScroll: true });
  }

  function parar(titulo, texto, botao) {
    document.exitPointerLock?.();
    if (document.fullscreenElement) document.exitFullscreen();
    jogo.classList.remove('jogando');
    $('toque').hidden = $('cheia').hidden = barra.hidden = true;
    $('aviso-titulo').textContent = titulo;
    esperar(texto);
    botaoJogar.textContent = botao;
    botaoJogar.hidden = aviso.hidden = false;
    botaoJogar.focus({ preventScroll: true });
  }

  botaoJogar.addEventListener('click', comecar);
  $('cheia').addEventListener('click', () => { palco.requestFullscreen().catch(() => {}); tela.focus({ preventScroll: true }); });

  /* ---------- teclas ---------- */

  const CODIGOS = { Escape: 27, Enter: 13, Space: 32, KeyE: 69, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Digit1: 49, Digit2: 50, Digit3: 51, Digit4: 52 };
  const NOMES = { Space: ' ', KeyE: 'e', Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4' };
  function tecla(tipo, code) {
    const e = new KeyboardEvent(tipo, { code, key: NOMES[code] || code, bubbles: true, cancelable: true });
    for (const k of ['keyCode', 'which']) Object.defineProperty(e, k, { value: CODIGOS[code] });
    e.daPagina = true;
    window.dispatchEvent(e);
  }

  for (const tipo of ['keydown', 'keyup']) {
    addEventListener(tipo, e => {
      if (e.daPagina) return;
      if (!jogo.classList.contains('jogando')) { e.stopImmediatePropagation(); return; }
      if (tipo === 'keydown') ultimaTecla = performance.now();
    }, true);
  }

  // O navegador fica com o Esc que solta o mouse, então a página repassa ao jogo para abrir o menu.
  let ultimaTecla = 0, preso = false;
  document.addEventListener('pointerlockchange', () => {
    const agora = !!document.pointerLockElement;
    if (preso && !agora && document.hasFocus() && performance.now() - ultimaTecla > 250) { tecla('keydown', 'Escape'); setTimeout(() => tecla('keyup', 'Escape'), 60); }
    preso = agora;
  });

  /* ---------- toque ---------- */

  for (const b of document.querySelectorAll('[data-tecla]')) {
    const soltar = () => { if (b.classList.contains('apertado')) { b.classList.remove('apertado'); tecla('keyup', b.dataset.tecla); } };
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('apertado'); tecla('keydown', b.dataset.tecla); });
    b.addEventListener('pointerup', soltar);
    b.addEventListener('pointercancel', soltar);
  }
  let arma = 2;
  $('arma').addEventListener('pointerdown', e => {
    e.preventDefault();
    arma = arma % 4 + 1;
    const qual = 'Digit' + arma;
    tecla('keydown', qual);
    setTimeout(() => tecla('keyup', qual), 60);
  });

  const direcao = $('direcao'), alavanca = $('alavanca'), apertadas = new Set();
  function mover(e, solto) {
    const r = direcao.getBoundingClientRect(), raio = r.width / 2;
    let x = solto ? 0 : (e.clientX - r.left - raio) / raio, y = solto ? 0 : (e.clientY - r.top - raio) / raio;
    const longe = Math.max(1, Math.hypot(x, y));
    x /= longe; y /= longe;
    alavanca.style.transform = `translate(${x * raio * .6}px, ${y * raio * .6}px)`;
    const quer = { ArrowUp: y < -.35, ArrowDown: y > .35, ArrowLeft: x < -.35, ArrowRight: x > .35 };
    for (const [k, v] of Object.entries(quer)) {
      if (v === apertadas.has(k)) continue;
      v ? apertadas.add(k) : apertadas.delete(k);
      tecla(v ? 'keydown' : 'keyup', k);
    }
  }
  direcao.addEventListener('pointerdown', e => { e.preventDefault(); direcao.setPointerCapture(e.pointerId); mover(e); });
  direcao.addEventListener('pointermove', e => { if (direcao.hasPointerCapture(e.pointerId)) mover(e); });
  for (const t of ['pointerup', 'pointercancel']) direcao.addEventListener(t, e => mover(e, true));
  addEventListener('contextmenu', e => { if (jogo.classList.contains('jogando') && toque.matches) e.preventDefault(); });
})();
