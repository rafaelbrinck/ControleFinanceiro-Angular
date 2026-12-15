/**
 * Modelos do módulo Dieta.
 * Colunas verificadas no banco (PostgREST) em 14/12/2026 — ver relatório da etapa 03.
 */

// ─── Linhas das tabelas ──────────────────────────────────────

export interface PesoRegistro {
  id: number;
  created_at: string;
  /** Data da medição (timestamptz). Pode ser nula em registros antigos. */
  data_registro: string | null;
  peso: number;
}

export interface ExercicioRegistro {
  id: number;
  created_at: string;
  data_registro: string | null;
  /** Duração em segundos. */
  tempo: number;
  tipo_exercicio: string | null;
}

export interface DietaNivel {
  id: string;
  nivel: number;
  nome: string;
  xp_minimo: number;
  icone: string | null;
  descricao: string | null;
}

export interface DietaMeta {
  id: string;
  tipo: string;
  titulo: string;
  descricao: string | null;
  valor_alvo: number;
  unidade: string | null;
  ativa: boolean;
  data_inicio: string | null;
  data_fim: string | null;
}

export interface DietaConquistaDesbloqueada {
  id: string;
  desbloqueada_em: string;
  conquista: {
    nome: string;
    descricao: string | null;
    icone: string | null;
    xp_recompensa: number | null;
  } | null;
}

/** Item do catálogo com o status do usuário. */
export interface ConquistaCatalogo {
  id: string;
  codigo: string;
  nome: string;
  descricao: string | null;
  icone: string | null;
  xp_recompensa: number | null;
  categoria: string | null;
  /** Nulo enquanto bloqueada. */
  desbloqueada_em: string | null;
}

// ─── Escrita ─────────────────────────────────────────────────

export interface PesoEntrada {
  /** Peso em kg (até 2 casas decimais). */
  peso: number;
  /** Momento da medição. */
  dataRegistro: Date;
}

export interface ExercicioEntrada {
  /** Rótulo do tipo (catálogo ou texto livre em "Outro"). */
  tipo: string;
  /** Duração em segundos (inteiro, > 0). */
  segundos: number;
  /** Momento do exercício. */
  dataRegistro: Date;
}

// ─── Alimentação ─────────────────────────────────────────────

export type TipoRefeicao = 'cafe_manha' | 'almoco' | 'lanche' | 'jantar' | 'ceia';

/** Linha de `dieta_alimentos` (um alimento consumido). */
export interface AlimentoRegistro {
  id: string;
  data_registro: string;
  tipo_refeicao: string;
  nome: string;
  quantidade: string | null;
  calorias: number;
  proteinas: number | null;
  carboidratos: number | null;
  gorduras: number | null;
  /** Item do catálogo usado (nulo em registro manual ou se o item foi excluído). */
  id_catalogo: string | null;
  /** Quantidade em g/ml quando veio do catálogo. */
  gramas: number | null;
}

export interface AlimentoEntrada {
  tipo: TipoRefeicao;
  nome: string;
  quantidade: string | null;
  calorias: number;
  proteinas: number | null;
  carboidratos: number | null;
  gorduras: number | null;
  dataRegistro: Date;
  /** Vínculo opcional com o catálogo (os valores acima são a cópia gravada). */
  idCatalogo?: string | null;
  gramas?: number | null;
}

export type CategoriaCatalogo =
  | 'cereais' | 'leguminosas' | 'carnes' | 'peixes' | 'ovos' | 'laticinios' | 'frutas' | 'vegetais'
  | 'oleaginosas' | 'oleos' | 'doces' | 'bebidas' | 'preparacoes' | 'industrializados' | 'outros';

/** Linha de `dieta_catalogo_alimentos` (valores por 100 g ou 100 ml). */
export interface CatalogoAlimento {
  id: string;
  nome: string;
  categoria: string;
  unidade: 'g' | 'ml';
  kcal_100: number;
  proteinas_100: number | null;
  carboidratos_100: number | null;
  gorduras_100: number | null;
  porcao_nome: string | null;
  porcao_quantidade: number | null;
  /** base = referência inicial; taco = Tabela TACO (NEPA/UNICAMP); comunidade = cadastrado por usuários. */
  origem: 'base' | 'taco' | 'comunidade';
  criado_por: string | null;
}

