<?php
// Mensagens do formulário de contato. Ficam em dados/privado, que não abre pela web.
declare(strict_types=1);

if (!defined('RAIZ')) {
    http_response_code(404); // aberto direto pela web, sem passar pelo site
    exit;
}

const ARQUIVO_MENSAGENS = PRIVADO . '/mensagens.json';
const ARQUIVO_ENVIOS = PRIVADO . '/envios.json';
const ARQUIVO_AVISO = PRIVADO . '/aviso.json'; // para onde vai a cópia por e-mail
const MAX_MENSAGENS = 300;
const ENVIOS_POR_HORA = 5;  // por conexão
const ENVIOS_POR_DIA = 100; // somando todo mundo

function ler_mensagens(): array
{
    if (!is_file(ARQUIVO_MENSAGENS)) {
        return [];
    }
    $lista = json_decode((string) @file_get_contents(ARQUIVO_MENSAGENS), true);
    if (!is_array($lista)) {
        throw new Falha('O arquivo das mensagens está com defeito. Ele fica em dados/privado/mensagens.json.', 500);
    }
    return array_values(array_filter($lista, 'is_array'));
}

function mensagens_novas(): int
{
    try {
        return count(array_filter(ler_mensagens(), fn ($m) => empty($m['lida'])));
    } catch (Falha) {
        return 0;
    }
}

/** Muda a lista com a trava, para duas mensagens ao mesmo tempo não se perderem. */
function mudar_mensagens(callable $mudar): array
{
    return com_trava('mensagens', function () use ($mudar): array {
        $lista = array_values($mudar(ler_mensagens()));
        gravar(ARQUIVO_MENSAGENS, (string) json_encode($lista, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE), 0600);
        return $lista;
    });
}

/* ---------- cópia por e-mail ---------- */

function ler_aviso(): array
{
    $a = json_decode((string) @file_get_contents(ARQUIVO_AVISO), true);
    return is_array($a) && is_string($a['para'] ?? null) && is_string($a['de'] ?? null) ? $a : ['para' => '', 'de' => ''];
}

/** Guarda o destino e manda um teste. O endereço fica só em dados/privado, nunca na página. */
function configurar_aviso(string $para): void
{
    $para = trim($para);
    if ($para !== '' && (strlen($para) > 200 || !filter_var($para, FILTER_VALIDATE_EMAIL))) {
        throw new Falha('Este e-mail não parece certo. Exemplo: nome@email.com', 422);
    }
    // O remetente precisa ser do domínio do site. Quem define é o dono, logado, e não o visitante.
    $dominio = preg_replace('/^www\./', '', strtolower((string) parse_url('http://' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST)));
    $aviso = ['para' => $para, 'de' => "contato@$dominio"];
    if ($para !== '' && !enviar_email($aviso, 'Teste do seu site', "Deu certo! As mensagens do formulário de contato vão chegar neste e-mail.\n\nSe esta caiu no spam, marque como \"não é spam\".")) {
        throw new Falha('O servidor não aceitou enviar o e-mail de teste, então nada mudou. As mensagens continuam chegando nesta tela.', 502);
    }
    gravar(ARQUIVO_AVISO, (string) json_encode($aviso), 0600);
}

/** Texto com acento em cabeçalho de e-mail, em pedaços que cabem na linha. */
function cabecalho_email(string $texto): string
{
    preg_match_all('/.{1,10}/us', $texto, $m);
    $partes = $m[0];
    return implode("\r\n ", array_map(fn ($p) => '=?UTF-8?B?' . base64_encode($p) . '?=', $partes));
}

function enviar_email(array $aviso, string $assunto, string $texto, string $responder = ''): bool
{
    if (!function_exists('mail')) {
        return false;
    }
    $cabecalhos = ['From' => "Site <{$aviso['de']}>", 'MIME-Version' => '1.0', 'Content-Type' => 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding' => 'base64'];
    if ($responder !== '') {
        $cabecalhos['Reply-To'] = $responder;
    }
    return @mail($aviso['para'], cabecalho_email($assunto), chunk_split(base64_encode($texto)), $cabecalhos);
}

/** Tira caracteres invisíveis e espaços das pontas. */
function limpar_texto(string $texto, bool $linhas = false): string
{
    $texto = str_replace(["\r\n", "\r"], "\n", $texto);
    $texto = (string) preg_replace($linhas ? '/[^\P{C}\n\t]/u' : '/\p{C}+/u', $linhas ? '' : ' ', $texto);
    return trim($texto);
}

function contar_envio(): void
{
    com_trava('envios', function (): void {
        $lista = json_decode((string) @file_get_contents(ARQUIVO_ENVIOS), true);
        $lista = array_filter(is_array($lista) ? $lista : [], fn ($e) => is_array($e) && time() - (int) ($e[0] ?? 0) < 86400);
        $chave = chave_tentativa('contato');
        $meus = array_filter($lista, fn ($e) => ($e[1] ?? '') === $chave && time() - (int) $e[0] < 3600);
        if (count($meus) >= ENVIOS_POR_HORA || count($lista) >= ENVIOS_POR_DIA) {
            throw new Falha('Já chegaram muitas mensagens por aqui. Tente de novo mais tarde.', 429);
        }
        $lista[] = [time(), $chave];
        gravar(ARQUIVO_ENVIOS, (string) json_encode(array_values($lista)), 0600);
    });
}

function receber_mensagem(array $dados): void
{
    $ler = fn (string $k): string => is_string($dados[$k] ?? null) ? $dados[$k] : '';
    if ($ler('site') !== '') {
        return; // campo invisível: só robô preenche
    }
    $nome = limpar_texto($ler('nome'));
    $email = limpar_texto($ler('email'));
    $texto = limpar_texto($ler('mensagem'), true);
    $erros = [];
    if ($nome === '' || tamanho($nome) > 80) {
        $erros['nome'] = $nome === '' ? 'Escreva seu nome.' : 'Use no máximo 80 letras.';
    }
    if (strlen($email) > 200 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $erros['email'] = 'Confira o e-mail. Exemplo: nome@email.com';
    }
    if ($texto === '' || tamanho($texto) > 3000) {
        $erros['mensagem'] = $texto === '' ? 'Escreva sua mensagem.' : 'A mensagem passou de 3000 letras.';
    }
    if ($erros) {
        throw new Falha('Confira os campos marcados.', 422, ['erros' => $erros]);
    }
    contar_envio();
    mudar_mensagens(function (array $lista) use ($nome, $email, $texto): array {
        if (count($lista) >= MAX_MENSAGENS) {
            throw new Falha('A caixa de mensagens está cheia. Tente de novo mais tarde.', 503);
        }
        array_unshift($lista, ['id' => bin2hex(random_bytes(8)), 'quando' => time(), 'nome' => $nome, 'email' => $email, 'texto' => $texto, 'lida' => false]);
        return $lista;
    });
    // A mensagem já está guardada: se o e-mail falhar, ela continua na administração.
    $aviso = ler_aviso();
    if ($aviso['para'] !== '' && !enviar_email($aviso, "Mensagem do site: $nome", "$texto\n\n----------\nNome: $nome\nE-mail: $email\n\nPara responder, é só usar o botão Responder.", $email)) {
        error_log('contato: a copia por e-mail nao foi enviada');
    }
}
