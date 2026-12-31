<?php
// Página da administração: primeiro acesso, login e editor.
declare(strict_types=1);

require __DIR__ . '/nucleo/comum.php';
require __DIR__ . '/nucleo/acesso.php';
require __DIR__ . '/nucleo/conteudo.php';
require __DIR__ . '/nucleo/imagem.php';
require __DIR__ . '/nucleo/mensagens.php';

cabecalhos();

// Sem a barra no fim, os endereços relativos da página quebram.
if (!preg_match('~(/|\.php)$~', (string) strtok((string) ($_SERVER['REQUEST_URI'] ?? '/'), '?'))) {
    header('Location: ' . pasta_admin(), true, 301);
    exit;
}

try {
    apagar_tecnologias_de_teste();
} catch (Throwable) {
    // a limpeza não pode impedir a administração de abrir
}

$erro = '';
$campo = '';
$sessao_ok = true;
try {
    abrir_sessao();
} catch (Throwable $t) {
    $sessao_ok = false;
    $_SESSION = ['csrf' => ''];
}

/** Lê um campo de texto do formulário. */
$enviado = fn (string $nome): string => is_string($_POST[$nome] ?? null) ? $_POST[$nome] : '';

if ($sessao_ok && $_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        if (!csrf_valido($_POST['csrf'] ?? null)) {
            throw new Falha('Esta página ficou aberta por muito tempo. Tente de novo.', 403);
        }
        match ($enviado('acao')) {
            'criar' => criar_senha($enviado('codigo'), $enviado('senha'), $enviado('confirmacao')),
            'entrar' => entrar($enviado('senha')),
            'sair' => sair(),
            default => null,
        };
        header('Location: ' . pasta_admin(), true, 303);
        exit;
    } catch (Falha $f) {
        http_response_code($f->http);
        $erro = $f->getMessage();
        $campo = (string) ($f->extra['campo'] ?? '');
    }
}

$problemas = problemas();
$tela = !$sessao_ok ? 'parado' : (!senha_criada() ? 'criar' : (logado() ? 'editor' : 'entrar'));
if ($tela === 'criar') {
    try {
        garantir_codigo();
    } catch (Falha) {
        $tela = 'parado';
    }
}
$aviso = (string) ($_SESSION['aviso'] ?? '');
unset($_SESSION['aviso']);

$titulos = ['criar' => 'Criar a senha', 'entrar' => 'Entrar', 'editor' => 'Editar o site', 'parado' => 'Falta um ajuste no servidor'];
$versao = fn (string $arquivo): string => $arquivo . '?v=' . (int) @filemtime(__DIR__ . '/' . $arquivo);
$icone = fn (string $nome): string => '<svg class="icone" aria-hidden="true"><use href="#i-' . $nome . '"/></svg>';
/** Liga o campo à mensagem de erro para leitores de tela. */
$marca = fn (string $nome): string => $campo === $nome ? ' aria-invalid="true" aria-describedby="erro" autofocus' : '';
?>
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#050918">
<title><?= e($titulos[$tela]) ?> | Administração</title>
<link rel="icon" href="../assets/img/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="<?= $versao('../assets/base.css') ?>">
<link rel="stylesheet" href="<?= $versao('admin.css') ?>">
<script src="<?= $versao($tela === 'editor' ? 'admin.js' : 'entrada.js') ?>" defer></script>
</head>
<body class="<?= $tela === 'editor' ? 'editor' : 'entrada' ?>">

