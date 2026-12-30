// ⚠ CÓPIA de `Rendipro/src/components/plans/steps/buscaDeProvas.js`, feita por scripts/gerar-provas.mjs. Não edite aqui.
/**
 * Achar a prova no catálogo sem exigir que o aluno acerte a grafia.
 *
 * ⚠⚠ O PROBLEMA QUE ISTO RESOLVE, relatado pelo fundador em 07/10/2026: *"se
 * ele digitar diferente do que está escrito, nao acha"*. A busca do servidor
 * (`rpc_search_editais_publicos`) usa `ILIKE '%termo%'`, que ignora maiúscula
 * mas NÃO ignora acento e exige que o termo inteiro apareça grudado. Então
 * `policia` não acha `Polícia`, e `tj sp` não acha `TJ-SP`. Com 214 provas
 * públicas no catálogo e uma busca por texto como única porta, quem errava a
 * grafia concluía que a prova dele não existe aqui.
 *
 * ⚠ A comparação é por PALAVRA, e todas precisam aparecer: `camara deputados`
 * acha `Câmara dos Deputados` (o "dos" não atrapalha porque não é exigido ao
 * contrário), mas `camara vereadores` não devolve a Câmara dos Deputados.
 */

/** Minúsculas e sem acento. É a régua dos dois lados da comparação. */
export function normalizar(texto) {
    return String(texto ?? '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .trim();
}

/**
 * O nome do estado digitado vira a sigla, que é o que o catálogo guarda.
 *
 * ⚠⚠ Medido em 25/10/2026: "Delegado da polícia civil do Maranhão" e
 * "Investigador da polícia civil do Maranhão" deram 0, com as duas provas no
 * catálogo ("PCMA: Delegado de Polícia Civil", "PCMA: Oficial Investigador de
 * Polícia"). O catálogo guarda só a sigla do estado; o aluno escreve o nome.
 *
 * ⚠ O estado digitado confere com o CAMPO `uf` da prova, nunca com o texto
 * (medido no catálogo real, 27/10/2026): acrescentar "distrito federal" ao
 * texto do PCDF fazia "polícia federal" devolver PC-DF e PM-DF; trocar
 * "pernambuco" por "pe" no texto casava "pe" com o começo de "Petrobras".
 * O nome é lido ANTES de tirar as palavras de ligação (senão "rio de janeiro"
 * vira "rio janeiro"), e os compostos vêm antes dos curtos ("mato grosso do
 * sul" antes de "mato grosso").
 */
const UF_POR_NOME = [
    ['mato grosso do sul', 'ms'], ['rio grande do norte', 'rn'], ['rio grande do sul', 'rs'],
    ['distrito federal', 'df'], ['espirito santo', 'es'], ['rio de janeiro', 'rj'],
    ['santa catarina', 'sc'], ['minas gerais', 'mg'], ['mato grosso', 'mt'], ['sao paulo', 'sp'],
    ['pernambuco', 'pe'], ['maranhao', 'ma'], ['tocantins', 'to'], ['rondonia', 'ro'],
    ['amazonas', 'am'], ['paraiba', 'pb'], ['alagoas', 'al'], ['roraima', 'rr'], ['sergipe', 'se'],
    ['brasilia', 'df'], ['parana', 'pr'], ['amapa', 'ap'], ['bahia', 'ba'], ['ceara', 'ce'],
    ['goias', 'go'], ['piaui', 'pi'], ['acre', 'ac'], ['para', 'pa'],
];


/**
 * A sigla do órgão por extenso, para quem escreve o nome e não a sigla.
 *
 * ⚠⚠ Medido em 27/10/2026: "Bombeiros" deu 0 com 4 editais de bombeiro no
 * catálogo (CBMAL, CBMPE: nome só com a sigla e `instituicao` vazia), e o
 * aluno, que vinha de anúncio, saiu sem plano. Vale só para as palavras ANTES
 * dos dois-pontos do nome ("PCMA: ..."), que é onde a sigla do órgão mora.
 *
 * ⚠ ESCREVA COM ACENTO: o `orgaoPorExtenso` mostra este texto na tela, e a
 * busca tira o acento sozinha. Escrito sem acento, a página do edital mostrou
 * "Polícia Rodoviaria Federal" e "Academia da Forca Aérea" (30/12/2026).
 */
const SIGLAS_DO_ORGAO = [
    [/^pc[a-z]{0,2}$/, 'polícia civil'],
    [/^pm[a-z]{0,3}$/, 'polícia militar'],
    [/^cbm[a-z]{0,3}$/, 'corpo de bombeiros militar'],
    [/^tj$/, 'tribunal de justiça'],
    [/^trt$/, 'tribunal regional do trabalho'],
    [/^trf$/, 'tribunal regional federal'],
    [/^tre$/, 'tribunal regional eleitoral'],
    [/^tce$/, 'tribunal de contas'],
    [/^dpe$/, 'defensoria pública'],
    [/^mp[a-z]{0,2}$/, 'ministério público'],
    [/^sefaz$/, 'secretaria da fazenda'],
    [/^prf$/, 'polícia rodoviária federal'],
    [/^pf$/, 'polícia federal'],
    [/^gcm$/, 'guarda civil municipal'],
    [/^detran$/, 'departamento de trânsito'],
    [/^inss$/, 'instituto nacional do seguro social'],
    [/^agu$/, 'advocacia geral da união'],
    [/^bndes$/, 'banco nacional de desenvolvimento'],
    [/^afa$/, 'academia da força aérea'],
];

/**
 * Outros nomes do órgão, SÓ para a busca (não entram no `orgaoPorExtenso`, que
 * a tela mostra como o nome do órgão).
 *
 * ⚠ Medido no catálogo real em 31/10/2026: "agente penitenciário" achava 2 das
 * 15 provas de Polícia Penal (o nome antigo do cargo) e "polícia militar rio
 * grande do sul" não achava a Brigada Militar.
 *
 * ⚠ "previdencia" do INSS morava em SIGLAS_DO_ORGAO e aparecia na tela como
 * "Instituto Nacional do Seguro Social Previdencia" (print do fundador, 31/10).
 */
const APELIDOS_DO_ORGAO = [
    [/^penal$/, 'agente penitenciario'],
    [/^brigada$/, 'policia militar'],
    [/^inss$/, 'previdencia'],
    [/^sefaz$/, 'receita'],
];

/**
 * A sigla estadual com "E" (PMERJ, PMESP, CBMERJ) também sem ele, que é como o
 * aluno escreve: em 31/10/2026 "CBMRJ", "PMRJ" e "PMSP" davam 0. Só com DUAS
 * letras depois do "E": PMES é Espírito Santo, não "PM + E + S".
 */
const SIGLA_ESTADUAL_COM_E = /^(pm|pc|cbm)e([a-z]{2})$/;

function extensoDasSiglas(nome) {
    const orgao = normalizar(String(nome ?? '').split(':')[0]).replace(/[-/.]/g, ' ');
    const extenso = [];
    for (const palavra of orgao.split(/\s+/)) {
        for (const [sigla, porExtenso] of [...SIGLAS_DO_ORGAO, ...APELIDOS_DO_ORGAO]) {
            if (sigla.test(palavra)) extenso.push(porExtenso);
        }
        const semE = palavra.match(SIGLA_ESTADUAL_COM_E);
        if (semE) extenso.push(`${semE[1]}${semE[2]}`);
    }
    return extenso.join(' ');
}

/**
 * Tudo em que vale a pena procurar, numa linha só.
 *
 * ⚠ O hífen e o ponto viram espaço: é isso que faz `tj sp` achar `TJ-SP`, e é
 * de longe a forma mais comum de o aluno digitar.
 */
export function textoDaProva(prova) {
    const pedacos = [
        prova?.nome, prova?.cargo, prova?.banca,
        prova?.instituicao, prova?.uf, prova?.tipo_prova,
        extensoDasSiglas(prova?.nome),
    ];
    return normalizar(pedacos.filter(Boolean).join(' ')).replace(/[-/.]/g, ' ');
}

/**
 * As palavrinhas que ligam as outras não são exigidas: "polícia civil DO
 * Maranhão" não pode reprovar a prova por não ter "do" no nome. "Para" fica
 * de fora da lista de propósito: é o estado do Pará.
 */
const PALAVRAS_DE_LIGACAO = new Set(['a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos', 'pra']);

/** O que o aluno digitou, na mesma régua: os estados por nome e as palavras que sobram. */
function lerTermo(termo) {
    let t = ` ${normalizar(termo).replace(/[-/.]/g, ' ').replace(/\s+/g, ' ')} `;
    const estados = [];
    for (const [nome, uf] of UF_POR_NOME) {
        if (!t.includes(` ${nome} `)) continue;
        estados.push(uf);
        t = t.split(` ${nome} `).join(' ');
    }
    const palavras = t.split(' ').filter((p) => p && !PALAVRAS_DE_LIGACAO.has(p));
    return { palavras, estados };
}

/** As palavras que o aluno digitou, já na mesma régua (sem os estados escritos por nome). */
export function palavrasDoTermo(termo) {
    return lerTermo(termo).palavras;
}

/**
 * A partir de quantas letras uma palavra pode casar no MEIO de outra.
 *
 * ⚠⚠ ISTO NASCEU DE UM ERRO MEDIDO em 07/10/2026: procurando `tj sp`, os três
 * primeiros resultados eram TJ-RJ e TJ-PA. O motivo é bobo e invisível: `sp`
 * aparece dentro de "e**sp**ecialidade". Sigla curta casando no meio de palavra
 * enterra a resposta certa, que é pior do que não achar nada, porque a pessoa
 * olha a lista, não vê a prova dela em cima e conclui que não tem.
 *
 * Então: palavra curta (sigla) só casa no COMEÇO de uma palavra; palavra longa
 * continua casando em qualquer posição, que é o que faz `policia` achar
 * `Polícia Civil` e `cao` não precisar virar problema de ninguém.
 */
const LETRAS_PARA_CASAR_NO_MEIO = 4;

/**
 * Palavra que pode ser o estado OU a própria palavra: casa pelo texto ou pelo
 * campo `uf`. "tribunal de justiça minas" dava 0 com 15 provas do TJ-MG, mas
 * "minas" no lugar de estado fazia "engenharia de minas" perder o Perito da PF
 * (uf BR). Revisor, 31/10/2026.
 */
const PALAVRA_OU_ESTADO = { minas: 'mg' };

/** A prova casa com o termo quando TODAS as palavras aparecem nela. */
export function casa(prova, termo) {
    const { palavras, estados } = lerTermo(termo);
    if (palavras.length === 0 && estados.length === 0) return true;
    if (estados.length && !estados.includes(String(prova?.uf ?? '').trim().toLowerCase())) return false;
    const alvo = textoDaProva(prova);
    // O espaço na frente deixa o teste de "começo de palavra" ser um `includes`.
    const comBorda = ` ${alvo}`;
    const uf = String(prova?.uf ?? '').trim().toLowerCase();
    return palavras.every((p) => (p.length >= LETRAS_PARA_CASAR_NO_MEIO
        ? alvo.includes(p)
        : comBorda.includes(` ${p}`)) || (PALAVRA_OU_ESTADO[p] && PALAVRA_OU_ESTADO[p] === uf));
}

/**
 * O catálogo filtrado por texto e por estado.
 *
 * `uf` vazio ou nulo significa "todos os estados"; a comparação é exata, porque
 * UF é código de duas letras e não texto livre.
 */
export function filtrarProvas(provas, termo = '', uf = '') {
    const alvoUf = String(uf ?? '').trim().toUpperCase();
    return (provas ?? []).filter((p) => {
        if (alvoUf && String(p?.uf ?? '').toUpperCase() !== alvoUf) return false;
        return casa(p, termo);
    });
}

import { separarNomeEdital } from './editalNome';
import { formatISOtoBR } from './dateUtils';

/**
 * A chave identifica o concurso, que pode ter vários cargos no catálogo.
 *
 * ⚠ A DATA DA PROVA entra na chave (23/12/2026): sem ela, dois concursos do mesmo
 * órgão viravam um só (Banestes 2026, já feita, e Banestes 2027), e o cargo do
 * edital velho aparecia embaixo da data do novo. É o dia EXATO, sem folga: no
 * catálogo de 23/12 o Banestes tem dois concursos a 28 dias um do outro, e a PCMA
 * um concurso só com provas a 35 dias. Quem separa cargos por dia fica em dois
 * blocos, e por isso a lista escreve a data em cada um.
 */
export function chaveDoConcurso(prova) {
    const { orgao } = separarNomeEdital(prova);
    const uf = String(prova?.uf ?? '').trim().toUpperCase();
    return `${orgao}|${uf}|${String(prova?.data_prova ?? '').slice(0, 10)}`;
}

/**
 * A data da prova em palavras. Prova que já foi diz que já foi: "prova em
 * 26/05/2024" parecia prova marcada (28/12/2026; 160 editais no ar assim).
 * No próprio dia da prova ela ainda vale como marcada.
 */
export function fraseDaDataDaProva(dataProva, hojeISO) {
    const iso = String(dataProva ?? '').slice(0, 10);
    if (!iso) return null;
    return `${iso < hojeISO ? 'a prova foi em' : 'prova em'} ${formatISOtoBR(iso)}`;
}

/**
 * O concurso cujo ÓRGÃO casa com o termo vem antes do que casou só pelo cargo.
 *
 * ⚠ Digitando "rec" (23/12/2026), a Receita Federal vinha depois do Recenseador
 *   do IBGE e do Analista de Recursos Hídricos, que têm prova mais perto. Prova
 *   que já passou continua no fim, mesmo quando é do órgão procurado.
 */
export function orgaoNaFrente(grupos, termo, hojeISO) {
    const peso = (g) => {
        const passou = g.data_prova && String(g.data_prova).slice(0, 10) < hojeISO;
        return (passou ? 2 : 0) + (casa({ nome: g.orgao, uf: g.uf }, termo) ? 0 : 1);
    };
    return [...grupos].sort((a, b) => peso(a) - peso(b));
}

/** Agrupa cargos do mesmo concurso sem mudar a prioridade da busca. */
export function agruparPorConcurso(provas, hojeISO) {
    const grupos = new Map();
    for (const prova of ordenarProvas(provas, hojeISO)) {
        const chave = chaveDoConcurso(prova);
        if (!grupos.has(chave)) {
            const { orgao } = separarNomeEdital(prova);
            grupos.set(chave, {
                chave,
                orgao,
                uf: String(prova?.uf ?? '').trim().toUpperCase(),
                banca: prova?.banca || prova?.instituicao || null,
                data_prova: prova?.data_prova ?? null,
                cargos: [],
            });
        }
        grupos.get(chave).cargos.push(prova);
    }
    return [...grupos.values()];
}

/**
 * Os estados presentes no catálogo, em ordem, com quantos concursos cada um tem.
 *
 * ⚠ Sai do PRÓPRIO catálogo, nunca de uma lista fixa de 27 UFs: estado sem
 * prova nenhuma vira um filtro que só sabe devolver tela vazia.
 */
export function ufsDoCatalogo(provas) {
    const conta = new Map();
    const chaves = new Set();
    for (const p of provas ?? []) {
        const uf = String(p?.uf ?? '').trim().toUpperCase();
        if (!uf) continue;
        const chave = chaveDoConcurso(p);
        if (chaves.has(chave)) continue;
        chaves.add(chave);
        conta.set(uf, (conta.get(uf) ?? 0) + 1);
    }
    return [...conta.entries()]
        .map(([uf, quantas]) => ({ uf, quantas }))
        .sort((a, b) => a.uf.localeCompare(b.uf));
}

const NOMES_DOS_ESTADOS = {
    AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará',
    DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso',
    MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná',
    PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul',
    RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
};

const PREPOSICOES_DO_ESTADO = {
    AC: 'do Acre', AL: 'de Alagoas', AP: 'do Amapá', AM: 'do Amazonas', BA: 'da Bahia', CE: 'do Ceará',
    DF: 'do Distrito Federal', ES: 'do Espírito Santo', GO: 'de Goiás', MA: 'do Maranhão', MT: 'de Mato Grosso',
    MS: 'de Mato Grosso do Sul', MG: 'de Minas Gerais', PA: 'do Pará', PB: 'da Paraíba', PR: 'do Paraná',
    PE: 'de Pernambuco', PI: 'do Piauí', RJ: 'do Rio de Janeiro', RN: 'do Rio Grande do Norte', RS: 'do Rio Grande do Sul',
    RO: 'de Rondônia', RR: 'de Roraima', SC: 'de Santa Catarina', SP: 'de São Paulo', SE: 'de Sergipe', TO: 'do Tocantins',
};

const PREPOSICOES_NO_ESTADO = {
    AC: 'no Acre', AL: 'em Alagoas', AP: 'no Amapá', AM: 'no Amazonas', BA: 'na Bahia', CE: 'no Ceará',
    DF: 'no Distrito Federal', ES: 'no Espírito Santo', GO: 'em Goiás', MA: 'no Maranhão', MT: 'em Mato Grosso',
    MS: 'em Mato Grosso do Sul', MG: 'em Minas Gerais', PA: 'no Pará', PB: 'na Paraíba', PR: 'no Paraná',
    PE: 'em Pernambuco', PI: 'no Piauí', RJ: 'no Rio de Janeiro', RN: 'no Rio Grande do Norte', RS: 'no Rio Grande do Sul',
    RO: 'em Rondônia', RR: 'em Roraima', SC: 'em Santa Catarina', SP: 'em São Paulo', SE: 'em Sergipe', TO: 'no Tocantins',
    BR: 'nos nacionais',
};

export function nomeDoEstado(uf) {
    const sigla = String(uf ?? '').trim().toUpperCase();
    return sigla === 'BR' ? 'Nacionais' : NOMES_DOS_ESTADOS[sigla] || sigla;
}

/** A preposição do estado é escrita à mão porque a língua não cabe numa regra de letra final. */
export function noEstado(uf) {
    const sigla = String(uf ?? '').trim().toUpperCase();
    return PREPOSICOES_NO_ESTADO[sigla] || `em ${nomeDoEstado(sigla)}`;
}

export function orgaoPorExtenso(prova) {
    const { orgao } = separarNomeEdital(prova);
    const sigla = normalizar(orgao).replace(/[-/.]/g, ' ').replace(/\s+/g, '');
    const partesDaSigla = normalizar(orgao).split(/[\s\-/.]+/).filter(Boolean);
    let porExtenso = null;
    for (const [padrao, nome] of SIGLAS_DO_ORGAO) {
        if (padrao.test(sigla) || partesDaSigla.some((parte) => padrao.test(parte))) {
            porExtenso = nome
                .split(' ')
                .map((palavra) => ['da', 'de', 'do', 'dos', 'das'].includes(palavra)
                    ? palavra
                    : `${palavra.charAt(0).toUpperCase()}${palavra.slice(1)}`)
                .join(' ');
            break;
        }
    }
    if (!porExtenso) return null;
    const estadual = /^(pc|pm|cbm|tj|tce|dpe|mp|sefaz)/.test(sigla)
        || partesDaSigla.some((parte) => /^(pc|pm|cbm|tj|tce|dpe|mp|sefaz)/.test(parte));
    const uf = String(prova?.uf ?? '').trim().toUpperCase();
    return estadual && uf && uf !== 'BR' && PREPOSICOES_DO_ESTADO[uf]
        ? `${porExtenso} ${PREPOSICOES_DO_ESTADO[uf]}`
        : porExtenso;
}

/**
 * A ordem em que as provas aparecem na lista.
 *
 * ⚠ PROVA MAIS PRÓXIMA PRIMEIRO, e isso não é detalhe: quem procura uma prova
 * está contando os dias para ela. Prova sem data, e prova que já passou, vão
 * para o fim, em ordem alfabética entre si.
 */
export function ordenarProvas(provas, hojeISO) {
    const hoje = hojeISO || new Date().toISOString().slice(0, 10);
    const peso = (p) => {
        const d = p?.data_prova;
        if (!d) return 2;
        return String(d) >= hoje ? 0 : 1;
    };
    return [...(provas ?? [])].sort((a, b) => {
        const pa = peso(a); const pb = peso(b);
        if (pa !== pb) return pa - pb;
        if (pa === 0) return String(a.data_prova).localeCompare(String(b.data_prova));
        return String(a?.nome ?? '').localeCompare(String(b?.nome ?? ''), 'pt-BR');
    });
}
