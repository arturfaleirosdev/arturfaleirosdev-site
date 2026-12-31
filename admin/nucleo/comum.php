<?php
// Peças usadas por toda a administração. Este arquivo só define funções, não mostra nada.
declare(strict_types=1);

ini_set('display_errors', '0');
date_default_timezone_set('America/Sao_Paulo');

define('RAIZ', dirname(__DIR__, 2));
const DADOS = RAIZ . '/dados';
const PRIVADO = DADOS . '/privado';
const UPLOADS = RAIZ . '/uploads';

/** Erro com mensagem feita para a pessoa ler. */
final class Falha extends RuntimeException
{
    public function __construct(string $mensagem, public int $http = 400, public array $extra = [])
    {
        parent::__construct($mensagem);
    }
}

function cabecalhos(): void
{
    header_remove('X-Powered-By');
    header("Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self' https://api.github.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    header('X-Frame-Options: DENY');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header('X-Robots-Tag: noindex, nofollow');
    header('Cache-Control: no-store, private');
    header('X-LiteSpeed-Cache-Control: no-cache');
}

function em_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off')
        || (string) ($_SERVER['SERVER_PORT'] ?? '') === '443'
        || strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
}

/** Endereço da pasta admin, como o navegador vê (funciona em subpasta). */
function pasta_admin(): string
{
    $pasta = trim(str_replace('\\', '/', dirname((string) $_SERVER['SCRIPT_NAME'])), '/');
    return $pasta === '' ? '/' : '/' . implode('/', array_map('rawurlencode', explode('/', $pasta))) . '/';
}

function e(string $texto): string
{
    return htmlspecialchars($texto, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Quantidade de letras, sem depender da extensão mbstring. */
function tamanho(string $texto): int
{
    return (int) preg_match_all('/./us', $texto);
}

function garantir_privado(): bool
{
    if (!is_dir(PRIVADO)) {
        @mkdir(PRIVADO, 0755, true);
    }
    if (is_dir(PRIVADO) && !is_file(PRIVADO . '/.htaccess')) {
        @file_put_contents(PRIVADO . '/.htaccess', "Options -Indexes\nRequire all denied\n<IfModule mod_rewrite.c>\n  RewriteEngine On\n  RewriteRule ^ - [F,L]\n</IfModule>\n");
    }
    return is_dir(PRIVADO) && is_writable(PRIVADO);
}

/** Grava num arquivo temporário e troca de uma vez: ninguém lê um arquivo pela metade. */
function gravar(string $destino, string $texto, int $modo = 0644): void
{
    $temporario = dirname($destino) . '/.tmp-' . bin2hex(random_bytes(8));
    if (@file_put_contents($temporario, $texto) !== strlen($texto) || !@chmod($temporario, $modo) || !@rename($temporario, $destino)) {
        @unlink($temporario);
        throw new Falha('O servidor não conseguiu gravar em "' . basename(dirname($destino)) . '". Confira a permissão da pasta (755) e se ainda há espaço na hospedagem.', 500);
    }
}

/** Executa uma tarefa por vez, mesmo com dois pedidos ao mesmo tempo. */
function com_trava(string $nome, callable $tarefa): mixed
{
    garantir_privado();
    $arquivo = @fopen(PRIVADO . '/.trava-' . $nome, 'c');
    if (!$arquivo || !flock($arquivo, LOCK_EX)) {
        throw new Falha('A pasta "dados/privado" está sem permissão de escrita. No gerenciador de arquivos, mude a permissão dela para 755.', 500);
    }
    try {
        return $tarefa();
    } finally {
        flock($arquivo, LOCK_UN);
        fclose($arquivo);
    }
}

/** Converte "10M" do php.ini em bytes. */
function em_bytes(string $valor): int
{
    $numero = (float) $valor;
    return (int) match (strtolower(substr(trim($valor), -1))) {
        'g' => $numero * 1024 ** 3,
        'm' => $numero * 1024 ** 2,
        'k' => $numero * 1024,
        default => $numero,
    };
}

/** Problemas do servidor que a pessoa precisa resolver antes de editar. */
function problemas(): array
{
    $lista = [];
    if (!is_writable(DADOS)) {
        $lista[] = 'A pasta "dados" está sem permissão de escrita, então nada pode ser salvo. No gerenciador de arquivos, clique com o botão direito na pasta, escolha Permissões e use 755.';
    } elseif (!garantir_privado()) {
        $lista[] = 'A pasta "dados/privado" está sem permissão de escrita, então nada pode ser salvo. No gerenciador de arquivos, mude a permissão dela para 755.';
    }
    if (!is_dir(UPLOADS)) {
        @mkdir(UPLOADS, 0755);
    }
    if (!is_dir(UPLOADS) || !is_writable(UPLOADS)) {
        $lista[] = 'A pasta "uploads" não existe ou está sem permissão de escrita, então não dá para enviar imagens. No gerenciador de arquivos, crie a pasta se faltar e use a permissão 755.';
    }
    $faltam = array_filter(['principal do site' => RAIZ, 'admin' => RAIZ . '/admin', 'dados' => DADOS, 'uploads' => UPLOADS], fn ($p) => is_dir($p) && !is_file("$p/.htaccess"));
    if ($faltam) {
        $lista[] = 'Falta o arquivo de proteção ".htaccess" nestas pastas: ' . implode(', ', array_keys($faltam)) . '. Envie de novo os que vieram com o site (eles são arquivos ocultos).';
    }
    if (!em_https() && !in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)) {
        $lista[] = 'Esta página abriu sem o cadeado (https), e a senha pode ser lida no caminho. No painel da Hostinger, abra Segurança, depois SSL, e ligue "Forçar HTTPS".';
    }
    if (!function_exists('imagecreatetruecolor')) {
        $lista[] = 'O PHP deste servidor está sem a extensão GD, então não dá para enviar imagens. No painel da hospedagem, abra Configuração do PHP, depois Extensões, e ligue "gd".';
    }
    return $lista;
}
