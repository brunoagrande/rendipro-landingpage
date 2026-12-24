// ⚠ CÓPIA de `Rendipro/src/lib/editalNome.js`, feita por scripts/gerar-provas.mjs. Não edite aqui.
/**
 * Separa o nome de um edital em órgão e cargo.
 *
 * ⚠️ POR QUE ISTO EXISTE. A regra da casa é UM EDITAL POR CARGO E POR FASE:
 * dois cargos do mesmo concurso são dois editais, porque são estudantes
 * diferentes. O efeito colateral é que o nome carrega as duas informações
 * grudadas, e numa lista com dezenas de linhas os dois viram a mesma coisa:
 *
 *   Banco do Brasil — Escriturário, Agente de Tecnologia
 *   Banco do Brasil — Escriturário, Agente Comercial
 *
 * Truncado na largura da coluna, o leitor vê "Banco do Brasil — Escriturári…"
 * duas vezes e não sabe qual é qual. Separar resolve: o órgão fica no título e
 * o cargo ganha espaço próprio.
 *
 * A coluna `tbedital.cargo` é a fonte. Quando ela está vazia (edital criado
 * por aluno, vestibular, legado), o nome volta inteiro e o cargo é `null` —
 * nada é adivinhado a partir do texto.
 */

/**
 * @param {{nome?: string, cargo?: string|null}} edital
 * @returns {{orgao: string, cargo: string|null}}
 */
export function separarNomeEdital(edital) {
    const nome = (edital?.nome || '').trim();
    const cargo = (edital?.cargo || '').trim();

    if (!cargo) return { orgao: nome, cargo: null };

    // O sufixo só é removido quando o nome REALMENTE termina nele. Se alguém
    // editar o cargo à mão e ele deixar de casar, o nome fica inteiro em vez
    // de sair cortado no lugar errado.
    const sufixo = `— ${cargo}`;
    if (nome.endsWith(sufixo)) {
        const orgao = nome.slice(0, -sufixo.length).trim();
        if (orgao) return { orgao, cargo };
    }

    // O catálogo novo usa "PCMA: Delegado de Polícia Civil". Só separa o
    // primeiro ": " quando o trecho seguinte é exatamente o cargo informado.
    const separador = nome.indexOf(': ');
    if (separador !== -1) {
        const orgao = nome.slice(0, separador).trim();
        const cargoNoNome = nome.slice(separador + 2).trim();
        const igual = (a) => cargoNoNome.localeCompare(a, 'pt-BR', { sensitivity: 'accent' }) === 0;
        if (orgao && igual(cargo)) return { orgao, cargo };
        // "Oficial (...) (edital de 2026)" no cargo e sem o ano no nome (PMERJ): sem
        // isto o nome inteiro virava órgão, e o cargo aparecia duas vezes na lista.
        const semOAno = cargo.replace(/\s*\(edital de \d{4}\)$/i, '');
        if (orgao && igual(semOAno)) return { orgao, cargo: semOAno };
    }

    return { orgao: nome, cargo };
}

/**
 * Rótulo da UF do concurso, para a linha de metadados do edital.
 *
 * `tbedital.uf` só é preenchida nos editais do CATÁLOGO do RendiPro (regra do
 * fundador, 27/09/2026: edital criado por aluno nunca é tocado). Edital de
 * aluno chega com `uf` nula e aqui volta `null`, ou seja, a tela não mostra
 * nada no lugar da UF; nunca se adivinha a UF pelo nome.
 *
 * 'BR' é concurso nacional/federal (PRF, INSS, OAB, ENEM) e aparece como
 * "Nacional"; as demais aparecem como a sigla ("MA").
 *
 * @param {{uf?: string|null}} edital
 * @returns {string|null}
 */
export function rotuloUfEdital(edital) {
    const uf = (edital?.uf || '').trim().toUpperCase();
    if (!uf) return null;
    return uf === 'BR' ? 'Nacional' : uf;
}

/**
 * Texto único para busca: nome, cargo, banca e UF no mesmo saco.
 *
 * Quem procura "agente comercial" não deveria depender de o cargo estar
 * escrito dentro do nome.
 *
 * @param {{nome?: string, cargo?: string|null, banca?: string|null, uf?: string|null}} edital
 * @returns {string}
 */
export function textoBuscavelDoEdital(edital) {
    return [edital?.nome, edital?.cargo, edital?.banca, rotuloUfEdital(edital)]
        .filter(Boolean)
        .join(' ');
}
