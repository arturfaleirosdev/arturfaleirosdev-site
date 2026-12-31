<?php
// Leitura, conferência e gravação do conteúdo do site.
declare(strict_types=1);

if (!defined('RAIZ')) {
    http_response_code(404); // aberto direto pela web, sem passar pela administração
    exit;
}

const ARQUIVO_CONTEUDO = DADOS . '/conteudo.json';
const ARQUIVO_INICIAL = DADOS . '/inicial.json';
const COPIAS = PRIVADO . '/copias';
const LIMITES = [
    'nome' => 80, 'titulo' => 120, 'chamada' => 300, 'resumo' => 4000, 'descricao' => 600,
    'tecnologia' => 40, 'instituicao' => 120, 'link' => 500, 'email' => 200,
    'habilidades' => 30, 'tecnologias' => 30, 'tecnologiasProjeto' => 15,
    'projetos' => 100, 'certificados' => 100, 'jogos' => 30,
];

/* ---------- leitura ---------- */

function versao_atual(): string
{
    if (is_file(ARQUIVO_CONTEUDO)) {
        return hash('sha256', (string) @file_get_contents(ARQUIVO_CONTEUDO));
    }
    return 'inicial';
}

/** Devolve [conteúdo, versão, aviso]. */
function ler_conteudo(): array
{
    $versao = versao_atual();
    $aviso = '';
    $dados = null;
    if ($versao !== 'inicial') {
        $dados = json_decode((string) @file_get_contents(ARQUIVO_CONTEUDO), true);
        if (!is_array($dados)) {
            $aviso = 'O arquivo "dados/conteudo.json" está com defeito, então o editor abriu o conteúdo de fábrica. As versões anteriores estão em "dados/privado/copias".';
        }
    }
    $dados = is_array($dados) ? com_jogos_novos($dados) : conteudo_inicial();
    return [normalizar(is_array($dados) ? $dados : [])[0], $versao, $aviso];
}

function conteudo_inicial(): array
{
    $dados = json_decode((string) @file_get_contents(ARQUIVO_INICIAL), true);
    return is_array($dados) ? $dados : [];
}

/** Jogo novo do site entra sozinho na lista salva; o que foi removido está em jogosVistos e não volta. Mesma regra de assets/conteudo.js. */
function com_jogos_novos(array $d): array
{
    $pasta = fn (mixed $e): string => is_string($e) ? rtrim($e, '/') : '';
    $jogos = is_array($d['jogos'] ?? null) ? $d['jogos'] : [];
    $vistos = is_array($d['jogosVistos'] ?? null) ? $d['jogosVistos'] : ['games/patocalipse/', 'games/tetris/', 'games/pong/'];
    $conhecidos = array_map($pasta, [...array_values($vistos), ...array_map(fn ($j) => is_array($j) ? $j['endereco'] ?? '' : '', array_values($jogos))]);
    foreach (conteudo_inicial()['jogos'] ?? [] as $jogo) {
        if (!in_array($pasta($jogo['endereco'] ?? ''), $conhecidos, true)) {
            $jogos[] = $jogo;
        }
    }
    $d['jogos'] = $jogos;
    return $d;
}

/* ---------- conferência ---------- */

