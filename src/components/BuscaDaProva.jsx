import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronRight, Search, X } from 'lucide-react'
import { useInfluencer } from '../contexts/InfluencerContext'
import { separarNomeEdital } from '../lib/busca/editalNome'
import { trackProvaBuscada, trackRegisterCta } from '../lib/tracking'

/**
 * "Qual é a sua prova?", no topo da página (23/12/2026, aprovado pelo fundador).
 *
 * A lista vem de `src/data/provas.json`, gerada por `scripts/gerar-provas.mjs`, e
 * só é baixada depois que a página carregou ou quando a pessoa toca no campo.
 * As regras da busca são as do app (`src/lib/busca`, copiadas pelo mesmo script).
 *
 * A prova escolhida fica no `InfluencerContext` e entra em TODOS os botões de
 * cadastro da página: quem escolhe aqui e assina lá embaixo leva a prova junto.
 */

const APP = 'https://app.rendipro.com.br'
const TODAS_AS_PROVAS = `${APP}/editais/por-area`
const EXEMPLOS = ['Receita Federal', 'SEDUC-SP', 'CETESB']
const CONCURSOS_NA_TELA = 3
const CARGOS_NA_TELA = 3
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const hojeBR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const dataBR = (d) => d.slice(0, 10).split('-').reverse().join('/')
// Datas são DIAS ('AAAA-MM-DD'): os dois lados em UTC, para a conta dar dias inteiros.
const diasAte = (d, hoje) => Math.round((Date.parse(d.slice(0, 10)) - Date.parse(hoje)) / 86400000)
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

let carga = null
function carregarBusca() {
    carga ??= Promise.all([import('../data/provas.json'), import('../lib/busca/buscaDeProvas')])
        .then(([lista, regras]) => ({ provas: lista.default, ...regras }))
        // Falhou (rede): a próxima tentativa baixa de novo.
        .catch((e) => { carga = null; throw e })
    return carga
}

function fraseDaProva(d, hoje) {
    if (!d) return 'sem data de prova marcada'
    return d.slice(0, 10) < hoje ? `a prova foi em ${dataBR(d)}` : `prova em ${dataBR(d)}`
}

function fraseDaInscricao(prova, hoje) {
    const fim = prova.data_inscricao_fim?.slice(0, 10)
    const inicio = prova.data_inscricao_inicio?.slice(0, 10)
    if (!fim || (prova.data_prova && prova.data_prova.slice(0, 10) < hoje)) return null
    if (fim < hoje) return 'Inscrição encerrada'
    if (inicio && inicio > hoje) return `Inscrição abre em ${dataBR(inicio).slice(0, 5)}`
    return fim === hoje ? 'Inscrição termina hoje' : `Inscrição aberta até ${dataBR(fim).slice(0, 5)}`
}

function Folhinha({ data }) {
    const [ano, mes, dia] = data.slice(0, 10).split('-')
    return (
        <div aria-hidden="true" className="w-14 shrink-0 overflow-hidden rounded-xl bg-surface-100 pb-1.5 text-center leading-none text-surface-900">
            <span className="block bg-primary-800 py-1 text-[11px] font-bold uppercase tracking-wide text-white">{MESES[Number(mes) - 1]}</span>
            <span className="mt-1.5 block font-mono text-[23px] font-bold tracking-tight">{dia}</span>
            <span className="mt-1 block font-mono text-[11px] font-semibold text-surface-600">{ano}</span>
        </div>
    )
}

const LINK = 'inline-flex min-h-[44px] items-center gap-2 font-semibold text-primary-400 underline underline-offset-4 hover:text-primary-300'
const BOTAO = 'inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-primary-500 px-5 py-3 text-center text-body font-extrabold text-surface-950 transition hover:bg-primary-400'

