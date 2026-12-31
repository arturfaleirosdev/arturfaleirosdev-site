<?php
// Recebe uma imagem, confere, diminui e regrava. O arquivo original nunca é guardado.
declare(strict_types=1);

if (!defined('RAIZ')) {
    http_response_code(404); // aberto direto pela web, sem passar pela administração
    exit;
}

const PESO_MAXIMO = 8 * 1024 * 1024;
const LADO_MAXIMO = 1800;
const PIXELS_MAXIMO = 50_000_000;

/** O menor valor entre os 8 MB do site e os limites do servidor. */
function peso_permitido(): int
{
    $limites = array_filter([em_bytes((string) ini_get('upload_max_filesize')), em_bytes((string) ini_get('post_max_size'))]);
    return min(PESO_MAXIMO, ...$limites);
}

function em_mb(int $bytes): string
{
    return rtrim(rtrim(number_format($bytes / 1024 ** 2, 1, ',', ''), '0'), ',') . ' MB';
}

/** Devolve o caminho relativo da imagem pronta, como "uploads/abc.webp". */
function receber_imagem(): string
{
    if (!function_exists('imagecreatetruecolor')) {
        throw new Falha('O PHP deste servidor está sem a extensão GD. Ligue "gd" nas extensões do PHP, no painel da hospedagem.', 500);
    }
    $limite = em_mb(peso_permitido());
    $arquivo = $_FILES['imagem'] ?? null;
    if (!is_array($arquivo) || !is_int($arquivo['error'] ?? null)) {
        // Quando o envio passa do post_max_size, o PHP joga tudo fora e $_FILES chega vazio.
        $grande = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > em_bytes((string) ini_get('post_max_size'));
        throw new Falha($grande ? "A imagem é grande demais para este servidor. Use uma de até $limite." : 'Nenhuma imagem chegou. Escolha o arquivo de novo.', $grande ? 413 : 400);
    }
    match ($arquivo['error']) {
        UPLOAD_ERR_OK => null,
        UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => throw new Falha("A imagem é grande demais para este servidor. Use uma de até $limite.", 413),
        UPLOAD_ERR_PARTIAL => throw new Falha('O envio foi interrompido no meio. Confira a internet e envie de novo.', 400),
        UPLOAD_ERR_NO_FILE => throw new Falha('Nenhuma imagem chegou. Escolha o arquivo de novo.', 400),
        UPLOAD_ERR_NO_TMP_DIR, UPLOAD_ERR_CANT_WRITE => throw new Falha('O servidor não conseguiu receber o arquivo. Veja se ainda há espaço na hospedagem e tente de novo.', 500),
        default => throw new Falha('O servidor recusou o arquivo. Tente de novo ou use outra imagem.', 500),
    };
    $origem = (string) $arquivo['tmp_name'];
    if (!is_uploaded_file($origem)) {
        throw new Falha('Nenhuma imagem chegou. Escolha o arquivo de novo.', 400);
    }
    if (filesize($origem) > PESO_MAXIMO) {
        throw new Falha("A imagem passa de $limite. Diminua o tamanho e envie de novo.", 413);
    }

    // O tipo vem do conteúdo, nunca do nome do arquivo.
    $info = @getimagesize($origem);
    $abrir = [IMAGETYPE_JPEG => 'imagecreatefromjpeg', IMAGETYPE_PNG => 'imagecreatefrompng', IMAGETYPE_WEBP => 'imagecreatefromwebp'][$info[2] ?? 0] ?? null;
    if (!$abrir || $info[0] < 1 || $info[1] < 1) {
        throw new Falha('Este arquivo não é uma imagem JPG, PNG ou WebP. Escolha outro arquivo.', 415);
    }
    if (!function_exists($abrir)) {
        throw new Falha('Este servidor não abre esse tipo de imagem. Envie em JPG.', 415);
    }
    [$largura, $altura, $tipo] = $info;
    conferir_memoria($largura, $altura);

    $imagem = @$abrir($origem);
    if (!$imagem) {
        throw new Falha('A imagem está com defeito ou é animada, e não pôde ser aberta. Salve de novo em JPG ou PNG e tente outra vez.', 415);
    }
    $imagem = diminuir($imagem, $largura, $altura);
    if ($tipo === IMAGETYPE_JPEG) {
        $imagem = endireitar($imagem, $origem);
    }
    return regravar($imagem, $tipo);
}

