/**
 * Desconto do link de parceiro na landing (Black Friday, 21/11/2026).
 *
 * ⚠ Por quê: `rendipro.com.br/<nome>` chega aqui como `?utm_source=parceiro&utm_campaign=<nome>` (vercel.json).
 *   O app aplica o desconto da ficha no checkout, mas a landing só conhecia o `?ref=` antigo e mostrava o preço
 *   cheio (R$ 9,90) para quem clicou num anúncio de 40%. Agora a landing lê a MESMA ficha pública
 *   (`v_cupons_publico`, a visão que o contador de cliques já usa) e mostra o preço com desconto.
 *
 * ⚠ Quem cobra é o servidor (`_shared/resumoCobranca.ts` no app). A conta da landing (`obterOfertaLanding`) dá os
 *   mesmos números: 12 x round(mensalidade x (100 - %) / 100) no cartão e round((ano - 1 mensalidade) x (100 - %) / 100)
 *   no Pix. Se divergirem, o servidor manda.
 *
 * ⚠ Nunca derruba a página: qualquer falha = preço cheio, sem aviso de erro (o desconto continua valendo no app).
 * ⚠ Só mostra desconto da ficha que vale no ANUAL (`planos_elegiveis`): o mensal nunca leva o desconto do link.
 */

const URL_API = import.meta.env.VITE_SUPABASE_URL
const CHAVE_PUBLICA = import.meta.env.VITE_SUPABASE_ANON_KEY

/** Nome do parceiro na URL (só com utm_source=parceiro), ou null. */
export function slugDoParceiroNaUrl(search) {
    try {
        const p = new URLSearchParams(search)
        if (p.get('utm_source') !== 'parceiro') return null
        const nome = (p.get('utm_campaign') || '').trim()
        return /^[a-zA-Z0-9-]{1,60}$/.test(nome) ? nome : null
    } catch {
        return null
    }
}

/** Dia (AAAA-MM-DD) de uma data no horário de Brasília. */
function diaEmBrasilia(data) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(data)
}

/**
 * A ficha só vira desconto na landing se está ativa, no prazo, com % e valendo no anual.
 * ⚠ 02/12/2026: o prazo é por DIA em Brasília, igual ao checkout (`parceiro_link_valendo`): a data da ficha quer dizer
 *   "desligado a partir das 00h desse dia". O admin grava 23:59:59 do dia; comparando a hora exata, a landing mostrava
 *   o desconto e "até <o dia>" no dia inteiro em que o checkout já dizia "o link não está mais valendo".
 */
export function fichaValeNaLanding(ficha, agora = new Date()) {
    if (!ficha || ficha.ativo !== true) return false
    if (ficha.tipo !== 'influencer') return false
    const pct = Number(ficha.desconto_porcentagem)
    if (!Number.isInteger(pct) || pct < 1 || pct > 99) return false
    if (!ficha.data_expiracao) return false
    const fim = new Date(ficha.data_expiracao)
    if (Number.isNaN(fim.getTime()) || !(diaEmBrasilia(agora) < diaEmBrasilia(fim))) return false
    const planos = String(ficha.planos_elegiveis ?? '').toLowerCase()
    if (planos && !planos.split(/[,\s]+/).includes('anual')) return false
    return true
}

/** Último dia em que o desconto vale, no horário de Brasília ("30/11"): o dia ANTES do dia da ficha (ver acima). */
export function ultimoDiaDoDesconto(dataExpiracao) {
    try {
        const [ano, mes, dia] = diaEmBrasilia(new Date(dataExpiracao)).split('-').map(Number)
        const ultimo = new Date(Date.UTC(ano, mes - 1, dia - 1, 12))
        return `${String(ultimo.getUTCDate()).padStart(2, '0')}/${String(ultimo.getUTCMonth() + 1).padStart(2, '0')}`
    } catch {
        return null
    }
}

export async function buscarDescontoDoParceiro(slug) {
    if (!slug || !URL_API || !CHAVE_PUBLICA) return null
    try {
        // ⚠ 02/12/2026: `frase_landing` só existe na visão depois da migration 20261202170000 do app. Publicar a landing
        //   ANTES dela faz a consulta falhar e a landing cair no preço cheio (o desconto segue valendo no app).
        const campos = 'slug,nome_influencer,desconto_porcentagem,data_expiracao,planos_elegiveis,ativo,tipo,frase_landing'
        const url = `${URL_API}/rest/v1/v_cupons_publico?select=${campos}&tipo=eq.influencer&slug=eq.${encodeURIComponent(slug)}&limit=1`
        const resp = await fetch(url, {
            headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${CHAVE_PUBLICA}` },
        })
        if (!resp.ok) return null
        const linhas = await resp.json()
        const ficha = linhas?.[0]
        if (!fichaValeNaLanding(ficha)) return null
        return {
            slug: ficha.slug,
            nome_influencer: ficha.nome_influencer,
            // Frase da faixa escrita na ficha (vazio = o nome). Ver TopBanner.
            frase: typeof ficha.frase_landing === 'string' && ficha.frase_landing.trim() ? ficha.frase_landing.trim() : null,
            desconto_porcentagem: Number(ficha.desconto_porcentagem),
            desconto_valor_fixo: null,
            data_expiracao: ficha.data_expiracao,
            ultimoDia: ultimoDiaDoDesconto(ficha.data_expiracao),
            // O app acha o link pelos utm (getLinksParceiro). NUNCA mandar `influencerSlug` (é o cupom antigo).
            origem: 'parceiro',
        }
    } catch {
        return null
    }
}