<svg class="simbolos" aria-hidden="true">
  <symbol id="i-perfil" viewBox="0 0 24 24"><path d="M8 4h8v8H8zM4 21v-3l3-2h10l3 2v3"/></symbol>
  <symbol id="i-habilidades" viewBox="0 0 24 24"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4l-3 16"/></symbol>
  <symbol id="i-projetos" viewBox="0 0 24 24"><path d="M3 5h6l2 3h10v11H3z"/></symbol>
  <symbol id="i-certificados" viewBox="0 0 24 24"><path d="M4 4h16v11h-5M9 15H4V4M7.5 8h9M9 12h6v6l-3-2-3 2z"/></symbol>
  <symbol id="i-jogos" viewBox="0 0 24 24"><path d="M6 7h12l3 4v7h-3l-3-3H9l-3 3H3v-7zM8 9.5v4M6 11.5h4M15.5 11.5h2"/></symbol>
  <symbol id="i-mensagens" viewBox="0 0 24 24"><path d="M3 5h18v14H3zM3 7l9 7 9-7"/></symbol>
  <symbol id="i-conta" viewBox="0 0 24 24"><path d="M5 11h14v10H5zM8 11V6l2-2h4l2 2v5M12 15v2.5"/></symbol>
  <symbol id="i-mais" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
  <symbol id="i-subir" viewBox="0 0 24 24"><path d="M12 20V5M5.5 11.5L12 5l6.5 6.5"/></symbol>
  <symbol id="i-descer" viewBox="0 0 24 24"><path d="M12 4v15M5.5 12.5L12 19l6.5-6.5"/></symbol>
  <symbol id="i-abrir" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></symbol>
  <symbol id="i-remover" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/></symbol>
  <symbol id="i-imagem" viewBox="0 0 24 24"><path d="M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M15 7.5h2v2h-2z"/></symbol>
  <symbol id="i-enviar" viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 15v5h16v-5"/></symbol>
  <symbol id="i-importar" viewBox="0 0 24 24"><path d="M12 4v12M7 11l5 5 5-5M4 15v5h16v-5"/></symbol>
  <symbol id="i-certo" viewBox="0 0 24 24"><path d="M4 12.5l5.5 5.5L20 7"/></symbol>
  <symbol id="i-editar" viewBox="0 0 24 24"><path d="M4 20v-4L16 4l4 4L8 20zM13 7l4 4"/></symbol>
  <symbol id="i-alerta" viewBox="0 0 24 24"><path d="M12 3l10 18H2zM12 10v5M12 17.5v1"/></symbol>
  <symbol id="i-espera" viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.9 2.9M15.5 15.5l2.9 2.9"/></symbol>
  <symbol id="i-fora" viewBox="0 0 24 24"><path d="M13 4h7v7M20 4l-9 9M10 5H4v15h15v-6"/></symbol>
  <symbol id="i-sair" viewBox="0 0 24 24"><path d="M10 4H4v16h6M9 12h12M16 7l5 5-5 5"/></symbol>
</svg>

<?php if ($tela === 'editor'):
    [$conteudo, $lida, $defeito] = ler_conteudo();
    if ($defeito !== '') {
        $problemas[] = $defeito;
    }
    $secoes = ['sobre' => ['Sobre mim', 'perfil'], 'habilidades' => ['Habilidades', 'habilidades'], 'projetos' => ['Projetos', 'projetos'],
        'certificados' => ['Certificados', 'certificados'], 'jogos' => ['Jogos ocultos', 'jogos'], 'mensagens' => ['Mensagens', 'mensagens'], 'conta' => ['Conta', 'conta']];
?>
<a class="pular-conteudo" href="#conteudo" id="pular">Pular para o conteúdo</a>

<header class="lateral">
  <div class="marca">
    <img src="../assets/img/logo.svg" alt="" width="64" height="34">
    <span>Editar o site</span>
    <a class="ver-topo" href="../" target="_blank" rel="noopener">Ver o site<?= $icone('fora') ?><span class="so-leitor"> (abre em outra aba)</span></a>
  </div>
  <nav class="secoes" aria-label="Partes do site">
<?php $novas = mensagens_novas(); foreach ($secoes as $id => [$nome, $desenho]): ?>
    <a href="#<?= $id ?>"><?= $icone($desenho) ?><?= $nome ?><?php if ($id === 'mensagens' && $novas): ?><span class="novas" id="novas"><?= $novas ?><span class="so-leitor"> não lidas</span></span><?php endif ?></a>
<?php endforeach ?>
  </nav>
</header>

<div class="miolo">
  <main id="conteudo" tabindex="-1">
<?php if ($problemas): ?>
    <div class="aviso aviso-erro" role="alert">
      <?= $icone('alerta') ?>
      <div>
        <h2>O servidor precisa de um ajuste</h2>
        <ul><?php foreach ($problemas as $p): ?><li><?= e($p) ?></li><?php endforeach ?></ul>
      </div>
    </div>
<?php endif ?>
    <noscript><p class="aviso aviso-erro">O editor precisa de JavaScript. Ligue o JavaScript no navegador e recarregue a página.</p></noscript>
<?php foreach ($secoes as $id => [$nome]): ?>
    <section id="secao-<?= $id ?>" aria-labelledby="titulo-<?= $id ?>" hidden>
      <h1 id="titulo-<?= $id ?>" tabindex="-1"><?= $nome ?></h1>