/** Uma imagem pequena em bytes pode ocupar muita memória depois de aberta. */
function conferir_memoria(int $largura, int $altura): void
{
    $limite = em_bytes((string) ini_get('memory_limit'));
    if ($limite > 0 && $limite < 512 * 1024 ** 2 && @ini_set('memory_limit', '512M') !== false) {
        $limite = 512 * 1024 ** 2;
    }
    $precisa = $largura * $altura * 5 + LADO_MAXIMO ** 2 * 10;
    if ($largura * $altura > PIXELS_MAXIMO || ($limite > 0 && $precisa > $limite - memory_get_usage())) {
        throw new Falha("A imagem tem $largura x $altura pixels, grande demais para abrir no servidor. Diminua para até 4000 pixels de lado e envie de novo.", 413);
    }
}

function diminuir(GdImage $imagem, int $largura, int $altura): GdImage
{
    $escala = min(1, LADO_MAXIMO / max($largura, $altura));
    $l = max(1, (int) round($largura * $escala));
    $a = max(1, (int) round($altura * $escala));
    $nova = imagecreatetruecolor($l, $a);
    if (!$nova) {
        throw new Falha('O servidor não conseguiu preparar a imagem. Tente uma menor.', 500);
    }
    imagealphablending($nova, false);
    imagesavealpha($nova, true);
    imagecopyresampled($nova, $imagem, 0, 0, 0, 0, $l, $a, $largura, $altura);
    return $nova;
}

/** Foto de celular costuma vir deitada, com a posição certa anotada no EXIF. */
function endireitar(GdImage $imagem, string $origem): GdImage
{
    if (!function_exists('exif_read_data')) {
        return $imagem;
    }
    $exif = @exif_read_data($origem);
    $posicao = (int) ($exif['Orientation'] ?? 1);
    if (in_array($posicao, [2, 5, 7], true)) {
        imageflip($imagem, IMG_FLIP_HORIZONTAL);
    } elseif ($posicao === 4) {
        imageflip($imagem, IMG_FLIP_VERTICAL);
    }
    $graus = [3 => 180, 5 => 90, 6 => 270, 7 => 270, 8 => 90][$posicao] ?? 0;
    return $graus ? (imagerotate($imagem, $graus, 0) ?: $imagem) : $imagem;
}

function regravar(GdImage $imagem, int $tipo): string
{
    imagesavealpha($imagem, true);
    if (function_exists('imagewebp')) {
        [$extensao, $salvar] = ['webp', fn ($f) => imagewebp($imagem, $f, 84)];
    } elseif ($tipo === IMAGETYPE_JPEG) {
        [$extensao, $salvar] = ['jpg', fn ($f) => imagejpeg($imagem, $f, 86)];
    } else {
        [$extensao, $salvar] = ['png', fn ($f) => imagepng($imagem, $f, 8)];
    }
    $nome = bin2hex(random_bytes(12));
    $temporario = UPLOADS . "/.tmp-$nome";
    $destino = UPLOADS . "/$nome.$extensao";
    if (!@$salvar($temporario) || !@filesize($temporario) || !@chmod($temporario, 0644) || !@rename($temporario, $destino)) {
        @unlink($temporario);
        throw new Falha('Não deu para gravar na pasta "uploads". Confira a permissão dela (755) e se ainda há espaço na hospedagem.', 500);
    }
    return "uploads/$nome.$extensao";
}
