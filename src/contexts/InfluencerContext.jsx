import { createContext, useContext, useState, useEffect } from 'react'
import { slugDoParceiroNaUrl, buscarDescontoDoParceiro } from '../lib/descontoDoParceiro'
import { BLACK_FRIDAY_SLUG, blackFridayInicial, blackFridayPadraoNestaVisita } from '../data/black-friday'

const InfluencerContext = createContext()

// Black Friday (21/11/2026): a visita sem cupom e sem outro parceiro, e a que vem pelo link da BF, já nascem com a
// oferta (sem esperar a rede). A ficha é conferida logo depois, no efeito abaixo.
const bfPadrao = () =>
    typeof window !== 'undefined' && blackFridayPadraoNestaVisita(window.location.search, window.location.pathname)
const bfInicial = () =>
    typeof window !== 'undefined' ? blackFridayInicial(window.location.search, window.location.pathname) : null

export function InfluencerProvider({ children }) {
    const [influencerData, setInfluencerData] = useState(bfInicial)
    const [isLoadingInfluencer, setIsLoadingInfluencer] = useState(() => !bfInicial())
    const [isInvalidOrExpired, setIsInvalidOrExpired] = useState(false)
    // A prova escolhida na busca do topo, com a hora do toque: o app fica com a última escolha.
    const [provaEscolhida, setProvaEscolhida] = useState(null)
    const escolherProva = (prova) => setProvaEscolhida(prova ? { ...prova, em: Date.now() } : null)

    useEffect(() => {
        async function fetchInfluencer() {
            try {
                // Capturar o slug da URL (?ref=slug)
                const urlParams = new URLSearchParams(window.location.search)
                let slug = urlParams.get('ref')

                // Ou pela rota (/i/slug) caso necessário
                if (!slug && window.location.pathname.startsWith('/i/')) {
                    const parts = window.location.pathname.split('/')
                    if (parts.length >= 3) {
                        slug = decodeURIComponent(parts[2])
                    }
                }

                if (!slug) {
                    // Link de parceiro (`rendipro.com.br/<nome>`, ex.: Black Friday): o preço com desconto da ficha.
                    // Ficha sem desconto, vencida ou inexistente = preço cheio, sem o aviso de cupom inválido.
                    const slugParceiro = slugDoParceiroNaUrl(window.location.search)
                    if (slugParceiro) {
                        const ficha = await buscarDescontoDoParceiro(slugParceiro)
                        // Pelo link da BF a oferta já estava na tela: ficha desligada = volta ao preço cheio.
                        setInfluencerData(ficha || null)
                    } else if (bfPadrao()) {
                        // A BF já está na tela; confere a ficha. Desligada ou vencida = volta ao preço cheio.
                        const ficha = await buscarDescontoDoParceiro(BLACK_FRIDAY_SLUG)
                        setInfluencerData(ficha ? { ...ficha, padrao: true } : null)
                    }
                    setIsLoadingInfluencer(false)
                    return
                }

                // Import dinâmico: o cliente Supabase (~167KB) só é baixado
                // quando o visitante chega via link de influenciador. Em 99%
                // das visitas (tráfego direto/orgânico) esse custo é zero.
                const { supabase } = await import('../lib/supabase')

                const { data, error } = await supabase
                    .from('tbcupons')
                    .select('desconto_porcentagem, desconto_valor_fixo, nome_influencer, data_expiracao, slug')
                    .eq('slug', slug)
                    .eq('tipo', 'influencer')
                    .eq('ativo', true)
                    .single()

                if (error) {
                    if (error.code === 'PGRST116') {
                        setIsInvalidOrExpired(true) // Not found
                    } else {
                        throw error
                    }
                } else if (data) {
                    // Validar se não está expirado
                    const dataExpiracao = new Date(data.data_expiracao)
                    if (dataExpiracao > new Date()) {
                        setInfluencerData(data)
                    } else {
                        setIsInvalidOrExpired(true) // Expired
                    }
                }
            } catch (err) {
                console.error('Erro ao buscar cupom:', err.message)
                // Se der erro de query, também consideramos inválido
                setIsInvalidOrExpired(true)
            } finally {
                setIsLoadingInfluencer(false)
            }
        }

        fetchInfluencer()
    }, [])

    const dismissInvalidModal = () => {
        setIsInvalidOrExpired(false)
        // Remove from URL without reloading
        const urlParams = new URLSearchParams(window.location.search)
        urlParams.delete('ref')
        const newUrl = window.location.pathname + (urlParams.toString() ? `?${urlParams.toString()}` : '') + window.location.hash
        window.history.replaceState({}, '', newUrl)
    }

    const applyDiscount = (originalPriceCents) => {
        if (!influencerData) return originalPriceCents

        let newPrice = originalPriceCents

        // Priorizar a porcentagem se ambos vierem (ou você pode ajustar a regra de negócio)
        if (influencerData.desconto_porcentagem > 0) {
            newPrice = originalPriceCents * (1 - (influencerData.desconto_porcentagem / 100))
        } else if (influencerData.desconto_valor_fixo > 0) {
            // Assumiremos que desconto_valor_fixo está em REAIS, então precisamos converter para centavos
            const descontoCentavos = Math.round(influencerData.desconto_valor_fixo * 100)
            newPrice = Math.max(0, originalPriceCents - descontoCentavos)
        }

        return Math.round(newPrice)
    }

    const getCheckoutUrl = (baseUrl) => {
        // Parâmetros de atribuição que devem ser propagados ao checkout para
        // que o Meta/Google consigam fechar o loop de conversão. Sem isso, a
        // verba paga é gasta às cegas — o anúncio que trouxe a venda fica órfão.
        const TRACKING_PARAMS = [
            'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
            'fbclid', 'gclid', 'gad_source', 'gbraid', 'wbraid', 'msclkid', 'ttclid',
        ]

        try {
            const url = new URL(baseUrl)

            // A posição do botão (hero, faq, sticky...) NÃO é utm_content: se
            // fosse, ela sobrescrevia o utm_content do anúncio e o GA4 perdia
            // qual criativo trouxe o cadastro (bug vivo até 21/09/2026). Vai em
            // rp_cta; os UTMs da campanha vencem sempre.
            if (url.searchParams.has('utm_content') && !url.searchParams.has('utm_source')) {
                url.searchParams.set('rp_cta', url.searchParams.get('utm_content'))
                url.searchParams.delete('utm_content')
            }

            // Todo botão de cadastro da página leva a prova escolhida no topo.
            if (provaEscolhida && url.pathname === '/register' && !url.searchParams.has('edital')) {
                url.searchParams.set('edital', provaEscolhida.id_edital)
                url.searchParams.set('edital_em', String(provaEscolhida.em))
            }

            if (typeof window !== 'undefined') {
                const currentParams = new URLSearchParams(window.location.search)
                let sessionUtms = {}
                try { sessionUtms = JSON.parse(sessionStorage.getItem('rp_utm_v1') || '{}') } catch (_) {}
                TRACKING_PARAMS.forEach((param) => {
                    const value = currentParams.get(param) || sessionUtms[param]
                    if (value) url.searchParams.set(param, value)
                })

                // Fallback: fbclid pode ter sumido da URL se o usuário navegou
                // pela landing antes de clicar no CTA. Recupera do localStorage
                // onde foi salvo no carregamento inicial (index.html).
                if (!url.searchParams.has('fbclid')) {
                    try {
                        const raw = localStorage.getItem('rp_landing_fbclid')
                        if (raw) {
                            const parsed = JSON.parse(raw)
                            if (parsed.expiresAt && Date.now() < parsed.expiresAt) {
                                url.searchParams.append('fbclid', parsed.value)
                            } else {
                                localStorage.removeItem('rp_landing_fbclid')
                            }
                        }
                    } catch (_) {}
                }

                // _fbp: cookie criado pelo Pixel. O app repassa ao CAPI server-side
                // para melhorar a qualidade de correspondência da atribuição.
                try {
                    const match = document.cookie.match(/(?:^|;\s*)_fbp=([^;]+)/)
                    if (match && !url.searchParams.has('_fbp')) {
                        url.searchParams.append('_fbp', match[1])
                    }
                } catch (_) {}
            }

            // ⚠ BF padrão (sem link na URL): o app acha o desconto pelo `rp_link`, e as utm da visita ficam intactas.
            if (influencerData?.padrao && influencerData.slug) {
                url.searchParams.set('rp_link', influencerData.slug)
            }

            // ⚠ Link de parceiro: o app acha o desconto pelos utm acima. `influencerSlug` é o cupom antigo e não vai.
            if (influencerData?.slug && influencerData.origem !== 'parceiro') {
                url.searchParams.append('influencerSlug', influencerData.slug)
            }

            return url.toString()
        } catch (e) {
            // Fallback para URLs malformadas (caso raríssimo)
            if (!influencerData?.slug || influencerData.origem === 'parceiro') return baseUrl
            const separator = baseUrl.includes('?') ? '&' : '?'
            return `${baseUrl}${separator}influencerSlug=${influencerData.slug}`
        }
    }

    return (
        <InfluencerContext.Provider value={{
            influencerData,
            isLoadingInfluencer,
            isInvalidOrExpired,
            dismissInvalidModal,
            applyDiscount,
            getCheckoutUrl,
            provaEscolhida,
            escolherProva
        }}>
            {children}
        </InfluencerContext.Provider>
    )
}

export function useInfluencer() {
    return useContext(InfluencerContext)
}
