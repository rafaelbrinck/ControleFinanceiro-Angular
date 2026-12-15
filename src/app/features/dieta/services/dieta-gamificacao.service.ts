import { Injectable } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { DietaNivel, LancamentoXp, ProgressoNivel, ResumoGamificacao } from '@app/shared/models/dieta';
import { inicioSemanaLocal } from '../utils/dieta-datas';
import { RecursoDieta, buscarTodasPaginas } from './dieta-recurso';

/** XP e nível do usuário. Somente leitura: a concessão de XP é feita no banco. */
@Injectable({ providedIn: 'root' })
export class DietaGamificacaoService {
  readonly resumo = new RecursoDieta<ResumoGamificacao>(
    (id) => this.carregarResumo(id),
    'Não foi possível carregar seu nível e XP.',
  );

  limparEstado(): void {
    this.resumo.limpar();
  }

  private async carregarResumo(idUsuario: string): Promise<ResumoGamificacao> {
    const [niveisRes, lancamentos] = await Promise.all([
      supabase
        .from('dieta_niveis')
        .select('id, nivel, nome, xp_minimo, icone, descricao')
        .order('xp_minimo', { ascending: true }),
      // Saldo = soma das transações persistidas (agregações do PostgREST estão desabilitadas).
      buscarTodasPaginas<LancamentoXp>((de, ate) =>
        supabase
          .from('dieta_historico_xp')
          .select('id, pontos, origem, descricao, created_at')
          .eq('id_usuario', idUsuario)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(de, ate),
      ),
    ]);

    if (niveisRes.error) throw new Error(niveisRes.error.message);

    const niveis = (niveisRes.data ?? []) as DietaNivel[];
    const { total, semana } = somarXp(lancamentos);

    return {
      niveisConfigurados: niveis.length > 0,
      progresso: calcularProgressoNivel(total, niveis),
      recentes: lancamentos.slice(0, 5),
      xpSemana: semana,
    };
  }
}

/** Soma total e da semana atual (segunda a domingo, horário local). Exportado para testes. */
export function somarXp(lancamentos: Pick<LancamentoXp, 'pontos' | 'created_at'>[], agora: Date = new Date()) {
  const inicio = inicioSemanaLocal(agora).getTime();
  let total = 0;
  let semana = 0;
  for (const l of lancamentos) {
    const pts = Math.trunc(Number(l.pontos) || 0);
    total += pts;
    const t = new Date(l.created_at).getTime();
    if (t >= inicio && t <= agora.getTime()) semana += pts;
  }
  return { total, semana };
}

/** Cálculo puro (exportado para testes). `niveis` em ordem crescente de xp_minimo. */
export function calcularProgressoNivel(xpTotal: number, niveis: DietaNivel[]): ProgressoNivel {
  const xp = Math.max(0, xpTotal);
  let atual: DietaNivel | null = null;
  let proximo: DietaNivel | null = null;

  for (const n of niveis) {
    if (n.xp_minimo <= xp) atual = n;
    else {
      proximo = n;
      break;
    }
  }

  const base = atual?.xp_minimo ?? 0;
  let percentual = 100;
  if (proximo) {
    const faixa = proximo.xp_minimo - base;
    percentual = faixa > 0 ? Math.min(100, Math.max(0, ((xp - base) / faixa) * 100)) : 0;
  }

  return {
    xpTotal: xp,
    atual,
    proximo,
    xpParaProximo: proximo ? proximo.xp_minimo - xp : null,
    percentual: Math.round(percentual),
  };
}
