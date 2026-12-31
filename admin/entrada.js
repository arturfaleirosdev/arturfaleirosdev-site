// Primeiro acesso e login: botão de mostrar a senha e proteção contra clique duplo.
'use strict';

for (const campo of document.querySelectorAll('input[type=password]')) {
  const caixa = document.createElement('div');
  const botao = document.createElement('button');
  caixa.className = 'com-botao';
  botao.type = 'button';
  botao.className = 'mostrar';
  botao.textContent = 'Mostrar';
  botao.setAttribute('aria-label', `Mostrar: ${campo.labels[0].textContent}`);
  botao.setAttribute('aria-pressed', 'false');
  botao.addEventListener('click', () => {
    const mostrar = campo.type === 'password';
    campo.type = mostrar ? 'text' : 'password';
    botao.textContent = mostrar ? 'Esconder' : 'Mostrar';
    botao.setAttribute('aria-pressed', String(mostrar));
  });
  const focado = document.activeElement === campo;
  campo.replaceWith(caixa);
  caixa.append(campo, botao);
  if (focado) campo.focus();
}

const envio = document.querySelector('form');
envio?.addEventListener('submit', (evento) => {
  const botao = envio.querySelector('[type=submit]');
  if (botao.dataset.enviando) return evento.preventDefault();
  botao.dataset.enviando = '1';
  // Volta com o campo em modo senha, para o navegador oferecer guardar
  for (const campo of envio.querySelectorAll('.com-botao input')) campo.type = 'password';
});
// Se a pessoa voltar pela seta do navegador, o botão funciona de novo
window.addEventListener('pageshow', () => { delete envio?.querySelector('[type=submit]').dataset.enviando; });
