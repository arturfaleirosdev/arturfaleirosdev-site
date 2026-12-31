/* Lê o conteúdo do site, para a página principal e para /games.
   conteudo.json é salvo pela administração; sem ele, vale o inicial.json. */
window.carregarConteudo = async raiz => {
  const ler = async arquivo => {
    try {
      const r = await fetch(new URL(arquivo, raiz), { cache: 'no-cache' });
      const d = r.ok ? await r.json() : null;
      return d?.perfil ? d : null;
    } catch { return null; }
  };
  const [salvo, inicial] = await Promise.all([ler('dados/conteudo.json'), ler('dados/inicial.json')]);
  if (!salvo || !inicial) return salvo || inicial;

  /* Jogo novo do site entra sozinho na lista salva. O que foi removido na administração
     está em jogosVistos e não volta. A mesma regra está em admin/nucleo/conteudo.php. */
  const jogos = Array.isArray(salvo.jogos) ? salvo.jogos : [];
  const vistos = salvo.jogosVistos || ['games/patocalipse/', 'games/tetris/', 'games/pong/'];
  const pasta = e => String(e || '').replace(/\/+$/, '');
  const conhecidos = new Set([...vistos, ...jogos.map(j => j?.endereco)].map(pasta));
  salvo.jogos = [...jogos, ...(inicial.jogos || []).filter(j => !conhecidos.has(pasta(j.endereco)))];
  return salvo;
};
