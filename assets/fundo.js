/* Fundo animado: trilhas de circuito com pulsos de luz e a malha de pontos da abertura.
   As trilhas são desenhadas uma vez só; a cada quadro só os pulsos, a luz do mouse e a malha mudam. */
(() => {
  const tela = document.getElementById('circuito');
  const ctx = tela.getContext('2d');
  if (!ctx) return;

  const poucoMovimento = matchMedia('(prefers-reduced-motion: reduce)');
  const mouse = { x: -999, y: -999, forca: 0, alvo: 0 };
  let L = 0, A = 0, dpr = 1, alturaMundo = 0;
  let trilhas = [], pulsos = [], camadaFraca, camadaForte, lente;
  let pausado = false, pedido = 0, ultimo = 0, tempo = 0;

  const sorteio = semente => () => {
    semente = (semente + 0x6D2B79F5) | 0;
    let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const novaTela = (l, a) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(l * dpr));
    c.height = Math.max(1, Math.round(a * dpr));
    const x = c.getContext('2d');
    x.scale(dpr, dpr);
    return [c, x];
  };

  /* feixes paralelos que entram pelas laterais e dobram em 45 graus */
  function criarTrilhas() {
    const r = sorteio(77);
    const lista = [];
    const feixes = Math.round(alturaMundo / 210);
    const passo = 17;
    for (let f = 0; f < feixes; f++) {
      const lado = f % 2 ? 1 : -1;
      const y0 = ((f + r() * 0.7) / feixes) * alturaMundo;
      const desce = r() > 0.4 ? 1 : -1;
      const fios = 3 + Math.floor(r() * 4);
      const reta1 = 30 + r() * L * 0.09;
      const diagonal = 60 + r() * 130;
      const reta2 = 40 + r() * L * 0.13;
      const diagonal2 = 30 + r() * 80;
      for (let i = 0; i < fios; i++) {
        const d = i * passo;
        const sobra = r() * 80;
        const pts = [[0, y0 + d * desce]];
        const anda = (dx, dy) => { const p = pts[pts.length - 1]; pts.push([p[0] + dx, p[1] + dy]); };
        anda(reta1 + d * 0.41, 0);
        anda(diagonal, diagonal * desce);
        anda(reta2 - d * 0.3 + sobra * 0.4, 0);
        if (r() > 0.35) { anda(diagonal2, diagonal2 * -desce); anda(sobra, 0); }
        const pontos = pts.map(([x, y]) => [lado < 0 ? x : L - x, y]);
        let total = 0;
        const partes = pontos.slice(1).map((p, k) => {
          const a = pontos[k];
          const t = Math.hypot(p[0] - a[0], p[1] - a[1]);
          total += t;
          return t;
        });
        lista.push({ pontos, partes, total, forte: r() });
      }
    }
    return lista;
  }

  function desenharTrilhas(x, forte) {
    for (const t of trilhas) {
      const [ini, fim] = [t.pontos[0], t.pontos[t.pontos.length - 1]];
      const g = x.createLinearGradient(ini[0], 0, fim[0], 0);
      const alfa = forte ? 0.9 : 0.14 + t.forte * 0.24;
      g.addColorStop(0, `rgba(47,134,255,${alfa})`);
      g.addColorStop(1, `rgba(53,110,255,${alfa * (forte ? 0.8 : 0.4)})`);
      x.strokeStyle = g;
      x.lineWidth = forte ? 1.5 : 1;
      x.beginPath();
      t.pontos.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b));
      x.stroke();
      x.beginPath();
      x.arc(fim[0], fim[1], 3, 0, Math.PI * 2);
      x.stroke();
    }
  }

  function pontoEm(t, d) {
    if (d <= 0) return t.pontos[0];
    for (let i = 0; i < t.partes.length; i++) {
      if (d <= t.partes[i]) {
        const k = d / t.partes[i], a = t.pontos[i], b = t.pontos[i + 1];
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      }
      d -= t.partes[i];
    }
    return t.pontos[t.pontos.length - 1];
  }

  function novoPulso(p = {}) {
    p.trilha = trilhas[Math.floor(Math.random() * trilhas.length)];
    p.d = -Math.random() * 500;
    p.v = 90 + Math.random() * 130;
    p.volta = Math.random() > 0.5;
    return p;
  }

  function medir() {
    const l = document.documentElement.clientWidth, a = innerHeight;
    /* no celular a barra do navegador some e volta: não refaz tudo por isso */
    if (l === L && Math.abs(a - A) < 140) return;
    L = l; A = a;
    dpr = Math.min(devicePixelRatio || 1, 2);
    tela.width = Math.round(L * dpr);
    tela.height = Math.round(A * dpr);
    tela.style.height = A + 'px';
    alturaMundo = A * 1.7;
    trilhas = criarTrilhas();
    let x;
    [camadaFraca, x] = novaTela(L, alturaMundo); desenharTrilhas(x, false);
    [camadaForte, x] = novaTela(L, alturaMundo); desenharTrilhas(x, true);
    lente = novaTela(400, 400);
    pulsos = Array.from({ length: L < 700 ? 7 : 16 }, () => novoPulso());
    desenhar();
  }

  function desenharMalha(rolagem) {
    const base = A - rolagem;
    if (base < -40) return;
    const colunas = L < 700 ? 34 : 78, linhas = 20;
    for (let j = 0; j < linhas; j++) {
      const fio = j % 6 === 5;
      if (fio) ctx.beginPath();
      const z = j / (linhas - 1);              /* 0 longe, 1 perto */
      const prof = 0.35 + z * 0.65;
      const yBase = base - 170 + Math.pow(z, 1.6) * 190;
      const tam = 1 + z * 1.7;
      for (let i = 0; i < colunas; i++) {
        const u = (i / (colunas - 1) - 0.5) * 2;
        const x = L / 2 + (u * L * 0.72) * (0.75 + z * 0.55);
        if (x < -4 || x > L + 4) continue;
        const borda = u * u;
        const onda = Math.sin(u * 4.2 + tempo * 0.45 + z * 1.8) * 0.6 + Math.sin(u * 8 - tempo * 0.3 + z * 3.5) * 0.28;
        const y = yBase - (onda * 40 + borda * 90) * prof;
        if (fio) ctx.lineTo(x, y);
        const crista = Math.max(0, onda);
        const alfa = Math.min(1, (0.22 + z * 0.38 + crista * 0.75) * (0.45 + borda * 0.9));
        ctx.fillStyle = crista > 0.55 ? `rgba(110,200,255,${alfa})` : `rgba(47,120,255,${alfa})`;
        ctx.fillRect(x, y, tam, tam);
      }
      if (fio) { ctx.strokeStyle = `rgba(47,120,255,${0.1 + z * 0.22})`; ctx.lineWidth = 1; ctx.stroke(); }
    }
  }

  function desenhar() {
    const rolagem = scrollY;
    const maximo = Math.max(1, document.documentElement.scrollHeight - A);
    const desloca = Math.min(1, rolagem / maximo) * (alturaMundo - A);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, L, A);
    ctx.drawImage(camadaFraca, 0, -desloca, L, alturaMundo);

    if (mouse.forca > 0.01) {
      const [c, x] = lente;
      x.globalCompositeOperation = 'source-over';
      x.clearRect(0, 0, 400, 400);
      x.drawImage(camadaForte, 200 - mouse.x, 200 - mouse.y - desloca, L, alturaMundo);
      x.globalCompositeOperation = 'destination-in';
      const g = x.createRadialGradient(200, 200, 0, 200, 200, 200);
      g.addColorStop(0, `rgba(0,0,0,${mouse.forca})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 400, 400);
      ctx.drawImage(c, mouse.x - 200, mouse.y - 200, 400, 400);
    }

    desenharMalha(rolagem);
    if (poucoMovimento.matches) return;

    ctx.lineCap = 'butt';
    for (const p of pulsos) {
      const t = p.trilha, passos = 10, cauda = 90;
      for (let i = 0; i < passos; i++) {
        /* perto da borda o pulso é forte; chegando no texto ele se apaga */
        const caminho = p.volta ? 1 - p.d / t.total : p.d / t.total;
        const forca = Math.max(0.12, 1 - Math.max(0, caminho) * 1.25) * (L < 900 ? 0.55 : 1);
        const de = p.d - (i / passos) * cauda, ate = p.d - ((i + 1) / passos) * cauda;
        if (de < 0 || ate > t.total) continue;
        const a = pontoEm(t, p.volta ? t.total - de : de), b = pontoEm(t, p.volta ? t.total - Math.max(0, ate) : Math.max(0, ate));
        ctx.strokeStyle = `rgba(90,190,255,${(1 - i / passos) * 0.9 * forca})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1] - desloca);
        ctx.lineTo(b[0], b[1] - desloca);
        ctx.stroke();
      }
    }
  }

  function quadro(agora) {
    const dt = Math.min(0.05, (agora - ultimo) / 1000 || 0);
    ultimo = agora;
    tempo += dt;
    mouse.forca += (mouse.alvo - mouse.forca) * Math.min(1, dt * 6);
    for (const p of pulsos) {
      p.d += p.v * dt;
      if (p.d > p.trilha.total + 90) novoPulso(p);
    }
    desenhar();
    pedido = requestAnimationFrame(quadro);
  }

  function decidir() {
    cancelAnimationFrame(pedido);
    if (!pausado && !document.hidden && !poucoMovimento.matches) {
      ultimo = performance.now();
      pedido = requestAnimationFrame(quadro);
    } else desenhar();
  }

  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.alvo = 1;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse.alvo = 0; });
  addEventListener('scroll', () => { if (pausado || poucoMovimento.matches) requestAnimationFrame(desenhar); }, { passive: true });
  addEventListener('resize', medir);
  document.addEventListener('visibilitychange', decidir);
  poucoMovimento.addEventListener('change', decidir);
  document.addEventListener('animacoes', e => { pausado = e.detail.pausadas; decidir(); });

  medir();
  decidir();
})();