/** Devolve [conteúdo no formato certo, erros por campo]. Chaves desconhecidas somem. */
function normalizar(array $d): array
{
    $erros = [];

    $texto = function (mixed $valor, int $max, string $caminho, bool $linhas = false) use (&$erros): string {
        $t = is_string($valor) ? str_replace(["\r\n", "\r"], "\n", $valor) : '';
        $t = (string) preg_replace('/[^\P{C}\n\t\x{200D}]/u', '', $t); // tira caracteres invisíveis, mantém emoji composto
        $t = trim($linhas ? $t : (string) preg_replace('/\s+/u', ' ', $t));
        if (tamanho($t) > $max) {
            $erros[$caminho] = "Texto longo demais. Use até $max caracteres.";
        }
        return $t;
    };
    $obrigatorio = function (mixed $valor, int $max, string $caminho, string $aviso) use (&$erros, $texto): string {
        $t = $texto($valor, $max, $caminho);
        if ($t === '') {
            $erros[$caminho] = $aviso;
        }
        return $t;
    };
    $link = function (mixed $valor, string $caminho) use (&$erros, $texto): string {
        $t = completar_link($texto($valor, LIMITES['link'], $caminho));
        if ($t !== '' && !link_valido($t)) {
            $erros[$caminho] ??= 'Este link não parece certo. Cole o endereço completo, começando com https://';
        }
        return $t;
    };
    $imagem = function (mixed $valor, string $caminho) use (&$erros, $texto): string {
        $t = $texto($valor, LIMITES['link'], $caminho);
        if ($t !== '' && !imagem_valida($t)) {
            $erros[$caminho] = 'Esta imagem não pode ser usada. Envie a imagem de novo por aqui.';
        }
        return $t;
    };
    $lista = function (mixed $valor, int $max, string $caminho, string $nome, callable $item) use (&$erros): array {
        $itens = is_array($valor) ? array_values(array_filter($valor, 'is_array')) : [];
        if (count($itens) > $max) {
            $erros[$caminho] = "São no máximo $max $nome.";
            $itens = array_slice($itens, 0, $max);
        }
        return array_map(fn ($i, $k) => $item($i, "$caminho.$k"), $itens, array_keys($itens));
    };

    $p = is_array($d['perfil'] ?? null) ? $d['perfil'] : [];
    $c = is_array($p['contatos'] ?? null) ? $p['contatos'] : [];
    $email = $texto($c['email'] ?? '', LIMITES['email'], 'perfil.email');
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $erros['perfil.email'] = 'Este e-mail não parece certo. Exemplo: nome@email.com';
    }

    $conteudo = [
        'perfil' => [
            'nome' => $obrigatorio($p['nome'] ?? '', LIMITES['nome'], 'perfil.nome', 'Escreva o seu nome.'),
            'chamada' => $texto($p['chamada'] ?? '', LIMITES['chamada'], 'perfil.chamada'),
            'resumo' => $texto($p['resumo'] ?? '', LIMITES['resumo'], 'perfil.resumo', true),
            'foto' => $imagem($p['foto'] ?? '', 'perfil.foto'),
            'contatos' => [
                'github' => $link($c['github'] ?? '', 'perfil.github'),
                'linkedin' => $link($c['linkedin'] ?? '', 'perfil.linkedin'),
                'instagram' => $link($c['instagram'] ?? '', 'perfil.instagram'),
                'email' => $email,
            ],
        ],
        'habilidades' => $lista($d['habilidades'] ?? [], LIMITES['habilidades'], 'habilidades', 'habilidades', fn ($i, $k) => [
            'nome' => $obrigatorio($i['nome'] ?? '', LIMITES['nome'], "$k.nome", 'Dê um nome à habilidade ou remova este item.'),
            'descricao' => $texto($i['descricao'] ?? '', LIMITES['descricao'], "$k.descricao", true),
            'tecnologias' => $lista(
                $i['tecnologias'] ?? [],
                LIMITES['tecnologias'],
                "$k.tecnologias",
                'tecnologias por habilidade',
                fn ($t, $kt) => [
                    'nome' => $obrigatorio($t['nome'] ?? '', LIMITES['tecnologia'], "$kt.nome", 'Dê um nome à tecnologia ou remova esta linha.'),
                    // 1 Básico, 2 Intermediário, 3 Avançado. Sem nível, vale o antigo, que ia de 1 a 4 na habilidade.
                    'nivel' => is_numeric($t['nivel'] ?? null) ? max(1, min(3, (int) $t['nivel'])) : (($i['nivel'] ?? 1) >= 3 ? 2 : 1),
                    'descricao' => $texto($t['descricao'] ?? '', LIMITES['descricao'], "$kt.descricao"),
                ]
            ),
        ]),
        'projetos' => $lista($d['projetos'] ?? [], LIMITES['projetos'], 'projetos', 'projetos', function ($i, $k) use (&$erros, $texto, $obrigatorio, $link, $imagem) {
            $tecnologias = [];
            foreach (is_array($i['tecnologias'] ?? null) ? $i['tecnologias'] : [] as $t) {
                $t = $texto($t, LIMITES['tecnologia'], "$k.tecnologias");
                if ($t !== '' && !in_array($t, $tecnologias, true)) {
                    $tecnologias[] = $t;
                }
            }
            if (isset($erros["$k.tecnologias"])) {
                $erros["$k.tecnologias"] = 'Cada tecnologia pode ter até ' . LIMITES['tecnologia'] . ' caracteres. Separe uma da outra com vírgula.';
            } elseif (count($tecnologias) > LIMITES['tecnologiasProjeto']) {
                $erros["$k.tecnologias"] = 'São no máximo ' . LIMITES['tecnologiasProjeto'] . ' tecnologias por projeto.';
            }
            return [
                'titulo' => $obrigatorio($i['titulo'] ?? '', LIMITES['titulo'], "$k.titulo", 'Dê um título ao projeto ou remova este item.'),
                'descricao' => $texto($i['descricao'] ?? '', LIMITES['descricao'], "$k.descricao", true),
                'tecnologias' => array_slice($tecnologias, 0, 50),
                'imagem' => $imagem($i['imagem'] ?? '', "$k.imagem"),
                'link' => $link($i['link'] ?? '', "$k.link"),
                'github' => $link($i['github'] ?? '', "$k.github"),
            ];
        }),
        'certificados' => $lista($d['certificados'] ?? [], LIMITES['certificados'], 'certificados', 'certificados', function ($i, $k) use (&$erros, $texto, $obrigatorio, $link, $imagem) {
            $data = $texto($i['data'] ?? '', 20, "$k.data");
            if ($data !== '' && !preg_match('/^(19|20)\d{2}-(0[1-9]|1[0-2])$/', $data)) {
                $erros["$k.data"] = 'Escolha o mês e escreva o ano com 4 números, ou deixe os dois vazios.';
            }
            return [
                'titulo' => $obrigatorio($i['titulo'] ?? '', LIMITES['titulo'], "$k.titulo", 'Dê um título ao certificado ou remova este item.'),
                'instituicao' => $texto($i['instituicao'] ?? '', LIMITES['instituicao'], "$k.instituicao"),
                'data' => $data,
                'imagem' => $imagem($i['imagem'] ?? '', "$k.imagem"),
                'link' => $link($i['link'] ?? '', "$k.link"),
            ];
        }),
        'jogos' => $lista($d['jogos'] ?? [], LIMITES['jogos'], 'jogos', 'jogos', function ($i, $k) use (&$erros, $texto, $obrigatorio) {
            $endereco = $texto($i['endereco'] ?? '', LIMITES['link'], "$k.endereco");
            if ($endereco === '') {
                $erros["$k.endereco"] = 'Diga onde o jogo está. Exemplo: games/tetris/';
            } elseif (!link_valido($endereco) && !caminho_valido($endereco)) {
                $erros["$k.endereco"] = 'Use a pasta do jogo dentro do site (exemplo: games/tetris/) ou um link começando com https://';
            }
            return [
                'nome' => $obrigatorio($i['nome'] ?? '', LIMITES['nome'], "$k.nome", 'Dê um nome ao jogo ou remova este item.'),
                'descricao' => $texto($i['descricao'] ?? '', LIMITES['descricao'], "$k.descricao", true),
                'endereco' => $endereco,
            ];
        }),
    ];
    return [$conteudo, $erros];
}