/** `aoMudarModo('buscando' | 'achou' | null)`: no celular o topo abre espaço para a resposta. */
export function BuscaDaProva({ aoMudarModo }) {
    const { getCheckoutUrl, provaEscolhida, escolherProva } = useInfluencer()
    const [termo, setTermo] = useState('')
    const [busca, setBusca] = useState(null)
    const [falhou, setFalhou] = useState(false)
    const [quantos, setQuantos] = useState(CONCURSOS_NA_TELA)
    const [abertos, setAbertos] = useState([])
    const campo = useRef(null)
    const cartao = useRef(null)
    const hoje = hojeBR()

    const pedirLista = () => {
        setFalhou(false)
        carregarBusca().then(setBusca, () => setFalhou(true))
    }

    // A lista desce quando o navegador fica livre, sem disputar com o topo da página.
    useEffect(() => {
        const baixar = () => carregarBusca().then(setBusca, () => {})
        if ('requestIdleCallback' in window) {
            const id = window.requestIdleCallback(baixar, { timeout: 6000 })
            return () => window.cancelIdleCallback(id)
        }
        const id = setTimeout(baixar, 3000)
        return () => clearTimeout(id)
    }, [])

    const buscando = !provaEscolhida && termo.trim().length > 1
    const grupos = buscando && busca ? busca.orgaoNaFrente(busca.agruparPorConcurso(busca.filtrarProvas(busca.provas, termo), hoje), termo, hoje) : []
    const naoAchou = buscando && Boolean(busca) && grupos.length === 0
    const modo = provaEscolhida ? 'achou' : buscando ? 'buscando' : null

    useEffect(() => {
        aoMudarModo?.(modo)
        // A barra fixa do celular sai da frente enquanto a pessoa procura.
        if (modo === 'buscando') document.body.dataset.buscaDaProva = 'aberta'
        else delete document.body.dataset.buscaDaProva
        window.dispatchEvent(new Event('rendipro:busca-da-prova'))
        return () => { delete document.body.dataset.buscaDaProva }
    }, [modo, aoMudarModo])

    // Conta quem não achou, uma vez por busca e sem mandar o que foi digitado.
    useEffect(() => {
        if (!naoAchou) return undefined
        const id = setTimeout(() => trackProvaBuscada({ resultado: 'nao_achou' }), 1500)
        return () => clearTimeout(id)
    }, [naoAchou])

    const mudarTermo = (texto) => {
        setTermo(texto)
        setQuantos(CONCURSOS_NA_TELA)
        setAbertos([])
        if (!busca) pedirLista()
    }

    const escolher = (prova) => {
        escolherProva(prova)
        trackProvaBuscada({ resultado: 'achou', slug: prova.slug })
        requestAnimationFrame(() => cartao.current?.focus({ preventScroll: true }))
        if (window.matchMedia('(max-width: 767px)').matches) window.scrollTo(0, 0)
    }

    const procurarOutra = () => {
        escolherProva(null)
        mudarTermo('')
        requestAnimationFrame(() => campo.current?.focus())
    }

    if (provaEscolhida) {
        const p = provaEscolhida
        const { orgao, cargo } = separarNomeEdital(p)
        const dias = p.data_prova ? diasAte(p.data_prova, hoje) : null
        const inscricao = fraseDaInscricao(p, hoje)
        return (
            <div ref={cartao} tabIndex={-1} className="rounded-[20px] border border-primary-700 bg-surface-900 p-4 outline-none" data-testid="prova-achada">
                <p className="font-bold text-primary-400">Está aqui.</p>
                <div className="mt-3 flex items-center gap-3.5">
                    {p.data_prova && <Folhinha data={p.data_prova} />}
                    <div className="min-w-0">
                        <strong className="block text-body-lg leading-snug text-white">{cargo ?? orgao}</strong>
                        <span className="mt-0.5 block text-body-sm text-white/70">{[cargo && orgao, p.banca].filter(Boolean).join(' · ')}</span>
                    </div>
                </div>
                <ul className="mt-4 space-y-2.5 text-body-sm text-white/80">
                    <Fato>
                        {dias === null && 'Sem data de prova marcada'}
                        {dias !== null && dias < 0 && <>A prova deste edital foi em <b className="text-white">{dataBR(p.data_prova)}</b></>}
                        {dias === 0 && 'A prova é hoje'}
                        {dias > 0 && <>Prova em <b className="text-white">{dataBR(p.data_prova)}</b>, {dias === 1 ? 'falta 1 dia' : `faltam ${dias} dias`}</>}
                    </Fato>
                    {inscricao && <Fato>{inscricao}</Fato>}
                    {p.total_topicos > 0 && (
                        <Fato>O edital já está dividido em <b className="text-white">{plural(p.total_materias, 'matéria', 'matérias')}</b> e <b className="text-white">{plural(p.total_topicos, 'tópico', 'tópicos')}</b></Fato>
                    )}
                </ul>
                <a
                    href={getCheckoutUrl(`${APP}/register?plano=starter-anual&utm_content=hero`)}
                    onClick={() => trackRegisterCta({ buttonText: 'Montar meu plano para esta prova', location: 'hero', plan: 'starter-anual' })}
                    className={`mt-5 ${BOTAO}`}
                >
                    Montar meu plano para esta prova
                </a>
                <div className="mt-2 flex flex-wrap justify-between gap-x-4">
                    <a href={getCheckoutUrl(`${APP}/editais/${p.slug}`)} className={LINK}>Ver o edital</a>
                    <button type="button" onClick={procurarOutra} className={LINK}>Procurar outra</button>
                </div>
            </div>
        )
    }

    return (
        <div>
            <label htmlFor="busca-da-prova" className="mb-2 block text-body-lg font-bold text-white">Qual é a sua prova?</label>
            <div className="flex h-[60px] items-center gap-2.5 rounded-2xl bg-white pl-4 pr-2 text-surface-900 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.7)] focus-within:ring-[3px] focus-within:ring-primary-400">
                <Search size={22} aria-hidden="true" className="shrink-0 text-surface-600" />
                <input
                    ref={campo}
                    id="busca-da-prova"
                    type="text"
                    autoComplete="off"
                    enterKeyHint="search"
                    placeholder="Ex.: Receita Federal, TRT, IBGE"
                    value={termo}
                    onFocus={() => { if (!busca) pedirLista() }}
                    onChange={(e) => mudarTermo(e.target.value)}
                    className="h-full min-w-0 flex-1 bg-transparent text-[17px] font-medium outline-none placeholder:font-normal placeholder:text-surface-500"
                />
                {termo && (
                    <button type="button" aria-label="Limpar" onClick={() => { mudarTermo(''); campo.current?.focus() }} className="grid h-11 w-11 place-items-center text-surface-600">
                        <X size={20} />
                    </button>
                )}
            </div>

            <p className="sr-only" role="status">
                {buscando && busca && !naoAchou && plural(grupos.length, 'concurso encontrado', 'concursos encontrados')}
            </p>

            {!buscando && (
                <>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {EXEMPLOS.map((e) => (
                            <button key={e} type="button" onClick={() => mudarTermo(e)} className="min-h-[44px] rounded-full border border-surface-500 px-4 text-body-sm font-semibold text-white transition hover:bg-white/10">{e}</button>
                        ))}
                    </div>
                    <a href={getCheckoutUrl(TODAS_AS_PROVAS)} className={`mt-1 ${LINK}`}>Ver todas as provas <ArrowRight size={18} aria-hidden="true" /></a>
                </>
            )}

            {buscando && !busca && !falhou && <p role="status" className="mt-4 text-body text-white/70">Procurando...</p>}

            {buscando && !busca && falhou && (
                <div role="alert" className="mt-3 rounded-[20px] border border-white/15 bg-surface-900 p-4">
                    <p className="text-body text-white/80">Não consegui abrir a lista agora.</p>
                    <div className="mt-1 flex flex-wrap gap-x-5">
                        <button type="button" onClick={pedirLista} className={LINK}>Tentar de novo</button>
                        <a href={getCheckoutUrl(TODAS_AS_PROVAS)} className={LINK}>Ver todas as provas</a>
                    </div>
                </div>
            )}

            {grupos.length > 0 && (
                <div className="mt-2.5 overflow-hidden rounded-2xl border border-white/10 bg-surface-900" data-testid="resultados">
                    {grupos.slice(0, quantos).map((g) => {
                        const todos = abertos.includes(g.chave)
                        return (
                            <div key={g.chave} className="border-white/10 [&+&]:border-t">
                                <h2 className="px-4 pt-3.5 text-body font-bold leading-snug text-white">{g.orgao}</h2>
                                <p className="px-4 pb-2 text-[13px] leading-snug text-white/65">{[g.banca, fraseDaProva(g.data_prova, hoje)].filter(Boolean).join(' · ')}</p>
                                {g.cargos.length > 1 && <p className="border-t border-white/10 px-4 py-2 text-[13px] font-semibold text-white/80">Qual é o seu cargo?</p>}
                                {(todos ? g.cargos : g.cargos.slice(0, CARGOS_NA_TELA)).map((c) => (
                                    <button key={c.id_edital} type="button" onClick={() => escolher(c)} className="flex min-h-[56px] w-full items-center justify-between gap-3 border-t border-white/10 px-4 py-2 text-left transition hover:bg-white/5">
                                        <span className="min-w-0">
                                            <span className="block text-[15px] font-semibold leading-snug text-white">{c.cargo ?? c.nome}</span>
                                            <span className="block text-[13px] text-white/65">{plural(c.total_materias ?? 0, 'matéria', 'matérias')} · {plural(c.total_topicos ?? 0, 'tópico', 'tópicos')}</span>
                                        </span>
                                        <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-primary-400" />
                                    </button>
                                ))}
                                {!todos && g.cargos.length > CARGOS_NA_TELA && (
                                    <button type="button" onClick={() => setAbertos((a) => [...a, g.chave])} className="min-h-[48px] w-full border-t border-white/10 px-4 text-body-sm font-semibold text-primary-400">Ver os {g.cargos.length} cargos</button>
                                )}
                            </div>
                        )
                    })}
                    {grupos.length > quantos && (
                        <button type="button" onClick={() => setQuantos((n) => n + 6)} className="min-h-[48px] w-full border-t border-white/10 px-4 text-body-sm font-semibold text-primary-400">
                            Mostrar mais ({grupos.length - quantos})
                        </button>
                    )}
                </div>
            )}

            {naoAchou && (
                <div className="mt-3 rounded-[20px] border border-white/15 bg-surface-900 p-4" data-testid="nao-achou">
                    <strong className="text-body-lg text-white">Essa ainda não está na lista.</strong>
                    <p className="mt-2 text-body text-white/75">Se você tem o PDF do edital, dá para montar o plano por ele. Você cria a conta, assina, manda o arquivo e confere matéria por matéria antes de começar.</p>
                    <a
                        href={getCheckoutUrl(`${APP}/register?plano=starter-anual&utm_content=hero_pdf&edital=pdf`)}
                        onClick={(e) => {
                            // A hora do toque: esta escolha vale sobre uma prova escolhida antes.
                            const url = new URL(e.currentTarget.href)
                            url.searchParams.set('edital_em', String(Date.now()))
                            e.currentTarget.href = url.toString()
                            trackRegisterCta({ buttonText: 'Montar com o meu PDF', location: 'hero_pdf', plan: 'starter-anual' })
                        }}
                        className={`mt-4 ${BOTAO}`}
                    >
                        Montar com o meu PDF <ArrowRight size={18} aria-hidden="true" />
                    </a>
                    <p className="mt-3.5 text-body-sm text-white/70">Não tem o PDF? Escreva para <a href="mailto:contato@rendipro.com.br" className="font-semibold text-white underline underline-offset-2">contato@rendipro.com.br</a> e diga qual é a prova.</p>
                </div>
            )}
        </div>
    )
}

function Fato({ children }) {
    return (
        <li className="flex items-start gap-2.5">
            <Check size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-primary-400" />
            <span>{children}</span>
        </li>
    )
}
