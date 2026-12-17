import { Injectable, signal } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { LoginService } from '@app/core/auth/services/login.service';
import { AlertaService } from '@app/core/services/alerta.service';
import {
  Abastecimento,
  AbastecimentoCreate,
  EventoTimeline,
  GastoPorCategoria,
  ManutencaoCreate,
  ManutencaoDetalhada,
  RelatorioManutencao,
  RelatorioVeiculo,
  ResumoGastosMes,
  TipoServico,
  Veiculo,
  VeiculoCreate,
  VeiculoUpdate,
} from '@app/shared/models/veiculo';
import { registrarErro } from '@app/core/logs/registro-erros';
import { montarRelatorioCombustivel } from '../utils/veiculos-consumo';
import { MarcoOdometro, maiorOdometro } from '../utils/veiculos-validacao';
import { HistoricoVeiculo } from '../utils/veiculos-relatorio';

const TIMELINE_PAGE_SIZE = 20;
/** Lookback máximo de abastecimentos para cálculo de consumo (km/L). */
const RELATORIO_ABS_LOOKBACK = 80;

interface ContextoMes {
  idVeiculo: number;
  mes: number;
  ano: number;
}

@Injectable({
  providedIn: 'root',
})
export class VeiculosService {
  private veiculosSubject = new BehaviorSubject<Veiculo[]>([]);
  public veiculos$: Observable<Veiculo[]> = this.veiculosSubject.asObservable();

  private timelineSubject = new BehaviorSubject<EventoTimeline[]>([]);
  public timeline$: Observable<EventoTimeline[]> =
    this.timelineSubject.asObservable();

  private loadsEmAndamento = 0;
  private veiculosCachePronto = false;
  private tiposCachePronto = false;
  private ultimoValorLitroCache = new Map<number, number>();
  /** Temps cancelados pelo usuário antes do insert concluir. */
  private tempsCancelados = new Set<number>();
  /** Sequência para descartar respostas stale de loads concorrentes. */
  private loadTimelineSeq = 0;
  private loadRelatorioSeq = 0;

  /** Eventos do mês (cache local para paginação sem reconsultar o banco). */
  private timelineMesCompleta: EventoTimeline[] = [];
  private absMesCache: Abastecimento[] = [];
  private manMesCache: ManutencaoDetalhada[] = [];
  private contextoMes: ContextoMes | null = null;
  private timelineVisiveis = 0;

  readonly veiculos = signal<Veiculo[]>([]);
  readonly veiculoAtivo = signal<Veiculo | null>(null);
  readonly timeline = signal<EventoTimeline[]>([]);
  readonly timelineTemMais = signal(false);
  readonly tiposServico = signal<TipoServico[]>([]);
  readonly resumoMes = signal<ResumoGastosMes>(this.resumoVazio());
  readonly relatorio = signal<RelatorioVeiculo | null>(null);
  readonly carregandoRelatorio = signal(false);
  readonly carregando = signal(false);
  readonly carregandoMaisTimeline = signal(false);
  /** Muda a cada lançamento salvo, editado ou excluído (telas recarregam o histórico). */
  readonly versaoDados = signal(0);

  /** Histórico completo do veículo (Histórico e Relatórios), em memória. */
  private historicoCache: { idVeiculo: number; dados: HistoricoVeiculo } | null = null;
  private historicoEmAndamento: { idVeiculo: number; promessa: Promise<HistoricoVeiculo | null> } | null = null;

  constructor(
    private loginService: LoginService,
    private alertaService: AlertaService,
  ) {}

  limparEstado(): void {
    this.loadsEmAndamento = 0;
    this.veiculosCachePronto = false;
    this.tiposCachePronto = false;
    this.ultimoValorLitroCache.clear();
    this.tempsCancelados.clear();
    this.loadTimelineSeq += 1;
    this.loadRelatorioSeq += 1;
    this.resetCacheMes();
    this.historicoCache = null;
    this.historicoEmAndamento = null;
    this.veiculosSubject.next([]);
    this.timelineSubject.next([]);
    this.veiculos.set([]);
    this.veiculoAtivo.set(null);
    this.timeline.set([]);
    this.timelineTemMais.set(false);
    this.tiposServico.set([]);
    this.carregando.set(false);
    this.resumoMes.set(this.resumoVazio());
    this.relatorio.set(null);
    this.carregandoRelatorio.set(false);
    this.carregandoMaisTimeline.set(false);
  }

  // ─── Veículos (cache em memória) ───────────────────────────

  /**
   * Lista veículos do usuário. Usa cache local; passe `forceRefresh`
   * para forçar nova consulta ao Supabase.
   */
  async carregarVeiculos(forceRefresh = false): Promise<Veiculo[]> {
    if (this.veiculosCachePronto && !forceRefresh) {
      return this.veiculos();
    }

    const userId = this.loginService.getUserLogado();
    if (!userId) return [];

    this.beginLoad();
    try {
      const { data, error } = await supabase
        .from('Veiculos')
        .select('*')
        .eq('id_usuario', userId)
        .order('nome', { ascending: true });

      if (error) {
        registrarErro('veiculos', 'Erro ao listar veículos', error);
        this.atualizarVeiculos([]);
        this.veiculosCachePronto = false;
        return [];
      }

      const lista = ((data ?? []) as Veiculo[]).map((v) =>
        this.normalizarVeiculo(v),
      );
      this.atualizarVeiculos(lista);
      this.veiculosCachePronto = true;

      const ativo = this.veiculoAtivo();
      if (!ativo && lista.length) {
        this.selecionarVeiculo(lista[0].id);
      } else if (ativo && !lista.some((v) => v.id === ativo.id)) {
        this.selecionarVeiculo(lista[0]?.id ?? null);
      } else if (ativo) {
        this.selecionarVeiculo(ativo.id);
      }

      return lista;
    } finally {
      this.endLoad();
    }
  }

  selecionarVeiculo(id: number | null): void {
    if (id == null) {
      this.veiculoAtivo.set(null);
      this.resetCacheMes();
      this.atualizarTimelineVisivel([]);
      this.resumoMes.set(this.resumoVazio());
      this.relatorio.set(null);
      return;
    }
    const veiculo = this.veiculos().find((v) => v.id === id) ?? null;
    this.veiculoAtivo.set(veiculo);
  }

  async criarVeiculo(
    payload: Omit<VeiculoCreate, 'id_usuario'>,
  ): Promise<Veiculo | null> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return null;

    const { data, error } = await supabase
      .from('Veiculos')
      .insert([{ ...payload, id_usuario: userId }])
      .select('*')
      .single();

    if (error || !data) {
      registrarErro('veiculos', 'Erro ao criar veículo', error);
      return null;
    }