<?php if ($id === 'mensagens'): ?>
      <p class="explica">O que as pessoas escreveram no formulário de contato do site. Só você vê.</p>
      <form id="form-aviso" class="aviso-email" novalidate>
        <div id="campo-aviso"></div>
        <div class="linha-botoes"><button class="botao" type="submit">Salvar e enviar teste</button><p id="retorno-aviso" class="retorno" role="status"></p></div>
      </form>
      <div id="lista-mensagens"></div>
<?php elseif ($id === 'conta'): ?>
      <p class="explica">Troque a senha desta área ou encerre a sessão neste aparelho.</p>
<?php $fixa = senha_configurada() !== null; if ($fixa): ?>
      <div class="bloco">
        <h2>Trocar a senha</h2>
        <p>Sua senha está definida em <strong>ADMIN_SENHA</strong>. Para trocar, mude no arquivo <strong>dados/privado/config.php</strong> pelo Gerenciador de Arquivos, ou na variável de ambiente. Os aparelhos conectados vão pedir a senha nova.</p>
      </div>
<?php endif ?>
      <form id="form-senha" class="bloco" novalidate<?= $fixa ? ' hidden' : '' ?>>
        <h2>Trocar a senha</h2>
        <input class="so-leitor" type="text" name="usuario" autocomplete="username" value="administração" tabindex="-1" aria-hidden="true" readonly>
        <div id="campos-senha"></div>
        <div class="linha-botoes"><button class="botao" type="submit">Trocar a senha</button><p id="retorno-senha" class="retorno" role="status"></p></div>
      </form>
      <div class="bloco"<?= $fixa ? ' hidden' : '' ?>>
        <h2>Se esquecer a senha</h2>
        <ol class="passos">
          <li>No painel da Hostinger, abra o Gerenciador de Arquivos e entre na pasta do site.</li>
          <li>Abra <strong>dados</strong>, depois <strong>privado</strong>, e apague o arquivo <strong>senha.php</strong>.</li>
          <li>Abra esta página de novo. Ela vai pedir um código novo, que aparece nessa mesma pasta.</li>
        </ol>
        <p>O conteúdo do site continua como está.</p>
      </div>
      <form method="post" action="./" class="bloco">
        <h2>Sair</h2>
        <p>Feche a sessão se este computador ou celular também é usado por outras pessoas.</p>
        <input type="hidden" name="acao" value="sair">
        <input type="hidden" name="csrf" value="<?= e($_SESSION['csrf']) ?>">
        <div class="linha-botoes"><button class="botao" type="submit"><?= $icone('sair') ?>Sair da administração</button></div>
      </form>
<?php endif ?>
    </section>
<?php endforeach ?>
  </main>

  <div class="barra" role="region" aria-label="Salvar">
    <div id="conflito" class="conflito" role="alert" hidden></div>
    <div class="barra-linha">
      <p id="estado" role="status" data-estado="salvo"></p>
      <a class="ver-barra" href="../" target="_blank" rel="noopener">Ver o site<?= $icone('fora') ?><span class="so-leitor"> (abre em outra aba)</span></a>
      <button id="salvar" class="botao botao-cheio" type="button" aria-keyshortcuts="Control+S">Salvar</button>
    </div>
  </div>
</div>

<dialog id="reentrar" aria-labelledby="reentrar-titulo">
  <form novalidate>
    <h2 id="reentrar-titulo">Entre de novo para salvar</h2>
    <p>Sua sessão terminou. O que você escreveu continua nesta tela.</p>
    <div id="reentrar-campo"></div>
    <div class="linha-botoes"><button class="botao botao-cheio" type="submit">Entrar e salvar</button><button class="botao" type="button" id="reentrar-fechar">Agora não</button></div>
  </form>
</dialog>
<p id="anuncio" class="so-leitor" aria-live="polite"></p>

<script type="application/json" id="dados"><?= json_encode([
    'conteudo' => $conteudo,
    'versao' => $lida,
    'csrf' => $_SESSION['csrf'],
    'limites' => LIMITES,
    'pesoImagem' => peso_permitido(),
], JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) ?></script>

<?php else: ?>
<main class="porta">
  <img class="porta-logo" src="../assets/img/logo.svg" alt="Logo AF" width="120" height="64">
  <h1><?= e($titulos[$tela]) ?></h1>

<?php if ($problemas): ?>
  <div class="aviso aviso-erro" role="alert"><?= $icone('alerta') ?><ul><?php foreach ($problemas as $p): ?><li><?= e($p) ?></li><?php endforeach ?></ul></div>
<?php endif ?>

<?php if ($tela === 'parado'): ?>
  <p>Depois de ajustar, recarregue esta página.</p>
