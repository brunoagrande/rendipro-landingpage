/**
 * Tracking helpers — GA4 + Meta Pixel.
 *
 * Eventos disparados:
 *  - cta_click (GA4): button_text + location + utm_*
 *  - section_view (GA4): section_name quando 50% da seção entra no viewport
 *  - scroll_milestone (GA4): percent (25 | 50 | 75 | 100)
 *  - faq_open (GA4): question_index + question (primeiros 80 chars)
 *  - pricing_toggle (GA4): period (mensal | anual)
 *  - CTARegisterClick (Meta Pixel, evento CUSTOMIZADO): value + currency +
 *    content_ids + content_name + content_type + num_items, com eventID UUID v4.
 *
 * ⚠️ POR QUE NÃO É `InitiateCheckout`.
 *
 * Até 24/09/2026 todo clique em CTA desta landing disparava `InitiateCheckout`,
 * que para a Meta é evento de FUNDO de funil: alguém que escolheu plano e foi
 * pagar. O painel mostrou 33 "finalizações de compra iniciadas" numa semana em
 * que o banco registrou ZERO cadastros — eram cliques no botão do topo.
 *
 * Isso não é só um número feio no relatório: a Meta usa o evento para procurar
 * mais gente parecida. Ensinado com clique de botão, ele aprende a trazer quem
 * clica, não quem assina. Combinado com o objetivo Tráfego, foi o que produziu
 * CTR de 10% (cinco vezes o normal) e nenhum cadastro.
 *
 * `InitiateCheckout` de verdade nasce no app, na tela de pagamento, e vai por
 * CAPI (a landing tem Pixel, o app não).
 *
 * UTMs (utm_source/medium/campaign/content/term) são capturados na primeira
 * navegação e persistidos em sessionStorage para enriquecer todos os eventos
 * subsequentes da mesma sessão.
 *
 * O event_id do último clique de CTA fica em sessionStorage. Quando o app
 * (app.rendipro.com.br) for ter Purchase no CAPI sincronizado com este Pixel,
 * vamos passar esse event_id via query param no redirect (?fb_event_id=...).
 * Por ora só persistimos para ter o hook pronto.
 */

const UTM_KEY = 'rp_utm_v1'
const UTM_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']
const CHECKOUT_EVENT_ID_KEY = 'rp_checkout_event_id_v1'

function generateEventId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID()
    }
    // Fallback para browsers muito antigos (sem crypto.randomUUID)
    return 'rp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
}

/**
 * Lê UTMs da URL e persiste em sessionStorage (uma vez por sessão).
 * Idempotente: se já existe, não sobrescreve (preserva o primeiro touch).
 */
export function captureUtms() {
    if (typeof window === 'undefined') return {}
    try {
        const existing = sessionStorage.getItem(UTM_KEY)
        if (existing) return JSON.parse(existing)

        const params = new URLSearchParams(window.location.search)
        const utms = {}
        UTM_PARAMS.forEach((k) => {
            const v = params.get(k)
            if (v) utms[k] = v.slice(0, 100)
        })
        if (Object.keys(utms).length > 0) {
            sessionStorage.setItem(UTM_KEY, JSON.stringify(utms))
        }
        return utms
    } catch {
        return {}
    }
}

export function getUtms() {
    if (typeof window === 'undefined') return {}
    try {
        const raw = sessionStorage.getItem(UTM_KEY)
        return raw ? JSON.parse(raw) : {}
    } catch {
        return {}
    }
}

/**
 * Dispara o evento CUSTOMIZADO `CTARegisterClick` no Meta Pixel.
 *
 * É o que um clique em CTA de landing realmente é: intenção declarada, no topo
 * do funil. Continua servindo para público personalizado e para otimização, mas
 * sem se passar por um passo de compra que não aconteceu (ver nota no topo do
 * arquivo).
 *
 * Quando o usuário já escolheu um plano (cards do Pricing), passe `plan` para
 * enriquecer com value/content_ids. Sem plano (CTA do Hero), vai só currency +
 * num_items — nunca value falso.
 *
 * Retorna o eventId gerado, para correlação futura com o CAPI do app.
 */
export function fireCtaRegisterClick({ plan } = {}) {
    if (typeof window === 'undefined' || !window.fbq) return null

    const eventId = generateEventId()

    try {
        sessionStorage.setItem(CHECKOUT_EVENT_ID_KEY, eventId)
    } catch {
        // private mode / storage bloqueado — segue sem persistir
    }

    const params = {
        currency: 'BRL',
        num_items: 1,
    }

    if (plan) {
        params.value = plan.preco_centavos / 100
        params.content_ids = [plan.slug]
        params.content_name = plan.nome
        params.content_type = 'subscription'
        params.content_category = plan.tipo || 'subscription'
    }
    // Sem plan: NÃO enviamos value (não inflar com 0 ou valor falso —
    // Meta interpreta value=0 como conversão sem valor, polui aprendizado).

    // `trackCustom`, não `track`: `track` é reservado aos eventos padrão do
    // Meta, e usar um deles fora do seu significado é o que criou o problema.
    window.fbq('trackCustom', 'CTARegisterClick', params, { eventID: eventId })

    return eventId
}

