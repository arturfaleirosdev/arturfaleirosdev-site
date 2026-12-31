<?php
// Senha, sessão, código do primeiro acesso e limite de tentativas.
declare(strict_types=1);

if (!defined('RAIZ')) {
    http_response_code(404); // aberto direto pela web, sem passar pela administração
    exit;
}

const ARQUIVO_SENHA = PRIVADO . '/senha.php';
const ARQUIVO_CODIGO = PRIVADO . '/codigo-de-acesso.php';
const TEMPO_PARADO = 7200; // 2 horas
const ARQUIVO_APARELHOS = PRIVADO . '/aparelhos.json';
const MAX_SESSOES = 1000;
const LETRAS_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem 0, O, 1, I e L, que confundem

/* ---------- sessão ---------- */

function abrir_sessao(): void
{
    // Pasta própria: a limpeza padrão do servidor apagaria a sessão antes das 2 horas.
    $pasta = PRIVADO . '/sessoes';
    if (garantir_privado() && (is_dir($pasta) || @mkdir($pasta, 0700)) && is_writable($pasta)) {
        session_save_path($pasta);
        ini_set('session.gc_probability', '1');
        ini_set('session.gc_divisor', '50');
        if (empty($_COOKIE['af_admin'])) {
            limpar_sessoes($pasta);
        }
    }
    ini_set('session.gc_maxlifetime', (string) TEMPO_PARADO);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('af_admin');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => pasta_admin(),
        'secure' => em_https(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    if (!session_start()) {
        throw new Falha('O servidor não conseguiu abrir a sessão. Confira a permissão da pasta "dados/privado" (755).', 500);
    }
    $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
}

/** Robôs abrem a página sem parar, e cada visita cria um arquivo. Passou do teto, saem as que nunca entraram com senha. */
function limpar_sessoes(string $pasta): void
{
    $nomes = array_filter(@scandir($pasta) ?: [], fn ($n) => str_starts_with($n, 'sess_'));
    if (count($nomes) < MAX_SESSOES) {
        return;
    }
    foreach ($nomes as $nome) {
        if (!str_contains((string) @file_get_contents("$pasta/$nome"), 'dono|')) {
            @unlink("$pasta/$nome");
        }
    }
}

function csrf_valido(mixed $enviado): bool
{
    return is_string($enviado) && hash_equals($_SESSION['csrf'], $enviado);
}

function logado(): bool
{
    $senha = ler_senha();
    // A marca muda junto com a senha: trocar a senha derruba as outras sessões.
    if ($senha === null || empty($_SESSION['dono']) || !hash_equals($_SESSION['dono'], hash('sha256', $senha))) {
        return false;
    }
    if (time() - (int) $_SESSION['ultimo'] > TEMPO_PARADO) {
        renovar_sessao();
        $_SESSION['aviso'] = 'Você ficou mais de 2 horas sem usar, então a sessão foi fechada. Entre de novo.';
        return false;
    }
    $_SESSION['ultimo'] = time();
    return true;
}

function renovar_sessao(): void
{
    $_SESSION = ['csrf' => bin2hex(random_bytes(32))];
    session_regenerate_id(true);
}

function marcar_logado(): void
{
    renovar_sessao();
    $_SESSION['dono'] = hash('sha256', (string) ler_senha());
    $_SESSION['ultimo'] = time();
    lembrar_aparelho();
}

/* ---------- aparelhos conhecidos ---------- */

/** Marca do aparelho que já entrou com a senha certa, ou null. Só o hash fica no servidor. */
function aparelho_conhecido(): ?string
{
    $marca = $_COOKIE['af_aparelho'] ?? null;
    if (!is_string($marca) || !preg_match('/^[a-f0-9]{64}$/', $marca)) {
        return null;
    }
    $lista = json_decode((string) @file_get_contents(ARQUIVO_APARELHOS), true);
    $hash = hash('sha256', $marca);
    return is_array($lista) && isset($lista[$hash]) ? $hash : null;
}

/** Não dá acesso a nada: só separa os erros do dono dos erros de um estranho na mesma rede. */
function lembrar_aparelho(): void
{
    if (aparelho_conhecido() !== null) {
        return;
    }
    $marca = bin2hex(random_bytes(32));
    com_trava('aparelhos', function () use ($marca): void {
        $lista = json_decode((string) @file_get_contents(ARQUIVO_APARELHOS), true);
        $lista = is_array($lista) ? $lista : [];
        $lista[hash('sha256', $marca)] = time();
        gravar(ARQUIVO_APARELHOS, (string) json_encode(array_slice($lista, -10, null, true)), 0600);
    });
    setcookie('af_aparelho', $marca, ['expires' => time() + 180 * 86400, 'path' => pasta_admin(), 'secure' => em_https(), 'httponly' => true, 'samesite' => 'Strict']);
}

function sair(): void
{
    $_SESSION = [];
    session_destroy();
    setcookie(session_name(), '', ['expires' => 1, 'path' => pasta_admin(), 'secure' => em_https(), 'httponly' => true, 'samesite' => 'Strict']);
}

/* ---------- senha ---------- */

/**
 * Senha escolhida pelo dono fora do site: variável de ambiente ADMIN_SENHA ou a linha
 * "// ADMIN_SENHA=..." de dados/privado/config.php. Vazio ou sem nada disso, devolve null.
 */
function senha_configurada(): ?string
{
    $s = getenv('ADMIN_SENHA');
    if (!is_string($s) || $s === '') {
        $s = $_SERVER['ADMIN_SENHA'] ?? $_SERVER['REDIRECT_ADMIN_SENHA'] ?? '';
    }
    if (!is_string($s) || $s === '') {
        $texto = (string) @file_get_contents(PRIVADO . '/config.php');
        $s = preg_match('~^//[ \t]*ADMIN_SENHA[ \t]*=(.*)$~m', $texto, $m) ? trim($m[1]) : '';
    }
    return $s === '' ? null : $s;
}

function senha_certa(string $senha): bool
{
    $fixa = senha_configurada();
    if ($fixa !== null) {
        return hash_equals($fixa, $senha);
    }
    return strlen($senha) <= 72 && password_verify($senha, (string) ler_senha());
}

function senha_criada(): bool
{
    clearstatcache(true, ARQUIVO_SENHA);
    return senha_configurada() !== null || is_file(ARQUIVO_SENHA);
}

function ler_senha(): ?string
{
    $fixa = senha_configurada();
    if ($fixa !== null) {
        return $fixa;
    }
    // Lido como texto, porque um include poderia vir velho do cache do PHP.
    $texto = senha_criada() ? (string) @file_get_contents(ARQUIVO_SENHA) : '';
    return preg_match('~^// (\$\S+)$~m', $texto, $m) ? $m[1] : null;
}

function gravar_senha(string $senha): void
{
    $hash = password_hash($senha, PASSWORD_DEFAULT);
    gravar(ARQUIVO_SENHA, "<?php\n// Senha da administração, embaralhada (não dá para ler a original).\n// Esqueceu a senha? Apague este arquivo e abra a página admin/ de novo.\n// $hash\n", 0600);
}

function conferir_senha_nova(string $senha, string $confirmacao): void
{
    if (tamanho($senha) < 10) {
        throw new Falha('A senha precisa ter pelo menos 10 caracteres.', 422, ['campo' => 'senha']);
    }
    if (strlen($senha) > 72) {
        throw new Falha('A senha ficou longa demais. Use até 72 caracteres.', 422, ['campo' => 'senha']);
    }
    if (preg_match('/[\x00-\x1f\x7f]/', $senha)) {
        throw new Falha('A senha tem um caractere que não pode ser usado. Digite de novo.', 422, ['campo' => 'senha']);
    }
    if (senha_facil($senha)) {
        throw new Falha('Esta senha é fácil de adivinhar. Junte três ou quatro palavras que só você ligaria.', 422, ['campo' => 'senha']);
    }
    if (!hash_equals($senha, $confirmacao)) {
        throw new Falha('As duas senhas estão diferentes. Digite a mesma nos dois campos.', 422, ['campo' => 'confirmacao']);
    }
}

/** Poucas letras diferentes, sequência de teclado ou só o nome do dono com números. */
function senha_facil(string $senha): bool
{
    $s = strtolower($senha);
    if (count(array_unique(str_split($s))) < 5) {
        return true;
    }
    $sobra = str_replace(['1234567890', '0987654321', '123456789', '12345678', 'qwertyuiop', 'asdfghjkl', 'abcdefghij', 'artur', 'faleiros', 'senha', 'password', 'admin'], '', $s);
    return strlen((string) preg_replace('/[^a-z\x80-\xff]/', '', $sobra)) < 4 && strlen($sobra) < 8;
}

function entrar(string $senha): void
{
    $hash = ler_senha();
    if ($hash === null) {
        throw new Falha('O arquivo da senha não pôde ser lido. Apague "dados/privado/senha.php" pelo gerenciador de arquivos e abra esta página de novo.', 500);
    }
    $fixa = senha_configurada();
    if ($fixa !== null && (tamanho($fixa) < 10 || senha_facil($fixa))) {
        throw new Falha('A senha definida em ADMIN_SENHA é curta ou fácil de adivinhar, então a entrada está fechada. Troque por uma de pelo menos 10 caracteres.', 500);
    }
    contar_tentativa('senha');
    if (!senha_certa($senha)) {
        throw new Falha('Senha incorreta. Confira se a tecla Caps Lock está ligada e tente de novo.', 401, ['campo' => 'senha']);
    }
    zerar_tentativas('senha');
    marcar_logado();
}

function trocar_senha(string $atual, string $nova, string $confirmacao): void
{
    if (senha_configurada() !== null) {
        throw new Falha('Sua senha está definida em ADMIN_SENHA. Troque por lá.', 409);
    }
    conferir_senha_nova($nova, $confirmacao);
    contar_tentativa('senha');
    if (!senha_certa($atual)) {
        throw new Falha('A senha atual está incorreta.', 422, ['campo' => 'atual']);
    }
    zerar_tentativas('senha');
    com_trava('senha', fn () => gravar_senha($nova));
    marcar_logado();
}

/* ---------- primeiro acesso ---------- */

function ler_codigo(): ?string
{
    $texto = is_file(ARQUIVO_CODIGO) ? (string) @file_get_contents(ARQUIVO_CODIGO) : '';
    return preg_match('~^//\s+((?:[A-Z2-9]{4}-){2}[A-Z2-9]{4})\s*$~m', $texto, $m) ? $m[1] : null;
}

/** Cria o código só se ainda não houver um. */
function garantir_codigo(): void
{
    com_trava('senha', function (): void {
        if (senha_criada() || ler_codigo() !== null) {
            return;
        }
        $letras = '';
        for ($i = 0; $i < 12; $i++) {
            $letras .= LETRAS_CODIGO[random_int(0, strlen(LETRAS_CODIGO) - 1)];
        }
        $codigo = implode('-', str_split($letras, 4));
        gravar(ARQUIVO_CODIGO, "<?php\n// CÓDIGO DE ACESSO DO SEU SITE\n//\n//     $codigo\n//\n// Copie o código acima e cole na página admin/ para criar a sua senha.\n// Não mostre para ninguém. Este arquivo some sozinho depois disso.\n", 0600);
    });
}

/**
 * Código do dono: vem com o site, só como hash, para quem não consegue abrir o código gerado
 * na hospedagem. Serve apenas enquanto não existe senha.
 */
function codigo_do_dono(string $limpo): bool
{
    $texto = (string) @file_get_contents(PRIVADO . '/codigo-do-dono.php');
    return strlen($limpo) === 16 && preg_match('~\$2y\$\d\d\$[./A-Za-z0-9]{53}~', $texto, $m) === 1 && password_verify($limpo, $m[0]);
}

function criar_senha(string $codigo, string $senha, string $confirmacao): void
{
    conferir_senha_nova($senha, $confirmacao);
    contar_tentativa('codigo');
    com_trava('senha', function () use ($codigo, $senha): void {
        if (senha_criada()) {
            throw new Falha('A senha já foi criada. Recarregue a página para entrar.', 409);
        }
        $limpo = preg_replace('/[^A-Z0-9]/', '', strtoupper($codigo));
        $certo = str_replace('-', '', (string) ler_codigo());
        $confere = $certo !== '' && hash_equals($certo, (string) $limpo);
        if (!$confere && !codigo_do_dono((string) $limpo)) {
            throw new Falha('Código incorreto. Confira se copiou o código inteiro.', 422, ['campo' => 'codigo']);
        }
        gravar_senha($senha);
        @unlink(ARQUIVO_CODIGO);
    });
    zerar_tentativas('codigo');
    marcar_logado();
}

/* ---------- limite de tentativas ---------- */

/** Aparelho que já entrou tem conta própria; o resto conta por conexão. No IPv6 vale o bloco /64, que costuma ser de uma casa só. */
function chave_tentativa(string $tipo): string
{
    if ($tipo === 'senha' && ($aparelho = aparelho_conhecido()) !== null) {
        return 'aparelho:' . substr($aparelho, 0, 24);
    }
    $ip = @inet_pton((string) ($_SERVER['REMOTE_ADDR'] ?? '')) ?: 'desconhecido';
    return $tipo . ':' . substr(hash('sha256', strlen($ip) === 16 ? substr($ip, 0, 8) : $ip), 0, 24);
}

function mudar_tentativas(callable $mudar): void
{
    com_trava('tentativas', function () use ($mudar): void {
        $arquivo = PRIVADO . '/tentativas.json';
        $lista = json_decode((string) @file_get_contents($arquivo), true);
        $lista = is_array($lista) ? $lista : [];
        // Depois de 6 horas sem erro, a conta recomeça.
        $lista = array_filter($lista, fn ($t) => is_array($t) && time() - (int) ($t['quando'] ?? 0) < 21600);
        $lista = array_slice($mudar($lista), -2000, null, true);
        gravar($arquivo, (string) json_encode($lista), 0600);
    });
}

/**
 * Conta a tentativa antes de conferir, para pedidos ao mesmo tempo não escaparem.
 * Depois de 5 erros a espera cresce: 15 s, 30 s, 1 min... até 15 min, nunca mais que isso.
 */
function contar_tentativa(string $tipo): void
{
    mudar_tentativas(function (array $lista) use ($tipo): array {
        $chave = chave_tentativa($tipo);
        $n = (int) ($lista[$chave]['n'] ?? 0);
        if ($n >= 5) {
            $espera = (int) $lista[$chave]['quando'] + min(900, 15 * 2 ** min($n - 5, 6)) - time();
            if ($espera > 0) {
                $texto = $espera < 60 ? $espera . ($espera === 1 ? ' segundo' : ' segundos') : (int) ceil($espera / 60) . ($espera <= 60 ? ' minuto' : ' minutos');
                throw new Falha("Muitas tentativas erradas. Espere $texto e tente de novo.", 429, ['espera' => $espera]);
            }
        }
        $lista[$chave] = ['n' => $n + 1, 'quando' => time()];
        return $lista;
    });
}

function zerar_tentativas(string $tipo): void
{
    mudar_tentativas(function (array $lista) use ($tipo): array {
        unset($lista[chave_tentativa($tipo)]);
        return $lista;
    });
}