/** "github.com/artur" vira "https://github.com/artur". */
function completar_link(string $t): string
{
    return preg_match('~^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]\S*)?$~i', $t) ? "https://$t" : $t;
}

function link_valido(string $t): bool
{
    // Só http e https, sem usuário:senha@ no meio e sem caracteres que quebram HTML.
    return preg_match('~^https?://[^\s/?#@:<>"\'\\\\]+(:\d{1,5})?([/?#][^\s<>"\'\\\\]*)?$~iu', $t) === 1;
}

function imagem_valida(string $t): bool
{
    return preg_match('~^(uploads|assets)(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+\.(webp|jpe?g|png|gif|svg|avif)$~i', $t) === 1 && !str_contains($t, '..');
}

function caminho_valido(string $t): bool
{
    return preg_match('~^[\p{L}\p{N}_-][\p{L}\p{N}_./-]*([?#][\p{L}\p{N}_=&./-]*)?$~u', $t) === 1
        && !str_contains($t, '..') && !str_contains($t, '//');
}

/* ---------- gravação ---------- */

/** Grava se ninguém salvou depois que a pessoa abriu o editor. Devolve [conteúdo, versão]. */
function salvar_conteudo(mixed $recebido, string $versao_lida): array
{
    foreach (['perfil', 'habilidades', 'projetos', 'certificados', 'jogos'] as $parte) {
        if (!is_array($recebido) || !is_array($recebido[$parte] ?? null)) {
            throw new Falha('O conteúdo chegou incompleto, então nada foi salvo. Tente de novo.', 422);
        }
    }
    [$conteudo, $erros] = normalizar($recebido);
    if ($erros) {
        $n = count($erros);
        throw new Falha($n === 1 ? 'Falta ajustar 1 campo para salvar.' : "Falta ajustar $n campos para salvar.", 422, ['erros' => $erros]);
    }
    $vistos = array_column(conteudo_inicial()['jogos'] ?? [], 'endereco');
    $json = json_encode($conteudo + ['jogosVistos' => $vistos], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . "\n";

    return com_trava('conteudo', function () use ($conteudo, $json, $versao_lida): array {
        $atual = versao_atual();
        if (!hash_equals($atual, $versao_lida)) {
            throw new Falha('O site foi salvo em outra aba ou aparelho depois que você abriu esta página.', 409, ['versao' => $atual]);
        }
        if ($atual !== hash('sha256', $json)) {
            guardar_copia();
            gravar(ARQUIVO_CONTEUDO, $json);
        }
        return [$conteudo, versao_atual()];
    });
}

/** Guarda a versão que vai ser trocada e mantém só as 10 mais novas. */
function guardar_copia(): void
{
    if (!is_file(ARQUIVO_CONTEUDO)) {
        return;
    }
    if (!is_dir(COPIAS)) {
        @mkdir(COPIAS, 0755);
    }
    gravar(COPIAS . '/conteudo-' . (new DateTime())->format('Y-m-d_H-i-s-u') . '.json', (string) file_get_contents(ARQUIVO_CONTEUDO), 0600);
    $copias = glob(COPIAS . '/conteudo-*.json') ?: [];
    sort($copias);
    foreach (array_slice($copias, 0, -10) as $velha) {
        @unlink($velha);
    }
}

/* ---------- limpeza de uso único ---------- */

/** Apaga cinco tecnologias de teste da área Web. Só age no arquivo salvo em 31/12/2026; depois disso não faz mais nada e pode sair do código. */
function apagar_tecnologias_de_teste(): void
{
    $alvo = 'ae96a64e9fecb2abbaf37e9fc8efe54d8fca295f96e10c869c06f16c012c291d';
    if (versao_atual() !== $alvo) {
        return;
    }
    com_trava('conteudo', function () use ($alvo): void {
        $d = json_decode((string) file_get_contents(ARQUIVO_CONTEUDO), true);
        if (versao_atual() !== $alvo || !is_array($d)) {
            return;
        }
        foreach ($d['habilidades'] as &$h) {
            if ($h['nome'] === 'Web') {
                $h['tecnologias'] = array_values(array_filter($h['tecnologias'], fn ($t) => !in_array($t['nome'], ['Asa', 'sasr', 'asa', 'sadsd', 'dasdasd'], true)));
            }
        }
        unset($h);
        guardar_copia();
        gravar(ARQUIVO_CONTEUDO, json_encode($d, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . "\n");
    });
}