/**
 * Retorna o eventId do último clique de CTA desta sessão.
 * Usado para passar via query param pro checkout, correlacionando com CAPI.
 */
export function getLastCheckoutEventId() {
    if (typeof window === 'undefined') return null
    try {
        return sessionStorage.getItem(CHECKOUT_EVENT_ID_KEY) || null
    } catch {
        return null
    }
}

/**
 * CTA de registro — dispara `CTARegisterClick` (via fireCtaRegisterClick)
 * + GA4 cta_click. Enriquece com UTMs da sessão.
 *
 * Quando o CTA tem um plano específico associado (Pricing cards), passe `plan`
 * para Meta receber value/content_ids. Sem plan, só dispara o evento básico.
 */
export function trackRegisterCta({ buttonText, location, plan }) {
    if (typeof window === 'undefined') return null

    const eventId = fireCtaRegisterClick({ plan })

    if (window.gtag) {
        window.gtag('event', 'cta_click', {
            button_text: buttonText,
            location,
            ...(plan && {
                plan_slug: plan.slug,
                plan_value: plan.preco_centavos / 100,
            }),
            ...getUtms(),
        })
    }

    return eventId
}

/** Busca da prova no topo (23/12/2026): achou ou não achou. O texto digitado não é enviado. */
export function trackProvaBuscada({ resultado, slug }) {
    if (typeof window === 'undefined') return
    if (window.gtag) {
        window.gtag('event', 'prova_buscada', { resultado, ...(slug && { edital_slug: slug }), ...getUtms() })
    }
}

/**
 * Toque no WhatsApp da landing (18/11/2026, cartão do fundador). Evento PRÓPRIO, separado do
 * cta_click: o cta_click mede intenção de cadastro (régua do topo) e não pode misturar com dúvida.
 */
export function trackWhatsappClick(location) {
    if (typeof window === 'undefined') return
    if (window.gtag) {
        window.gtag('event', 'whatsapp_click', { location, ...getUtms() })
    }
}

/** Toque no LinkedIn do fundador (cartão "Quem fez", 18/11/2026). */
export function trackLinkedinClick(location) {
    if (typeof window === 'undefined') return
    if (window.gtag) {
        window.gtag('event', 'linkedin_click', { location, ...getUtms() })
    }
}

/**
 * Vista de seção — dispara quando uma seção entra no viewport (>=50%).
 * Idempotente por sessionId+section (não dispara 2× a mesma seção na mesma sessão).
 */
const seenSections = new Set()
export function trackSectionView(sectionName) {
    if (typeof window === 'undefined' || !sectionName) return
    if (seenSections.has(sectionName)) return
    seenSections.add(sectionName)

    if (window.gtag) {
        window.gtag('event', 'section_view', {
            section_name: sectionName,
            ...getUtms(),
        })
    }
}

/**
 * Marcos de scroll (25/50/75/100%). Cada um dispara 1× por sessão.
 */
const firedMilestones = new Set()
export function trackScrollMilestone(percent) {
    if (typeof window === 'undefined') return
    if (firedMilestones.has(percent)) return
    firedMilestones.add(percent)

    if (window.gtag) {
        window.gtag('event', 'scroll_milestone', {
            percent,
            ...getUtms(),
        })
    }
}

/**
 * FAQ — usuário abriu uma pergunta. Não dedup (faz sentido medir reaberturas).
 */
export function trackFaqOpen(questionIndex, question) {
    if (typeof window === 'undefined') return
    if (window.gtag) {
        window.gtag('event', 'faq_open', {
            question_index: questionIndex,
            question: (question || '').slice(0, 80),
            ...getUtms(),
        })
    }
}

/**
 * Toggle Mensal/Anual no Pricing.
 */
export function trackPricingToggle(period) {
    if (typeof window === 'undefined') return
    if (window.gtag) {
        window.gtag('event', 'pricing_toggle', {
            period,
            ...getUtms(),
        })
    }
}

/**
 * Inicializa o scroll milestone listener uma vez (chamar no App).
 */
export function initScrollMilestones() {
    if (typeof window === 'undefined') return

    let raf = null
    const onScroll = () => {
        if (raf) return
        raf = requestAnimationFrame(() => {
            const doc = document.documentElement
            const totalScrollable = doc.scrollHeight - window.innerHeight
            if (totalScrollable <= 0) {
                raf = null
                return
            }
            const percent = (window.scrollY / totalScrollable) * 100
            if (percent >= 100) trackScrollMilestone(100)
            else if (percent >= 75) trackScrollMilestone(75)
            else if (percent >= 50) trackScrollMilestone(50)
            else if (percent >= 25) trackScrollMilestone(25)
            raf = null
        })
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
}
