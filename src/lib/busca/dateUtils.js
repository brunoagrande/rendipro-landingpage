// ⚠ CÓPIA de `Rendipro/src/lib/dateUtils.js`, feita por scripts/gerar-provas.mjs. Não edite aqui.
const TZ = 'America/Sao_Paulo';

// ⚠ Um formatador só (lentidão, 17/11/2026): `toLocaleDateString(..., { timeZone })` monta um
//   formatador novo a CADA chamada, e estas funções rodam muitas vezes por tela. Medido com CPU 6x
//   na abertura da Início: 14 a 182 ms só nisso. O resultado é o mesmo ('YYYY-MM-DD').
//   Data inválida cai no caminho antigo, porque `format` lançaria em vez de devolver 'Invalid Date'.
let formatadorDiaBR = null;
function diaBR(d) {
    if (Number.isNaN(d?.getTime?.())) return d.toLocaleDateString('en-CA', { timeZone: TZ });
    if (!formatadorDiaBR) formatadorDiaBR = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
    return formatadorDiaBR.format(d);
}

/** Data de hoje em Brasília — formato YYYY-MM-DD */
export function getTodayBR() {
    return diaBR(new Date());
}

/** Data de amanhã em Brasília — formato YYYY-MM-DD (soma ao meio-dia UTC: vira mês e ano sem pular dia). */
export function getTomorrowBR() {
    const [a, m, d] = getTodayBR().split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d + 1, 12)).toISOString().slice(0, 10);
}

/**
 * Formata um objeto Date para YYYY-MM-DD usando o timezone de Brasília.
 * Substitui `someDate.toISOString().split('T')[0]` em qualquer lugar onde
 * a data local importa (cronograma, revisões, flashcards).
 */
export function formatDateBR(date) {
    return diaBR(date);
}

/** Timestamp ISO atual ajustado para Brasília (uso em campos inicio_em / concluida_em) */
export function getTimestampBR() {
    return new Date().toLocaleString('sv-SE', { timeZone: TZ }).replace(' ', 'T');
}

/**
 * Retorna um Date object representando 00:00:00 do dia atual em São Paulo.
 * Útil para comparações `if (date >= startOfTodayBR()) ...` e queries com gte/lte.
 *
 * Brasil aboliu horário de verão em 2019, então UTC-3 é fixo.
 */
export function startOfTodayBR() {
    return new Date(`${getTodayBR()}T00:00:00-03:00`);
}

/** Retorna um Date object representando 23:59:59.999 do dia atual em São Paulo. */
export function endOfTodayBR() {
    return new Date(`${getTodayBR()}T23:59:59.999-03:00`);
}

/** Ano corrente em SP (number). Útil para defaults de formulários (ano do edital, etc.). */
export function getYearBR() {
    return parseInt(getTodayBR().slice(0, 4), 10);
}

/**
 * "2026-02-03" é um DIA do calendário, não um instante.
 *
 * ⚠⚠ ESTA FUNÇÃO EXISTE PORQUE `new Date('2026-02-03')` NÃO É 03/02 NO BRASIL.
 * O JavaScript parseia data sem hora como meia-noite UTC, que no fuso de São
 * Paulo é **21:00 do dia 02**. Passar isso por `startOfDayBR` devolvia o dia
 * ANTERIOR, em silêncio. É a armadilha que o CLAUDE.md cita em primeiro lugar.
 *
 * Medido em 06/10/2026, dois estragos vivos por causa disso:
 *
 *   - `cronogramaGenerator`: a janela do plano fechava UM DIA ANTES da data
 *     escolhida quando `dataProva` chegava como texto;
 *   - `PublicEditalCard.jsx:10`: `edital.data_prova` vem do PostgREST COMO
 *     TEXTO, então a data da prova no cartão público é a véspera.
 *
 * Quem escreve `'2026-02-03'` quer o dia 3. Não existe leitura em que ele
 * queira o instante UTC: é um calendário, não um relógio.
 */