<?php if (!$problemas): ?>
  <p>O servidor não conseguiu abrir a sessão. Espere um pouco e recarregue. Se continuar, fale com o suporte da hospedagem.</p>
<?php endif ?>

<?php elseif ($tela === 'criar'): ?>
  <p>É a primeira vez que esta área é aberta. Se você já tem o código do dono, cole ele aqui embaixo e escolha a sua senha. Se não tem, pegue o que foi guardado dentro da sua hospedagem:</p>
  <ol class="passos">
    <li>Entre no painel da Hostinger, escolha este site e abra o <strong>Gerenciador de Arquivos</strong>.</li>
    <li>Entre na pasta onde está o site (quase sempre <strong>public_html</strong>), depois em <strong>dados</strong> e em <strong>privado</strong>.</li>
    <li>Abra o arquivo <strong>codigo-de-acesso.php</strong> e copie o código. Ele tem este jeito: <span class="exemplo">ABCD-EFGH-JKMN</span>.</li>
    <li>Cole o código aqui embaixo e escolha a sua senha.</li>
  </ol>
  <form method="post" action="./" novalidate>
    <?php if ($erro !== ''): ?><p class="aviso aviso-erro" id="erro" role="alert"><?= $icone('alerta') ?><span><?= e($erro) ?></span></p><?php endif ?>
    <input type="hidden" name="acao" value="criar">
    <input type="hidden" name="csrf" value="<?= e($_SESSION['csrf']) ?>">
    <input class="so-leitor" type="text" name="usuario" autocomplete="username" value="administração" tabindex="-1" aria-hidden="true" readonly>
    <div class="campo">
      <label for="codigo">Código de acesso</label>
      <input id="codigo" name="codigo" type="text" required maxlength="30" autocomplete="off" autocapitalize="characters" spellcheck="false" value="<?= e(substr($enviado('codigo'), 0, 30)) ?>"<?= $marca('codigo') ?>>
    </div>
    <div class="campo">
      <label for="senha">Senha nova</label>
      <p class="dica" id="dica-senha">Pelo menos 10 caracteres. Três ou quatro palavras juntas funcionam bem.</p>
      <input id="senha" name="senha" type="password" required minlength="10" maxlength="72" autocomplete="new-password"<?= $marca('senha') ?: ' aria-describedby="dica-senha"' ?>>
    </div>
    <div class="campo">
      <label for="confirmacao">Repita a senha nova</label>
      <input id="confirmacao" name="confirmacao" type="password" required maxlength="72" autocomplete="new-password"<?= $marca('confirmacao') ?>>
    </div>
    <button class="botao botao-cheio largo" type="submit">Criar a senha e entrar</button>
  </form>
  <p class="nota">Se um dia esquecer a senha, apague o arquivo <strong>senha.php</strong> dessa mesma pasta e abra esta página de novo. O conteúdo do site não se perde.</p>

<?php else: ?>
  <?php if ($aviso !== '' && $erro === ''): ?><p class="aviso" role="status"><span><?= e($aviso) ?></span></p><?php endif ?>
  <form method="post" action="./" novalidate>
    <?php if ($erro !== ''): ?><p class="aviso aviso-erro" id="erro" role="alert"><?= $icone('alerta') ?><span><?= e($erro) ?></span></p><?php endif ?>
    <input type="hidden" name="acao" value="entrar">
    <input type="hidden" name="csrf" value="<?= e($_SESSION['csrf']) ?>">
    <input class="so-leitor" type="text" name="usuario" autocomplete="username" value="administração" tabindex="-1" aria-hidden="true" readonly>
    <div class="campo">
      <label for="senha">Senha</label>
      <input id="senha" name="senha" type="password" required maxlength="72" autocomplete="current-password"<?= $marca('senha') ?: ' autofocus' ?>>
    </div>
    <button class="botao botao-cheio largo" type="submit">Entrar</button>
  </form>
  <details class="nota">
    <summary>Esqueci a senha</summary>
    <ol class="passos">
      <li>No painel da Hostinger, abra o <strong>Gerenciador de Arquivos</strong> e entre na pasta do site.</li>
      <li>Abra <strong>dados</strong>, depois <strong>privado</strong>, e apague o arquivo <strong>senha.php</strong>.</li>
      <li>Recarregue esta página. Ela vai explicar como criar uma senha nova.</li>
    </ol>
    <p>O conteúdo do site não se perde.</p>
  </details>
<?php endif ?>
  <p class="voltar"><a href="../">Voltar para o site</a></p>
</main>
<?php endif ?>
</body>
</html>
