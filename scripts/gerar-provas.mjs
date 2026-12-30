/**
 * Gera a lista de provas da busca do topo (`BuscaDaProva.jsx`).
 *
 *   npm run provas     atualiza a lista e copia do app as regras da busca
 *   npm run build      só atualiza a lista; sem rede, segue com a que está no git
 *
 * A lista vai junto do site: a busca não depende do banco na hora da visita.
 * Edital publicado depois do último deploy não aparece aqui: rode `npm run
 * provas`, faça o commit e publique.
 *
 * ⚠ `src/lib/busca/*` é CÓPIA dos arquivos do app. Mudou lá? Rode `npm run
 *   provas`. Nunca edite a cópia: a mesma busca tem de achar a mesma prova nos
 *   dois sites.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const destino = join(raiz, 'src/data/provas.json')
const noBuild = process.argv.includes('--build')

const doArquivo = existsSync(join(raiz, '.env.local'))
    ? Object.fromEntries(readFileSync(join(raiz, '.env.local'), 'utf8').split(/\r?\n/)
        .map((l) => /^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]))
    : {}
const env = (nome) => process.env[nome] || doArquivo[nome]

const COLUNAS = 'id_edital,slug,nome,cargo,banca,instituicao,uf,tipo_prova,data_prova,data_inscricao_inicio,data_inscricao_fim,total_materias,total_topicos'
const PAGINA = 1000

async function buscar() {
    const url = env('VITE_SUPABASE_URL')
    const chave = env('VITE_SUPABASE_ANON_KEY')
    if (!url || !chave) throw new Error('faltam VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY')
    const tudo = []
    for (let inicio = 0; ; inicio += PAGINA) {
        const r = await fetch(
            `${url}/rest/v1/vw_editais_com_stats?select=${COLUNAS}&publico=eq.true&ativo=eq.true&order=nome,id_edital&limit=${PAGINA}&offset=${inicio}`,
            { headers: { apikey: chave, Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(20000) },
        )
        if (!r.ok) throw new Error(`o banco respondeu ${r.status}`)
        const linhas = await r.json()
        tudo.push(...linhas)
        if (linhas.length < PAGINA) return tudo
    }
}

const COPIADOS = [
    ['lib/editalNome.js', 'editalNome.js'],
    ['lib/dateUtils.js', 'dateUtils.js'],
    ['components/plans/steps/buscaDeProvas.js', 'buscaDeProvas.js'],
]

/** Lê e confere tudo ANTES de gravar: cópia pela metade quebra o build do site. */
function lerRegras() {
    const app = join(raiz, '../Rendipro/src')
    if (!existsSync(app)) throw new Error('não achei a pasta do app ao lado desta')
    const nomes = COPIADOS.map(([, para]) => para.replace(/\.js$/, ''))
    return COPIADOS.map(([de, para]) => {
        // No site os arquivos moram na mesma pasta: `../../../lib/x` vira `./x`.
        const texto = readFileSync(join(app, de), 'utf8').replace(/\r\n/g, '\n')
            .replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.[^'"]*)\2/g, (_, antes, aspas, caminho) => {
                const nome = caminho.split('/').pop().replace(/\.js$/, '')
                if (!nomes.includes(nome)) throw new Error(`${de} agora importa ${caminho}, que não é copiado para o site. Inclua o arquivo em COPIADOS`)
                return `${antes}${aspas}./${nome}${aspas}`
            })
        return [para, `// ⚠ CÓPIA de \`Rendipro/src/${de}\`, feita por scripts/gerar-provas.mjs. Não edite aqui.\n${texto}`]
    })
}

function gravarRegras(regras) {
    mkdirSync(join(raiz, 'src/lib/busca'), { recursive: true })
    for (const [para, texto] of regras) writeFileSync(join(raiz, 'src/lib/busca', para), texto)
}

try {
    const regras = noBuild ? [] : lerRegras()
    const provas = (await buscar()).filter((p) => p.slug && p.nome)
    const antes = existsSync(destino) ? JSON.parse(readFileSync(destino, 'utf8')).length : 0
    // Lista que encolheu demais é leitura ruim, não catálogo novo.
    if (provas.length === 0 || provas.length < antes * 0.8) throw new Error(`vieram só ${provas.length} provas (antes, ${antes})`)
    // Campo vazio não viaja: a lista é baixada por quem está no celular.
    const enxutas = provas.map((p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== null && v !== '')))
    writeFileSync(destino, `[\n${enxutas.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`)
    if (!noBuild) gravarRegras(regras)
    console.log(`✅ provas.json com ${provas.length} provas`)
} catch (e) {
    if (!noBuild || !existsSync(destino)) {
        console.error(`❌ Lista de provas não atualizada: ${e.message}`)
        process.exit(1)
    }
    console.warn(`⚠ Lista de provas não atualizada (${e.message}). Segue a que está no git.`)
}