    const criado = this.normalizarVeiculo(data as Veiculo);
    this.atualizarVeiculos([...this.veiculos(), criado].sort((a, b) =>
      a.nome.localeCompare(b.nome),
    ));
    this.veiculosCachePronto = true;
    this.selecionarVeiculo(criado.id);
    return criado;
  }

  async atualizarVeiculo(id: number, payload: VeiculoUpdate): Promise<boolean> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return false;

    const anterior = this.veiculos().find((v) => v.id === id);
    if (anterior) {
      this.patchVeiculoLocal(id, payload);
    }

    const { error } = await supabase
      .from('Veiculos')
      .update(payload)
      .eq('id', id)
      .eq('id_usuario', userId);

    if (error) {
      registrarErro('veiculos', 'Erro ao atualizar veículo', error);
      if (anterior) {
        this.patchVeiculoLocal(id, anterior);
      }
      return false;
    }

    return true;
  }

  /** Atualiza odômetro só em memória (ex.: após registro otimista). */
  patchOdometroLocal(id: number, odometro: number): void {
    this.patchVeiculoLocal(id, { odometro_base: odometro });
  }

  async deletarVeiculo(id: number): Promise<boolean> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return false;

    const { error } = await supabase
      .from('Veiculos')
      .delete()
      .eq('id', id)
      .eq('id_usuario', userId);

    if (error) {
      registrarErro('veiculos', 'Erro ao excluir veículo', error);
      return false;
    }

    const restante = this.veiculos().filter((v) => v.id !== id);
    this.atualizarVeiculos(restante);
    if (this.veiculoAtivo()?.id === id) {
      this.selecionarVeiculo(restante[0]?.id ?? null);
    }
    return true;
  }

  /** Quantos abastecimentos e manutenções o veículo tem. Null se não deu para ler. */
  async contarLancamentos(idVeiculo: number): Promise<{ abastecimentos: number; manutencoes: number } | null> {
    const [abs, man] = await Promise.all([
      supabase.from('Abastecimentos').select('id', { count: 'exact', head: true }).eq('id_veiculo', idVeiculo),
      supabase.from('Manutencoes').select('id', { count: 'exact', head: true }).eq('id_veiculo', idVeiculo),
    ]);
    if (abs.error || man.error) {
      registrarErro('veiculos', 'Erro ao contar lançamentos do veículo', abs.error ?? man.error);
      return null;
    }
    return { abastecimentos: abs.count ?? 0, manutencoes: man.count ?? 0 };
  }

  /**
   * Data e km de tudo que já foi lançado no veículo (abastecimentos e
   * manutenções), para validar um lançamento novo. Null se não conseguiu ler.
   */
  async carregarMarcosOdometro(idVeiculo: number): Promise<MarcoOdometro[] | null> {
    const [abs, man] = await Promise.all([
      supabase.from('Abastecimentos').select('id, data, odometro').eq('id_veiculo', idVeiculo),
      supabase.from('Manutencoes').select('id, data, odometro').eq('id_veiculo', idVeiculo),
    ]);
    if (abs.error || man.error) {
      registrarErro('veiculos', 'Erro ao carregar km do histórico', abs.error ?? man.error);
      return null;
    }
    const marco = (tipo: MarcoOdometro['tipo']) => (r: { id: unknown; data: unknown; odometro: unknown }) => ({
      tipo,
      id: Number(r.id),
      data: String(r.data ?? '').slice(0, 10),
      odometro: Number(r.odometro ?? 0),
    });
    return [...(abs.data ?? []).map(marco('abastecimento')), ...(man.data ?? []).map(marco('manutencao'))];
  }

  /**
   * Depois de excluir um registro que tinha o maior km, volta o km do veículo
   * para o maior km que sobrou. Destrava o caso de km digitado errado.
   */
  private async reajustarOdometroAposExclusao(idVeiculo: number, odometroRemovido: number): Promise<void> {
    const veiculo = this.veiculos().find((v) => v.id === idVeiculo);
    const atual = Number(veiculo?.odometro_base ?? 0);
    if (!veiculo || odometroRemovido < atual) return;

    const marcos = await this.carregarMarcosOdometro(idVeiculo);
    if (!marcos) return;
    const maior = maiorOdometro(marcos);
    if (maior == null || maior >= atual) return;

    this.patchOdometroLocal(idVeiculo, maior);
    await this.persistirOdometroNoBanco(idVeiculo, maior);
  }

  // ─── Histórico completo ────────────────────────────────────

  /**
   * Todos os abastecimentos e manutenções do veículo (paginando de 1000 em
   * 1000). Fica em memória até algum lançamento mudar. Null se falhou.
   */
  async carregarHistoricoCompleto(idVeiculo: number, forcar = false): Promise<HistoricoVeiculo | null> {
    if (!forcar && this.historicoCache?.idVeiculo === idVeiculo) return this.historicoCache.dados;
    if (!forcar && this.historicoEmAndamento?.idVeiculo === idVeiculo) return this.historicoEmAndamento.promessa;

    const promessa = (async (): Promise<HistoricoVeiculo | null> => {
      try {
        const [abs, man] = await Promise.all([
          this.todasAsPaginas((de, ate) =>
            supabase.from('Abastecimentos').select('*').eq('id_veiculo', idVeiculo).order('data').order('id').range(de, ate),
          ),
          this.todasAsPaginas((de, ate) =>
            supabase
              .from('Manutencoes')
              .select('*, Manutencao_Servicos ( id_manutencao, id_tipo_servico, valor_servico, TiposServico ( id, nome ) )')
              .eq('id_veiculo', idVeiculo)
              .order('data')
              .order('id')
              .range(de, ate),
          ),
        ]);
        const dados: HistoricoVeiculo = {
          abastecimentos: abs.map((a) => this.normalizarAbastecimento(a)),
          manutencoes: man.map((m) => this.normalizarManutencao(m)),
        };
        this.historicoCache = { idVeiculo, dados };
        return dados;
      } catch (e) {
        registrarErro('veiculos', 'Erro ao carregar histórico completo', e);
        return null;
      } finally {
        this.historicoEmAndamento = null;
      }
    })();
    this.historicoEmAndamento = { idVeiculo, promessa };
    return promessa;
  }

  private async todasAsPaginas(
    montar: (de: number, ate: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
  ): Promise<Record<string, unknown>[]> {
    const linhas: Record<string, unknown>[] = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await montar(de, de + 999);
      if (error) throw error;
      const pagina = (data ?? []) as Record<string, unknown>[];
      linhas.push(...pagina);
      if (pagina.length < 1000) return linhas;
    }
  }

  /** Algum lançamento mudou: o histórico em memória deixa de valer. */
  private dadosMudaram(): void {
    this.historicoCache = null;
    this.versaoDados.update((v) => v + 1);
  }

  // ─── Tipos de serviço (cache em memória) ───────────────────

  async carregarTiposServico(forceRefresh = false): Promise<TipoServico[]> {
    if (this.tiposCachePronto && !forceRefresh) {
      return this.tiposServico();
    }

    const { data, error } = await supabase
      .from('TiposServico')
      .select('*')
      .order('nome', { ascending: true });

    if (error) {
      registrarErro('veiculos', 'Erro ao listar tipos de serviço', error);
      this.tiposServico.set([]);
      this.tiposCachePronto = false;
      return [];
    }

    const tipos = ((data ?? []) as TipoServico[]).map((t) => ({
      id: Number(t.id),
      nome: String(t.nome ?? ''),
    }));
    this.tiposServico.set(tipos);
    this.tiposCachePronto = true;
    return tipos;
  }

  // ─── Abastecimentos ────────────────────────────────────────

  /**
   * Último R$/L: cache → timeline do mês → Supabase (1 linha).
   */
  async buscarUltimoValorLitro(idVeiculo: number): Promise<number | null> {
    const cached = this.ultimoValorLitroCache.get(idVeiculo);
    if (cached != null && cached > 0) return cached;

    const daTimeline = this.timelineMesCompleta.find(
      (e) =>
        e.tipo === 'abastecimento' &&
        (e.raw as Abastecimento).id_veiculo === idVeiculo,
    );
    if (daTimeline) {
      const valor = Number((daTimeline.raw as Abastecimento).valor_litro);
      if (Number.isFinite(valor) && valor > 0) {
        this.ultimoValorLitroCache.set(idVeiculo, valor);
        return valor;
      }
    }

    const { data, error } = await supabase
      .from('Abastecimentos')
      .select('valor_litro')
      .eq('id_veiculo', idVeiculo)
      .order('data', { ascending: false })
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      registrarErro('veiculos', 'Erro ao buscar último valor/litro', error);
      return null;
    }

    const valor = Number(data?.valor_litro);
    if (Number.isFinite(valor) && valor > 0) {
      this.ultimoValorLitroCache.set(idVeiculo, valor);
      return valor;
    }
    return null;
  }

  /**
   * UI otimista: atualiza timeline/resumo imediatamente e persiste em background.
   * Retorna o evento temporário; o id real é sincronizado após o insert.
   */
  async registrarAbastecimentoOtimista(
    payload: AbastecimentoCreate,
  ): Promise<{ ok: boolean; evento?: EventoTimeline }> {
    const tempId = -Date.now();
    const temp: Abastecimento = {
      id: tempId,
      id_veiculo: payload.id_veiculo,
      data: payload.data,
      odometro: payload.odometro,
      valor_total: payload.valor_total,
      valor_litro: payload.valor_litro,
      litros: payload.litros,
      completou_tanque: payload.completou_tanque ?? false,
      posto_combustivel: payload.posto_combustivel ?? null,
    };

    const evento = this.mapAbastecimento(temp);
    if (this.eventoPertenceAoContextoAtual(evento)) {
      this.absMesCache = [temp, ...this.absMesCache];
      this.reconstruirTimelineDoCache();
      this.recalcularResumoDoCache();
    }
    this.ultimoValorLitroCache.set(payload.id_veiculo, payload.valor_litro);

    const veiculo = this.veiculoAtivo();
    const odometroAnterior = Number(veiculo?.odometro_base || 0);
    if (veiculo && payload.odometro > odometroAnterior) {
      this.patchOdometroLocal(veiculo.id, payload.odometro);
    }

    void this.persistirAbastecimentoEmBackground(
      payload,
      tempId,
      odometroAnterior,
    );

    return { ok: true, evento };
  }

  private async persistirAbastecimentoEmBackground(
    payload: AbastecimentoCreate,
    tempId: number,
    odometroAnterior: number,
  ): Promise<void> {
    const { data, error } = await supabase
      .from('Abastecimentos')
      .insert([
        {
          ...payload,
          completou_tanque: payload.completou_tanque ?? false,
        },
      ])
      .select('*')
      .single();

    // Usuário excluiu o item otimista enquanto o insert rodava
    if (this.tempsCancelados.has(tempId)) {
      this.tempsCancelados.delete(tempId);
      if (data?.id != null) {
        await supabase.from('Abastecimentos').delete().eq('id', data.id);
      }
      void this.reajustarOdometroAposExclusao(payload.id_veiculo, payload.odometro);
      return;
    }

    if (error || !data) {
      registrarErro('veiculos', 'Erro ao criar abastecimento', error);
      this.absMesCache = this.absMesCache.filter((a) => a.id !== tempId);
      this.reconstruirTimelineDoCache();
      this.recalcularResumoDoCache();
      if (payload.odometro > odometroAnterior) {
        this.patchOdometroLocal(payload.id_veiculo, odometroAnterior);
      }
      this.alertaService.erro(
        'Sincronização',
        'Não foi possível salvar o abastecimento. A UI foi revertida.',
      );
      return;
    }

    const real = this.normalizarAbastecimento(data as Record<string, unknown>);
    this.substituirEventoTemp(`abs-${tempId}`, this.mapAbastecimento(real));
    this.absMesCache = this.absMesCache.map((a) =>
      a.id === tempId ? real : a,
    );

    if (payload.odometro > odometroAnterior) {
      void this.persistirOdometroNoBanco(payload.id_veiculo, payload.odometro);
    }

    this.invalidarRelatorioSeMesmoVeiculo(payload.id_veiculo, payload.data);
    this.dadosMudaram();
  }

  /** @deprecated Prefira `registrarAbastecimentoOtimista`. */
  async criarAbastecimento(
    payload: AbastecimentoCreate,
  ): Promise<Abastecimento | null> {
    const { data, error } = await supabase
      .from('Abastecimentos')
      .insert([
        {
          ...payload,
          completou_tanque: payload.completou_tanque ?? false,
        },
      ])
      .select('*')
      .single();

    if (error || !data) {
      registrarErro('veiculos', 'Erro ao criar abastecimento', error);
      return null;
    }

    const criado = this.normalizarAbastecimento(data as Record<string, unknown>);
    this.ultimoValorLitroCache.set(payload.id_veiculo, criado.valor_litro);
    return criado;
  }

  /** `registro` ajuda a acertar o km quando o item não está no mês aberto. */
  async deletarAbastecimento(id: number, registro?: Abastecimento): Promise<boolean> {
    // Item ainda não sincronizado: cancela o persist e remove só da UI
    if (id < 0) {
      this.tempsCancelados.add(id);
      this.absMesCache = this.absMesCache.filter((a) => a.id !== id);
      this.reconstruirTimelineDoCache();
      this.recalcularResumoDoCache();
      return true;
    }

    const removido = this.absMesCache.find((a) => a.id === id);
    if (removido) {
      this.absMesCache = this.absMesCache.filter((a) => a.id !== id);
      this.reconstruirTimelineDoCache();
      this.recalcularResumoDoCache();
    }

    const { error } = await supabase
      .from('Abastecimentos')
      .delete()
      .eq('id', id);

    if (error) {
      registrarErro('veiculos', 'Erro ao excluir abastecimento', error);
      if (removido) {
        this.absMesCache = [removido, ...this.absMesCache];
        this.reconstruirTimelineDoCache();
        this.recalcularResumoDoCache();
      }
      return false;
    }

    this.invalidarRelatorioAtual();
    const alvo = removido ?? registro;
    if (alvo) void this.reajustarOdometroAposExclusao(alvo.id_veiculo, alvo.odometro);
    this.dadosMudaram();
    return true;
  }

  // ─── Manutenções ───────────────────────────────────────────

  async registrarManutencaoOtimista(
    payload: ManutencaoCreate,
  ): Promise<{ ok: boolean; evento?: EventoTimeline }> {
    const tempId = -Date.now();
    const tipos = this.tiposServico();
    const temp: ManutencaoDetalhada = {
      id: tempId,
      id_veiculo: payload.id_veiculo,
      data: payload.data,
      odometro: payload.odometro,
      valor_total: payload.valor_total,
      oficina: payload.oficina ?? null,
      observacoes: payload.observacoes ?? null,
      servicos: payload.servicos.map((s) => ({
        id_manutencao: tempId,
        id_tipo_servico: s.id_tipo_servico,
        valor_servico: s.valor_servico,
        tipo_servico: {
          id: s.id_tipo_servico,
          nome:
            tipos.find((t) => t.id === s.id_tipo_servico)?.nome || 'Serviço',
        },
      })),
    };

    const evento = this.mapManutencao(temp);
    if (this.eventoPertenceAoContextoAtual(evento)) {
      this.manMesCache = [temp, ...this.manMesCache];
      this.reconstruirTimelineDoCache();
      this.recalcularResumoDoCache();
    }

    const veiculo = this.veiculoAtivo();
    const odometroAnterior = Number(veiculo?.odometro_base || 0);
    if (veiculo && payload.odometro > odometroAnterior) {
      this.patchOdometroLocal(veiculo.id, payload.odometro);
    }

    void this.persistirManutencaoEmBackground(
      payload,
      tempId,
      odometroAnterior,
    );

    return { ok: true, evento };
  }

  private async persistirManutencaoEmBackground(
    payload: ManutencaoCreate,
    tempId: number,
    odometroAnterior: number,
  ): Promise<void> {
    const { servicos, ...manutencao } = payload;

    const { data, error } = await supabase
      .from('Manutencoes')
      .insert([manutencao])
      .select('*')
      .single();

    if (this.tempsCancelados.has(tempId)) {
      this.tempsCancelados.delete(tempId);
      if (data?.id != null) {
        const idReal = Number(data.id);
        await supabase
          .from('Manutencao_Servicos')
          .delete()
          .eq('id_manutencao', idReal);
        await supabase.from('Manutencoes').delete().eq('id', idReal);
      }
      void this.reajustarOdometroAposExclusao(payload.id_veiculo, payload.odometro);
      return;
    }

    if (error || !data) {
      registrarErro('veiculos', 'Erro ao criar manutenção', error);
      this.rollbackManutencaoTemp(tempId, payload, odometroAnterior);
      this.alertaService.erro(
        'Sincronização',
        'Não foi possível salvar a manutenção. A UI foi revertida.',
      );
      return;
    }

    const idManutencao = Number((data as ManutencaoDetalhada).id);

    if (servicos?.length) {
      const linhas = servicos.map((s) => ({
        id_manutencao: idManutencao,
        id_tipo_servico: s.id_tipo_servico,
        valor_servico: s.valor_servico,
      }));

      const { error: erroServicos } = await supabase
        .from('Manutencao_Servicos')
        .insert(linhas);

      if (erroServicos) {
        registrarErro('veiculos', 'Erro ao vincular serviços', erroServicos);
        await supabase.from('Manutencoes').delete().eq('id', idManutencao);
        this.rollbackManutencaoTemp(tempId, payload, odometroAnterior);
        this.alertaService.erro(
          'Sincronização',
          'Não foi possível salvar os serviços. A UI foi revertida.',
        );
        return;
      }
    }

    // Cancelado entre insert da OS e dos serviços
    if (this.tempsCancelados.has(tempId)) {
      this.tempsCancelados.delete(tempId);
      await supabase
        .from('Manutencao_Servicos')
        .delete()
        .eq('id_manutencao', idManutencao);
      await supabase.from('Manutencoes').delete().eq('id', idManutencao);
      void this.reajustarOdometroAposExclusao(payload.id_veiculo, payload.odometro);
      return;
    }

    const tipos = this.tiposServico();
    const real: ManutencaoDetalhada = {
      ...this.normalizarManutencao(data as Record<string, unknown>),
      servicos: servicos.map((s) => ({
        id_manutencao: idManutencao,
        id_tipo_servico: s.id_tipo_servico,
        valor_servico: s.valor_servico,
        tipo_servico: {
          id: s.id_tipo_servico,
          nome:
            tipos.find((t) => t.id === s.id_tipo_servico)?.nome || 'Serviço',
        },
      })),
    };

    this.substituirEventoTemp(`man-${tempId}`, this.mapManutencao(real));
    this.manMesCache = this.manMesCache.map((m) =>
      m.id === tempId ? real : m,
    );

    if (payload.odometro > odometroAnterior) {
      void this.persistirOdometroNoBanco(payload.id_veiculo, payload.odometro);
    }

    this.invalidarRelatorioSeMesmoVeiculo(payload.id_veiculo, payload.data);
    this.dadosMudaram();
  }

  private rollbackManutencaoTemp(
    tempId: number,
    payload: ManutencaoCreate,
    odometroAnterior: number,
  ): void {
    this.manMesCache = this.manMesCache.filter((m) => m.id !== tempId);
    this.reconstruirTimelineDoCache();
    this.recalcularResumoDoCache();
    if (payload.odometro > odometroAnterior) {
      this.patchOdometroLocal(payload.id_veiculo, odometroAnterior);
    }
  }

  /** @deprecated Prefira `registrarManutencaoOtimista`. */
  async criarManutencao(
    payload: ManutencaoCreate,
  ): Promise<ManutencaoDetalhada | null> {
    const { servicos, ...manutencao } = payload;

    const { data, error } = await supabase
      .from('Manutencoes')
      .insert([manutencao])
      .select('*')
      .single();

    if (error || !data) {
      registrarErro('veiculos', 'Erro ao criar manutenção', error);
      return null;
    }

    const idManutencao = Number((data as ManutencaoDetalhada).id);

    if (servicos?.length) {
      const linhas = servicos.map((s) => ({
        id_manutencao: idManutencao,
        id_tipo_servico: s.id_tipo_servico,
        valor_servico: s.valor_servico,
      }));

      const { error: erroServicos } = await supabase
        .from('Manutencao_Servicos')
        .insert(linhas);

      if (erroServicos) {
        registrarErro('veiculos', 'Erro ao vincular serviços', erroServicos);
        await supabase.from('Manutencoes').delete().eq('id', idManutencao);
        return null;
      }
    }

    return this.normalizarManutencao(data as Record<string, unknown>);
  }

  /** `registro` ajuda a acertar o km quando o item não está no mês aberto. */
  async deletarManutencao(id: number, registro?: ManutencaoDetalhada): Promise<boolean> {
    if (id < 0) {
      this.tempsCancelados.add(id);
      this.manMesCache = this.manMesCache.filter((m) => m.id !== id);
      this.reconstruirTimelineDoCache();
      this.recalcularResumoDoCache();
      return true;
    }

    const removida = this.manMesCache.find((m) => m.id === id);
    if (removida) {
      this.manMesCache = this.manMesCache.filter((m) => m.id !== id);
      this.reconstruirTimelineDoCache();
      this.recalcularResumoDoCache();
    }

    const { error: erroServicos } = await supabase
      .from('Manutencao_Servicos')
      .delete()
      .eq('id_manutencao', id);

    if (erroServicos) {
      registrarErro('veiculos', 'Erro ao limpar serviços', erroServicos);
      if (removida) {
        this.manMesCache = [removida, ...this.manMesCache];
        this.reconstruirTimelineDoCache();
        this.recalcularResumoDoCache();
      }
      return false;
    }

    const { error } = await supabase.from('Manutencoes').delete().eq('id', id);
    if (error) {
      registrarErro('veiculos', 'Erro ao excluir manutenção', error);
      if (removida) {
        this.manMesCache = [removida, ...this.manMesCache];
        this.reconstruirTimelineDoCache();
        this.recalcularResumoDoCache();
      }
      return false;
    }

    this.invalidarRelatorioAtual();
    const alvo = removida ?? registro;
    if (alvo) void this.reajustarOdometroAposExclusao(alvo.id_veiculo, alvo.odometro);
    this.dadosMudaram();
    return true;
  }

  /**
   * Edita um abastecimento já salvo (espera o banco responder).
   * Depois recarrega o mês aberto e ajusta o km do veículo.
   */
  async atualizarAbastecimento(id: number, payload: AbastecimentoCreate, original?: Abastecimento): Promise<boolean> {
    if (id < 0) return false;
    const anterior = this.absMesCache.find((a) => a.id === id) ?? original ?? null;
    const { id_veiculo, ...campos } = payload;
    const { error } = await supabase
      .from('Abastecimentos')
      .update({ ...campos, completou_tanque: payload.completou_tanque ?? false })
      .eq('id', id)
      .eq('id_veiculo', id_veiculo);

    if (error) {
      registrarErro('veiculos', 'Erro ao editar abastecimento', error);
      return false;
    }
    this.ultimoValorLitroCache.delete(id_veiculo);
    await this.depoisDeEditar(id_veiculo, payload.odometro, anterior?.odometro ?? null);
    return true;
  }

  /**
   * Edita uma manutenção já salva. Os serviços são acertados um a um
   * (remove os desmarcados, atualiza valores, inclui os novos).
   */
  async atualizarManutencao(id: number, payload: ManutencaoCreate, original?: ManutencaoDetalhada): Promise<boolean> {
    if (id < 0) return false;
    const anterior = this.manMesCache.find((m) => m.id === id) ?? original ?? null;
    const { servicos, id_veiculo, ...campos } = payload;

    const { error } = await supabase.from('Manutencoes').update(campos).eq('id', id).eq('id_veiculo', id_veiculo);
    if (error) {
      registrarErro('veiculos', 'Erro ao editar manutenção', error);
      return false;
    }

    const { data: atuais, error: erroLer } = await supabase
      .from('Manutencao_Servicos')
      .select('id_tipo_servico, valor_servico')
      .eq('id_manutencao', id);
    if (erroLer) {
      registrarErro('veiculos', 'Erro ao ler serviços da manutenção', erroLer);
      return false;
    }

    const antes = new Map((atuais ?? []).map((s) => [Number(s.id_tipo_servico), Number(s.valor_servico)]));
    const depois = new Map(servicos.map((s) => [s.id_tipo_servico, s.valor_servico]));
    const removidos = [...antes.keys()].filter((t) => !depois.has(t));
    const novos = servicos.filter((s) => !antes.has(s.id_tipo_servico));
    const alterados = servicos.filter((s) => antes.has(s.id_tipo_servico) && antes.get(s.id_tipo_servico) !== s.valor_servico);

    const passos = [
      ...(removidos.length
        ? [supabase.from('Manutencao_Servicos').delete().eq('id_manutencao', id).in('id_tipo_servico', removidos)]
        : []),
      ...alterados.map((s) =>
        supabase
          .from('Manutencao_Servicos')
          .update({ valor_servico: s.valor_servico })
          .eq('id_manutencao', id)
          .eq('id_tipo_servico', s.id_tipo_servico),
      ),
      ...(novos.length
        ? [
            supabase.from('Manutencao_Servicos').insert(
              novos.map((s) => ({ id_manutencao: id, id_tipo_servico: s.id_tipo_servico, valor_servico: s.valor_servico })),
            ),
          ]
        : []),
    ];
    const resultados = await Promise.all(passos);
    const falha = resultados.find((r) => r.error);
    await this.depoisDeEditar(id_veiculo, payload.odometro, anterior?.odometro ?? null);
    if (falha?.error) {
      registrarErro('veiculos', 'Erro ao editar serviços da manutenção', falha.error);
      return false;
    }
    return true;
  }

  /** Recarrega o mês aberto e acerta o km do veículo depois de uma edição. */
  private async depoisDeEditar(idVeiculo: number, odometroNovo: number, odometroAntigo: number | null): Promise<void> {
    this.invalidarRelatorioAtual();
    this.dadosMudaram();
    const veiculo = this.veiculos().find((v) => v.id === idVeiculo);
    const base = Number(veiculo?.odometro_base ?? 0);
    if (veiculo && odometroNovo > base) {
      this.patchOdometroLocal(idVeiculo, odometroNovo);
      await this.persistirOdometroNoBanco(idVeiculo, odometroNovo);
    } else if (odometroAntigo != null && odometroAntigo > odometroNovo) {
      await this.reajustarOdometroAposExclusao(idVeiculo, odometroAntigo);
    }
    const ctx = this.contextoMes;
    if (ctx && ctx.idVeiculo === idVeiculo) {
      await this.carregarTimelineEResumo(ctx.idVeiculo, ctx.mes, ctx.ano, true);
    }
  }

  // ─── Timeline + resumo do mês ──────────────────────────────

  /**
   * Carrega gastos do mês (escopo Dashboard) + monta timeline paginada.
   * Manutenções vêm com join `Manutencao_Servicos` + `TiposServico` (sem N+1).
   * Cache: não reconsulta se o mesmo mês/veículo já estiver em memória.
   */
  async carregarTimelineEResumo(
    idVeiculo: number,
    mes: number,
    ano: number,
    forceRefresh = false,
  ): Promise<EventoTimeline[]> {
    const mesmoContexto =
      this.contextoMes?.idVeiculo === idVeiculo &&
      this.contextoMes?.mes === mes &&
      this.contextoMes?.ano === ano;

    if (mesmoContexto && !forceRefresh) {
      this.publicarPaginaTimeline(
        Math.max(this.timelineVisiveis, TIMELINE_PAGE_SIZE),
      );
      return this.timeline();
    }

    this.beginLoad();
    const seq = ++this.loadTimelineSeq;
    try {
      const inicio = this.formatarData(ano, mes, 1);
      const fim = this.formatarData(ano, mes, new Date(ano, mes, 0).getDate());

      const [absRes, manRes] = await Promise.all([
        supabase
          .from('Abastecimentos')
          .select('*')
          .eq('id_veiculo', idVeiculo)
          .gte('data', inicio)
          .lte('data', fim)
          .order('data', { ascending: false })
          .order('odometro', { ascending: false }),
        supabase
          .from('Manutencoes')
          .select(
            `
            *,
            Manutencao_Servicos (
              id_manutencao,
              id_tipo_servico,
              valor_servico,
              TiposServico ( id, nome )
            )
          `,
          )
          .eq('id_veiculo', idVeiculo)
          .gte('data', inicio)
          .lte('data', fim)
          .order('data', { ascending: false })
          .order('odometro', { ascending: false }),
      ]);

      // Resposta stale (usuário trocou mês/veículo enquanto carregava)
      if (seq !== this.loadTimelineSeq) {
        return this.timeline();
      }

      if (absRes.error) {
        registrarErro('veiculos', 'Erro abastecimentos', absRes.error);
      }
      if (manRes.error) {
        registrarErro('veiculos', 'Erro manutenções', manRes.error);
      }

      this.absMesCache = (absRes.data ?? []).map((a) =>
        this.normalizarAbastecimento(a as Record<string, unknown>),
      );
      this.manMesCache = (manRes.data ?? []).map((m) =>
        this.normalizarManutencao(m as Record<string, unknown>),
      );

      const eventos = this.montarEventosMes(
        this.absMesCache,
        this.manMesCache,
      );

      this.contextoMes = { idVeiculo, mes, ano };
      this.timelineMesCompleta = eventos;
      this.relatorioCacheValido = false;
      this.recalcularResumoDoCache();
      this.publicarPaginaTimeline(TIMELINE_PAGE_SIZE);

      const ultimoAbs = this.absMesCache[0];
      if (ultimoAbs?.valor_litro > 0) {
        this.ultimoValorLitroCache.set(idVeiculo, ultimoAbs.valor_litro);
      }

      return this.timeline();
    } finally {
      if (seq === this.loadTimelineSeq) {
        this.endLoad();
      } else {
        this.loadsEmAndamento = Math.max(0, this.loadsEmAndamento - 1);
        this.carregando.set(this.loadsEmAndamento > 0);
      }
    }
  }

  /** Expõe mais itens da timeline já cacheada (sem nova ida ao banco). */
  carregarMaisTimeline(): void {
    if (!this.timelineTemMais() || this.carregandoMaisTimeline()) return;
    this.carregandoMaisTimeline.set(true);
    try {
      this.publicarPaginaTimeline(this.timelineVisiveis + TIMELINE_PAGE_SIZE);
    } finally {
      this.carregandoMaisTimeline.set(false);
    }
  }

  /**
   * Relatório do mês: totais filtrados no servidor.
   * Consumo (km/L) usa lookback limitado de abastecimentos (não o histórico inteiro).
   */
  async carregarRelatorio(
    idVeiculo: number,
    mes: number,
    ano: number,
    forceRefresh = false,
  ): Promise<RelatorioVeiculo> {
    const inicio = this.formatarData(ano, mes, 1);
    const fim = this.formatarData(ano, mes, new Date(ano, mes, 0).getDate());

    const atual = this.relatorio();
    if (
      !forceRefresh &&
      atual &&
      this.contextoMes?.idVeiculo === idVeiculo &&
      this.contextoMes?.mes === mes &&
      this.contextoMes?.ano === ano &&
      this.relatorioCacheValido
    ) {
      return atual;
    }

    this.carregandoRelatorio.set(true);
    const seq = ++this.loadRelatorioSeq;
    try {
      const [absPeriodoRes, absLookbackRes, manRes] = await Promise.all([
        supabase
          .from('Abastecimentos')
          .select('*')
          .eq('id_veiculo', idVeiculo)
          .gte('data', inicio)
          .lte('data', fim)
          .order('odometro', { ascending: true })
          .order('data', { ascending: true }),
        supabase
          .from('Abastecimentos')
          .select('*')
          .eq('id_veiculo', idVeiculo)
          .lte('data', fim)
          .order('odometro', { ascending: false })
          .order('data', { ascending: false })
          .limit(RELATORIO_ABS_LOOKBACK),
        supabase
          .from('Manutencoes')
          .select(
            `
            *,
            Manutencao_Servicos (
              id_manutencao,
              id_tipo_servico,
              valor_servico,
              TiposServico ( id, nome )
            )
          `,
          )
          .eq('id_veiculo', idVeiculo)
          .gte('data', inicio)
          .lte('data', fim)
          .order('data', { ascending: true }),
      ]);

      if (seq !== this.loadRelatorioSeq) {
        return (
          this.relatorio() ?? {
            combustivel: {
              totalGasto: 0,
              totalLitros: 0,
              mediaPrecoLitro: 0,
              qtdAbastecimentos: 0,
              consumoMedioKmL: null,
              custoMedioPorKm: null,
              melhorConsumo: null,
              piorConsumo: null,
              trechos: [],
              kmPercorridosEstimados: 0,
            },
            manutencao: {
              totalGasto: 0,
              qtdServicos: 0,
              qtdManutencoes: 0,
              porCategoria: [],
            },
            totalGeral: 0,
          }
        );
      }

      if (absPeriodoRes.error) {
        registrarErro('veiculos', 'Erro relatório combustível', absPeriodoRes.error);
      }
      if (absLookbackRes.error) {
        registrarErro('veiculos', 'Erro lookback combustível', absLookbackRes.error);
      }
      if (manRes.error) {
        registrarErro('veiculos', 'Erro relatório manutenção', manRes.error);
      }

      const absPeriodo = (absPeriodoRes.data ?? []).map((a) =>
        this.normalizarAbastecimento(a as Record<string, unknown>),
      );
      const lookback = (absLookbackRes.data ?? [])
        .map((a) => this.normalizarAbastecimento(a as Record<string, unknown>))
        .reverse();
      const manPeriodo = (manRes.data ?? []).map((m) =>
        this.normalizarManutencao(m as Record<string, unknown>),
      );

      const combustivel = montarRelatorioCombustivel(
        lookback,
        absPeriodo,
        inicio,
        fim,
      );
      const manutencao = this.montarRelatorioManutencao(manPeriodo);

      const relatorio: RelatorioVeiculo = {
        combustivel,
        manutencao,
        totalGeral: combustivel.totalGasto + manutencao.totalGasto,
      };
      this.relatorio.set(relatorio);
      this.relatorioCacheValido = true;
      return relatorio;
    } finally {
      if (seq === this.loadRelatorioSeq) {
        this.carregandoRelatorio.set(false);
      }
    }
  }

  private relatorioCacheValido = false;

  // ─── Helpers de estado local ───────────────────────────────

  private publicarPaginaTimeline(qtd: number): void {
    this.timelineVisiveis = Math.min(qtd, this.timelineMesCompleta.length);
    const pagina = this.timelineMesCompleta.slice(0, this.timelineVisiveis);
    this.atualizarTimelineVisivel(pagina);
    this.timelineTemMais.set(
      this.timelineVisiveis < this.timelineMesCompleta.length,
    );
  }

  private montarEventosMes(
    abastecimentos: Abastecimento[],
    manutencoes: ManutencaoDetalhada[],
  ): EventoTimeline[] {
    return [
      ...abastecimentos.map((a) => this.mapAbastecimento(a)),
      ...manutencoes.map((m) => this.mapManutencao(m)),
    ].sort((a, b) => {
      const byDate = b.data.localeCompare(a.data);
      if (byDate !== 0) return byDate;
      return (b.odometro || 0) - (a.odometro || 0);
    });
  }

  /** Atualiza odômetro no banco sem reaplicar patch otimista (já feito). */
  private async persistirOdometroNoBanco(
    id: number,
    odometro: number,
  ): Promise<void> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return;

    const { error } = await supabase
      .from('Veiculos')
      .update({ odometro_base: odometro })
      .eq('id', id)
      .eq('id_usuario', userId);

    if (error) {
      registrarErro('veiculos', 'Erro ao sincronizar odômetro', error);
    }
  }

  private reconstruirTimelineDoCache(): void {
    this.timelineMesCompleta = this.montarEventosMes(
      this.absMesCache,
      this.manMesCache,
    );
    this.publicarPaginaTimeline(
      Math.max(this.timelineVisiveis, TIMELINE_PAGE_SIZE),
    );
  }

  private eventoPertenceAoContextoAtual(evento: EventoTimeline): boolean {
    if (!this.contextoMes) return false;
    const raw = evento.raw as Abastecimento | ManutencaoDetalhada;
    if (raw.id_veiculo !== this.contextoMes.idVeiculo) return false;
    const [y, m] = evento.data.split('-').map(Number);
    return y === this.contextoMes.ano && m === this.contextoMes.mes;
  }

  private substituirEventoTemp(
    idTemp: string,
    eventoReal: EventoTimeline,
  ): void {
    this.timelineMesCompleta = this.timelineMesCompleta.map((e) =>
      e.id === idTemp ? eventoReal : e,
    );
    this.publicarPaginaTimeline(
      Math.max(this.timelineVisiveis, TIMELINE_PAGE_SIZE),
    );
  }

  private removerEventoTemp(id: string): void {
    this.timelineMesCompleta = this.timelineMesCompleta.filter(
      (e) => e.id !== id,
    );
    this.publicarPaginaTimeline(
      Math.max(this.timelineVisiveis, TIMELINE_PAGE_SIZE),
    );
  }

  private recalcularResumoDoCache(): void {
    this.calcularResumoMes(this.absMesCache, this.manMesCache);
  }

  private resetCacheMes(): void {
    this.contextoMes = null;
    this.timelineMesCompleta = [];
    this.absMesCache = [];
    this.manMesCache = [];
    this.timelineVisiveis = 0;
    this.timelineTemMais.set(false);
    this.relatorioCacheValido = false;
  }

  private invalidarRelatorioAtual(): void {
    this.relatorioCacheValido = false;
  }

  private invalidarRelatorioSeMesmoVeiculo(
    idVeiculo: number,
    data: string,
  ): void {
    if (!this.contextoMes || this.contextoMes.idVeiculo !== idVeiculo) {
      this.relatorioCacheValido = false;
      return;
    }
    const [y, m] = data.split('-').map(Number);
    if (y === this.contextoMes.ano && m === this.contextoMes.mes) {
      this.relatorioCacheValido = false;
    }
  }

  private patchVeiculoLocal(id: number, patch: Partial<Veiculo>): void {
    const lista = this.veiculos().map((v) =>
      v.id === id ? { ...v, ...patch } : v,
    );
    this.atualizarVeiculos(lista);
    if (this.veiculoAtivo()?.id === id) {
      this.veiculoAtivo.set(lista.find((v) => v.id === id) ?? null);
    }
  }

  private resumoVazio(): ResumoGastosMes {
    return {
      total: 0,
      abastecimentos: 0,
      manutencoes: 0,
      litros: 0,
      mediaLitro: 0,
    };
  }

  private montarRelatorioManutencao(
    manutencoes: ManutencaoDetalhada[],
  ): RelatorioManutencao {
    const mapa = new Map<number, GastoPorCategoria>();
    let totalGasto = 0;
    let qtdServicos = 0;

    for (const man of manutencoes) {
      totalGasto += Number(man.valor_total || 0);
      for (const s of man.servicos ?? []) {
        qtdServicos += 1;
        const id = Number(s.id_tipo_servico);
        const nome = s.tipo_servico?.nome || 'Outros';
        const valor = Number(s.valor_servico || 0);
        const atual = mapa.get(id);
        if (atual) {
          atual.total += valor;
          atual.quantidade += 1;
        } else {
          mapa.set(id, {
            id_tipo_servico: id,
            nome,
            total: valor,
            percentual: 0,
            quantidade: 1,
          });
        }
      }
    }

    const totalCategorias = [...mapa.values()].reduce(
      (s, c) => s + c.total,
      0,
    );
    const porCategoria = [...mapa.values()]
      .map((c) => ({
        ...c,
        percentual:
          totalCategorias > 0 ? (c.total / totalCategorias) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);

    return {
      totalGasto,
      qtdServicos,
      qtdManutencoes: manutencoes.length,
      porCategoria,
    };
  }

  private calcularResumoMes(
    abastecimentos: Abastecimento[],
    manutencoes: ManutencaoDetalhada[],
  ): void {
    const totalAbs = abastecimentos.reduce(
      (s, a) => s + Number(a.valor_total || 0),
      0,
    );
    const totalMan = manutencoes.reduce(
      (s, m) => s + Number(m.valor_total || 0),
      0,
    );
    const litros = abastecimentos.reduce(
      (s, a) => s + Number(a.litros || 0),
      0,
    );
    const mediaLitro = litros > 0 ? totalAbs / litros : 0;

    this.resumoMes.set({
      total: totalAbs + totalMan,
      abastecimentos: totalAbs,
      manutencoes: totalMan,
      litros,
      mediaLitro,
    });
  }

  private mapAbastecimento(a: Abastecimento): EventoTimeline {
    return {
      id: `abs-${a.id}`,
      tipo: 'abastecimento',
      data: String(a.data).slice(0, 10),
      odometro: Number(a.odometro || 0),
      valor_total: Number(a.valor_total || 0),
      titulo: a.completou_tanque ? 'Tanque cheio' : 'Abastecimento',
      subtitulo: a.posto_combustivel
        ? `${a.posto_combustivel} · ${Number(a.litros).toFixed(1)} L`
        : `${Number(a.litros).toFixed(1)} L · R$ ${Number(a.valor_litro).toFixed(2)}/L`,
      refId: a.id,
      raw: a,
    };
  }

  private mapManutencao(m: ManutencaoDetalhada): EventoTimeline {
    const nomes =
      m.servicos
        ?.map((s) => s.tipo_servico?.nome)
        .filter(Boolean)
        .join(', ') || 'Serviço';

    return {
      id: `man-${m.id}`,
      tipo: 'manutencao',
      data: String(m.data).slice(0, 10),
      odometro: Number(m.odometro || 0),
      valor_total: Number(m.valor_total || 0),
      titulo: 'Manutenção',
      subtitulo: m.oficina ? `${nomes} · ${m.oficina}` : nomes,
      refId: m.id,
      raw: m,
    };
  }

  private normalizarVeiculo(raw: Veiculo | Record<string, unknown>): Veiculo {
    const r = raw as Record<string, unknown>;
    return {
      id: Number(r['id']),
      id_usuario: String(r['id_usuario'] ?? ''),
      nome: String(r['nome'] ?? ''),
      tipo: String(r['tipo'] ?? 'outro'),
      marca: (r['marca'] as string | null) ?? null,
      modelo: (r['modelo'] as string | null) ?? null,
      placa: (r['placa'] as string | null) ?? null,
      ano: r['ano'] != null ? Number(r['ano']) : null,
      odometro_base:
        r['odometro_base'] != null ? Number(r['odometro_base']) : null,
    };
  }

  private normalizarAbastecimento(
    raw: Record<string, unknown>,
  ): Abastecimento {
    return {
      id: Number(raw['id']),
      id_veiculo: Number(raw['id_veiculo']),
      data: String(raw['data'] ?? '').slice(0, 10),
      odometro: Number(raw['odometro'] ?? 0),
      valor_total: Number(raw['valor_total'] ?? 0),
      valor_litro: Number(raw['valor_litro'] ?? 0),
      litros: Number(raw['litros'] ?? 0),
      completou_tanque: Boolean(raw['completou_tanque']),
      posto_combustivel: (raw['posto_combustivel'] as string | null) ?? null,
    };
  }

  private normalizarManutencao(
    raw: Record<string, unknown>,
  ): ManutencaoDetalhada {
    const servicosRaw =
      raw['Manutencao_Servicos'] ?? raw['servicos'] ?? raw['manutencao_servicos'];
    const lista = Array.isArray(servicosRaw) ? servicosRaw : [];

    return {
      id: Number(raw['id']),
      id_veiculo: Number(raw['id_veiculo']),
      data: String(raw['data'] ?? '').slice(0, 10),
      odometro: Number(raw['odometro'] ?? 0),
      valor_total: Number(raw['valor_total'] ?? 0),
      oficina: (raw['oficina'] as string | null) ?? null,
      observacoes: (raw['observacoes'] as string | null) ?? null,
      servicos: lista.map((s: Record<string, unknown>) => {
        const tipo =
          s['TiposServico'] ?? s['tipo_servico'] ?? s['tipos_servico'];
        const tipoNorm = (Array.isArray(tipo) ? tipo[0] : tipo) as
          | { id: number; nome: string }
          | undefined;
        return {
          id_manutencao: Number(s['id_manutencao']),
          id_tipo_servico: Number(s['id_tipo_servico']),
          valor_servico: Number(s['valor_servico'] ?? 0),
          tipo_servico: tipoNorm
            ? { id: Number(tipoNorm.id), nome: String(tipoNorm.nome ?? '') }
            : undefined,
        };
      }),
    };
  }

  private formatarData(ano: number, mes: number, dia: number): string {
    return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  }

  private beginLoad(): void {
    this.loadsEmAndamento += 1;
    this.carregando.set(true);
  }

  private endLoad(): void {
    this.loadsEmAndamento = Math.max(0, this.loadsEmAndamento - 1);
    this.carregando.set(this.loadsEmAndamento > 0);
  }

  private atualizarVeiculos(lista: Veiculo[]): void {
    this.veiculosSubject.next(lista);
    this.veiculos.set(lista);
  }

  private atualizarTimelineVisivel(eventos: EventoTimeline[]): void {
    this.timelineSubject.next(eventos);
    this.timeline.set(eventos);
  }
}