export interface CatalogoEntrada {
  nome: string;
  categoria: CategoriaCatalogo;
  unidade: 'g' | 'ml';
  kcal100: number;
  proteinas100: number | null;
  carboidratos100: number | null;
  gorduras100: number | null;
  porcaoNome: string | null;
  porcaoQuantidade: number | null;
}

export interface TotaisDia {
  calorias: number;
  proteinas: number;
  carboidratos: number;
  gorduras: number;
  itens: number;
  /** Algum alimento do dia tem macronutrientes informados. */
  temMacros: boolean;
}

export interface ResumoAlimentacao {
  hoje: TotaisDia;
  metaCalorias: number | null;
  /** Dias distintos com alimento registrado na semana atual. */
  diasRegistradosSemana: number;
  /** Meta diária de proteína (g), quando definida. */
  metaProteinas?: number | null;
}

/** Dados do perfil usados pela calculadora de meta (todos opcionais). */
export interface PerfilCalculo {
  sexo: 'M' | 'F' | null;
  dataNascimento: string | null;
  alturaCm: number | null;
  nivelAtividade: string | null;
  objetivo: string | null;
  metaProteinas: number | null;
}

/** Linha de `dieta_agua`. */
export interface AguaRegistro {
  id: string;
  data_registro: string;
  ml: number;
}

export interface ResumoAgua {
  /** Registros de hoje, do mais recente para o mais antigo. */
  registros: AguaRegistro[];
  totalMl: number;
  /** Meta do perfil (ou o padrão de 2000 ml quando não definida). */
  metaMl: number;
  metaDefinida: boolean;
}

/** Conquista desbloqueada pelo banco como efeito de uma operação. */
export interface ConquistaNova {
  nome: string;
  xp: number;
}

export type ResultadoOperacao =
  | { ok: true; conquistas?: ConquistaNova[] }
  | { ok: false; erro: string };

// ─── Estado de carregamento por seção ─────────────────────────

export type EstadoCarga = 'ocioso' | 'carregando' | 'pronto' | 'erro';

export interface SecaoDados<T> {
  estado: EstadoCarga;
  dados: T | null;
  erro: string | null;
}

// ─── Resumos calculados ──────────────────────────────────────

export interface PesoPonto {
  data: Date;
  peso: number;
}

export interface ResumoPeso {
  /** Últimas medições em ordem cronológica (mais antiga → mais recente). */
  historicoRecente: PesoPonto[];
  atual: PesoPonto | null;
  anterior: PesoPonto | null;
  /** atual - anterior (kg). Nulo se houver menos de duas medições. */
  diferenca: number | null;
  pesagensSemana: number;
  /** Meta de peso do perfil, quando configurada. */
  pesoMeta: number | null;
}

export interface UltimaAtividade {
  tipo: string;
  segundos: number;
  data: Date;
}

export interface ResumoExercicios {
  totalSessoes: number;
  totalSegundos: number;
  sessoesSemana: number;
  segundosSemana: number;
  /** Dias distintos (yyyy-MM-dd, horário local) com exercício na semana atual. */
  diasAtivosSemana: string[];
  ultimaAtividade: UltimaAtividade | null;
  /** Dias distintos com exercício em todo o histórico. */
  diasAtivosTotal: number;
  sequenciaAtual: number;
  melhorSequencia: number;
  exercitouHoje: boolean;
}

export interface ProgressoNivel {
  xpTotal: number;
  /** Nulo quando o XP ainda não alcança o primeiro nível configurado. */
  atual: DietaNivel | null;
  proximo: DietaNivel | null;
  /** XP que falta para o próximo nível. */
  xpParaProximo: number | null;
  /** 0–100 dentro da faixa do nível atual. */
  percentual: number;
}

export interface LancamentoXp {
  id: string;
  pontos: number;
  origem: string;
  descricao: string | null;
  /** Data da atividade que gerou o XP. */
  created_at: string;
}

export interface ResumoGamificacao {
  /** Falso quando a tabela dieta_niveis não possui níveis configurados. */
  niveisConfigurados: boolean;
  progresso: ProgressoNivel;
  /** Últimos lançamentos de XP (mais recentes primeiro). */
  recentes: LancamentoXp[];
  /** XP ganho na semana atual (segunda a domingo, horário local). */
  xpSemana: number;
}

export interface ProgressoMeta {
  meta: DietaMeta;
  /** Nulo quando o tipo não é suportado ou os dados de origem falharam. */
  atual: number | null;
  unidade: string;
  percentual: number;
  concluida: boolean;
  suportada: boolean;
}