function diaDoCalendarioBR(valor) {
    if (typeof valor !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor.trim());
    return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * Zera as horas de uma Date para 00:00:00 em São Paulo.
 * Substitui o pattern `d.setHours(0, 0, 0, 0)` que cria meia-noite UTC/local
 * (errado para SP). Retorna nova Date sem mutar a original.
 *
 * Aceita Date ou texto. Texto no formato `YYYY-MM-DD` (sem hora) é lido como
 * DIA do calendário brasileiro, nunca como instante UTC.
 */
export function startOfDayBR(date) {
    const dia = diaDoCalendarioBR(date);
    if (dia) return new Date(`${dia}T00:00:00-03:00`);
    const d = date instanceof Date ? date : new Date(date);
    const dateStr = diaBR(d);
    return new Date(`${dateStr}T00:00:00-03:00`);
}

/** Zera as horas de uma Date para 23:59:59.999 em São Paulo. */
export function endOfDayBR(date) {
    const dia = diaDoCalendarioBR(date);
    if (dia) return new Date(`${dia}T23:59:59.999-03:00`);
    const d = date instanceof Date ? date : new Date(date);
    const dateStr = diaBR(d);
    return new Date(`${dateStr}T23:59:59.999-03:00`);
}

/**
 * Hora atual (0-23) em São Paulo. Substitui `new Date().getHours()` em
 * qualquer lugar onde a regra é "depois das 18h *no Brasil*" — necessário
 * para usuários viajando em fuso diferente.
 */
export function getHourBR() {
    const hourStr = new Date().toLocaleString('en-CA', {
        timeZone: TZ,
        hour: '2-digit',
        hour12: false,
    });
    return parseInt(hourStr, 10);
}

/** Mês (1-12) atual em São Paulo. */
export function getMonthBR() {
    return parseInt(getTodayBR().slice(5, 7), 10);
}

/** Dia do mês (1-31) atual em São Paulo. */
export function getDayOfMonthBR() {
    return parseInt(getTodayBR().slice(8, 10), 10);
}

/**
 * FM-PROV-30: Formata duração em segundos para exibição amigável.
 * Ex: 3661 → "1h 1m 1s" | 90 → "1m 30s"
 * Substitui formatarTempo/timeFormatted em ProvasSimulados, ProvaResultado, ProvaRealizar.
 */
export function formatDuration(segundos = 0) {
    const total = Math.max(0, Math.floor(Number(segundos || 0)));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}h ${m}m ${s}s`;
    return `${m}m ${s}s`;
}

/**
 * FM-CRONO-18: extrai YYYY-MM-DD de string ou Date usando timezone de Brasília.
 * Centraliza as 3 implementações duplicadas em useCronograma, useCronogramaStatus
 * e constants.js (que usava o fuso local do dispositivo — bug para usuários fora de SP).
 */
export function getDateStr(data) {
    if (!data) return '';
    if (typeof data === 'string') return data.split('T')[0];
    const d = data instanceof Date ? data : new Date(data);
    return diaBR(d);
}

/**
 * FM-RED-15: Primeiro dia do mês atual (ou do mês em que `ref` cai) em Brasília.
 * Substitui `new Date(year, month, 1)` que cria meia-noite no fuso local do device.
 * @param {Date} [ref=new Date()] - Qualquer Date dentro do mês desejado
 */
export function startOfMonthBR(ref = new Date()) {
    const d = ref instanceof Date ? ref : new Date(ref);
    const s = diaBR(d); // YYYY-MM-DD
    return new Date(`${s.slice(0, 7)}-01T00:00:00-03:00`);
}

/**
 * Formata segundos no formato HH:MM:SS para timers em tempo real.
 */
export function formatTimer(totalSeconds = 0) {
    const t = Math.max(0, Math.floor(Number(totalSeconds || 0)));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

/**
 * Converte uma string YYYY-MM-DD para DD/MM/YYYY (exibição em pt-BR).
 * Seguro contra timezone: não instancia Date — manipula a string diretamente.
 * @param {string} isoDate — formato "2026-01-27" ou "2026-01-27T..."
 * @returns {string} "27/01/2026" ou '—' se vazio
 */
export function formatISOtoBR(isoDate) {
    if (!isoDate) return '—';
    const s = String(isoDate).substring(0, 10);
    const [y, m, d] = s.split('-');
    return `${d}/${m}/${y}`;
}

/**
 * Converte uma data SEM hora (coluna DATE, "YYYY-MM-DD") em um objeto Date
 * no fuso LOCAL, evitando o foot-gun de timezone: `new Date('2026-06-30')`
 * é parseado como meia-noite UTC e, ao formatar em BRT (UTC-3), volta um dia.
 *
 * Use isto (em vez de `new Date(dataOnly)`) quando precisar passar opções de
 * formato ao `.toLocaleDateString` (mês 'long'/'short' etc.). NÃO passe
 * `timeZone` no toLocaleDateString depois — o Date já está em hora local.
 * Para saída simples DD/MM/YYYY, prefira [formatISOtoBR].
 *
 * @param {string} isoDate — "2026-06-30" ou "2026-06-30T..."
 * @returns {Date|null} Date na meia-noite local, ou null se vazio
 */
export function parseDateOnlyLocal(isoDate) {
    if (!isoDate) return null;
    const [y, m, d] = String(isoDate).substring(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d);
}

/**
 * Retorna o intervalo de um mês completo em BRT, em ISO UTC para usar
 * em filtros .gte()/.lte() do Supabase.
 *
 * Resolve foot-gun documentado em memory project_timezone_brasilia:
 * usar `${dateStr}T00:00:00Z` em filtros transforma "01/01" em "31/12
 * 21:00 BRT" — vendas das primeiras horas do mês ficam fora.
 *
 * @param {number} ano — ex.: 2026
 * @param {number} mes — 1-12 (janeiro = 1)
 * @returns {{ inicio: string, fim: string }} — strings ISO UTC
 *
 * @example
 *   getMesEmBRT(2026, 1)
 *   // { inicio: '2026-01-01T03:00:00.000Z', fim: '2026-02-01T02:59:59.999Z' }
 *
 *   // Uso:
 *   const { inicio, fim } = getMesEmBRT(2026, 1);
 *   supabase.from('vendas').select('*').gte('criado_em', inicio).lte('criado_em', fim);
 */
export function getMesEmBRT(ano, mes) {
    if (mes < 1 || mes > 12) {
        throw new Error(`getMesEmBRT: mês inválido (${mes}). Use 1-12.`);
    }
    // BRT = UTC-3 (sem horário de verão no Brasil desde 2019).
    // 00:00 BRT = 03:00 UTC. 23:59:59.999 BRT = 02:59:59.999 UTC do dia seguinte.
    const inicioUTC = new Date(Date.UTC(ano, mes - 1, 1, 3, 0, 0, 0));
    // Primeiro dia do mês SEGUINTE às 00:00 BRT = 03:00 UTC → -1ms = último ms do mês corrente em BRT
    const inicioDoMesSeguinteUTC = new Date(Date.UTC(ano, mes, 1, 3, 0, 0, 0));
    const fimUTC = new Date(inicioDoMesSeguinteUTC.getTime() - 1);
    return {
        inicio: inicioUTC.toISOString(),
        fim: fimUTC.toISOString(),
    };
}

/**
 * Converte um intervalo de datas YYYY-MM-DD (interpretadas como BRT pelo
 * usuário) para ISO UTC inclusivo de extremos, para usar em filtros gte/lte.
 *
 * Substitui o pattern frágil `${str}T00:00:00Z` / `${str}T23:59:59Z` que
 * trata strings BR como se fossem UTC — vendas das primeiras horas do dia
 * 01/01 BRT ficam fora do intervalo "01/01 a 31/01" porque caem em
 * "31/12 21:00 UTC".
 *
 * @param {string} inicioStr — "YYYY-MM-DD" (interpretado como 00:00 BRT)
 * @param {string} fimStr — "YYYY-MM-DD" (interpretado como 23:59:59.999 BRT)
 * @returns {{ inicio: string, fim: string }}
 */
export function dateRangeBRtoUTC(inicioStr, fimStr) {
    if (!inicioStr || !fimStr) {
        throw new Error('dateRangeBRtoUTC: inicio e fim são obrigatórios');
    }
    const [yi, mi, di] = inicioStr.split('-').map(Number);
    const [yf, mf, df] = fimStr.split('-').map(Number);
    const inicio = new Date(Date.UTC(yi, mi - 1, di, 3, 0, 0, 0)); // 00:00 BRT
    // 23:59:59.999 BRT do dia 'df' = 02:59:59.999 UTC do dia 'df+1'
    const fim = new Date(Date.UTC(yf, mf - 1, df + 1, 2, 59, 59, 999));
    return {
        inicio: inicio.toISOString(),
        fim: fim.toISOString(),
    };
}

/**
 * Retorna o intervalo do mês ANTERIOR ao atual em BRT.
 * Útil para fechamento mensal: no dia 5 de fevereiro, fecha janeiro.
 *
 * @returns {{ inicio: string, fim: string, ano: number, mes: number }}
 */
export function getMesAnteriorBRT() {
    // Pega "agora" em BRT, depois recua 1 mês
    const agora = new Date();
    const agoraBR = new Date(agora.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
    const anoAtual = agoraBR.getFullYear();
    const mesAtual = agoraBR.getMonth() + 1; // 1-12
    const mesAnterior = mesAtual === 1 ? 12 : mesAtual - 1;
    const anoAnterior = mesAtual === 1 ? anoAtual - 1 : anoAtual;
    return {
        ...getMesEmBRT(anoAnterior, mesAnterior),
        ano: anoAnterior,
        mes: mesAnterior,
    };
}
