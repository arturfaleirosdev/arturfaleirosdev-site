<?php
// Endereço que o editor chama para salvar, enviar imagem e trocar a senha. Responde sempre em JSON.
declare(strict_types=1);

require __DIR__ . '/nucleo/comum.php';
require __DIR__ . '/nucleo/acesso.php';
require __DIR__ . '/nucleo/conteudo.php';
require __DIR__ . '/nucleo/imagem.php';
require __DIR__ . '/nucleo/mensagens.php';

function responder(array $dados, int $http = 200): never
{
    http_response_code($http);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

/** Corpo JSON do pedido, com limite de 1 MB. */
function corpo(): array
{
    $texto = (string) file_get_contents('php://input', false, null, 0, 1024 ** 2 + 1);
    if (strlen($texto) > 1024 ** 2) {
        throw new Falha('O conteúdo passou de 1 MB. Diminua os textos e salve de novo.', 413);
    }
    $dados = json_decode($texto, true, 16);
    if (!is_array($dados)) {
        throw new Falha('O pedido chegou incompleto. Tente de novo.', 400);
    }
    return $dados;
}

function campo(array $dados, string $nome): string
{
    return is_string($dados[$nome] ?? null) ? $dados[$nome] : '';
}

cabecalhos();
try {
    abrir_sessao();
    $acao = $_GET['acao'] ?? '';
    $post = $_SERVER['REQUEST_METHOD'] === 'POST';

    // Situação da sessão. O editor também usa para mantê-la aberta enquanto a pessoa escreve.
    if ($acao === 'sessao' && !$post) {
        responder(['ok' => true, 'logado' => logado(), 'csrf' => $_SESSION['csrf']]);
    }
    if (!$post) {
        header('Allow: POST');
        throw new Falha('Este endereço só recebe envios do editor.', 405);
    }

    $dentro = logado();
    if (!$dentro && $acao !== 'entrar') {
        throw new Falha('Sua sessão terminou. Entre de novo para continuar.', 401, ['sessao' => false]);
    }
    if (!csrf_valido($_SERVER['HTTP_X_CSRF'] ?? null)) {
        throw new Falha('Esta página ficou velha. Recarregue e tente de novo.', 403, ['csrf' => false]);
    }

    switch ($acao) {
        case 'entrar':
            entrar(campo(corpo(), 'senha'));
            responder(['ok' => true, 'csrf' => $_SESSION['csrf']]);

        case 'salvar':
            session_write_close();
            $dados = corpo();
            [$conteudo, $versao] = salvar_conteudo($dados['conteudo'] ?? null, campo($dados, 'versao'));
            responder(['ok' => true, 'conteudo' => $conteudo, 'versao' => $versao]);

        case 'imagem':
            session_write_close();
            responder(['ok' => true, 'caminho' => receber_imagem()]);

        // Devolve as mensagens como estavam e já marca todas como lidas
        case 'mensagens':
            session_write_close();
            $lista = [];
            mudar_mensagens(function (array $atual) use (&$lista): array {
                $lista = $atual;
                return array_map(fn ($m) => ['lida' => true] + $m, $atual);
            });
            responder(['ok' => true, 'mensagens' => $lista, 'aviso' => ler_aviso()['para']]);

        case 'aviso':
            session_write_close();
            configurar_aviso(campo(corpo(), 'email'));
            responder(['ok' => true]);

        case 'apagar-mensagem':
            session_write_close();
            $id = campo(corpo(), 'id');
            mudar_mensagens(fn (array $atual) => array_filter($atual, fn ($m) => ($m['id'] ?? '') !== $id));
            responder(['ok' => true]);

        case 'senha':
            $dados = corpo();
            trocar_senha(campo($dados, 'atual'), campo($dados, 'senha'), campo($dados, 'confirmacao'));
            responder(['ok' => true, 'csrf' => $_SESSION['csrf']]);
    }
    throw new Falha('Ação desconhecida.', 404);
} catch (Falha $f) {
    if ($f->http === 429) {
        header('Retry-After: ' . $f->extra['espera']);
    }
    responder(['ok' => false, 'erro' => $f->getMessage()] + $f->extra, $f->http);
} catch (Throwable $t) {
    error_log('admin: ' . $t);
    responder(['ok' => false, 'erro' => 'O servidor teve um problema inesperado. Espere um pouco e tente de novo.'], 500);
}
