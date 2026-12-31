<?php
// Recebe o formulário de contato do site e guarda a mensagem para a administração.
declare(strict_types=1);

require __DIR__ . '/admin/nucleo/comum.php';
require __DIR__ . '/admin/nucleo/acesso.php';
require __DIR__ . '/admin/nucleo/mensagens.php';

cabecalhos();
header('Content-Type: application/json; charset=utf-8');

$http = 200;
$resposta = ['ok' => true];
try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: POST');
        throw new Falha('Use o formulário do site.', 405);
    }
    // Só aceita envio feito pela página do próprio site
    $origem = (string) parse_url((string) ($_SERVER['HTTP_ORIGIN'] ?? ''), PHP_URL_HOST);
    $aqui = (string) parse_url('http://' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST);
    if ($origem === '' || strcasecmp($origem, $aqui) !== 0 || !str_starts_with((string) ($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json')) {
        throw new Falha('Use o formulário do site.', 403);
    }
    $texto = (string) file_get_contents('php://input', false, null, 0, 32769);
    $dados = strlen($texto) > 32768 ? null : json_decode($texto, true, 4);
    if (!is_array($dados)) {
        throw new Falha('A mensagem chegou incompleta ou é grande demais. Tente de novo.', 400);
    }
    receber_mensagem($dados);
} catch (Falha $f) {
    $http = $f->http;
    $resposta = ['ok' => false, 'erro' => $http === 500 ? 'O site não conseguiu guardar sua mensagem. Tente de novo mais tarde.' : $f->getMessage()] + $f->extra;
} catch (Throwable $t) {
    error_log('contato: ' . $t);
    $http = 500;
    $resposta = ['ok' => false, 'erro' => 'O site não conseguiu guardar sua mensagem. Tente de novo mais tarde.'];
}
http_response_code($http);
echo json_encode($resposta, JSON_UNESCAPED_UNICODE);
