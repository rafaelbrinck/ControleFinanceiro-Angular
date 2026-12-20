import { CategoriaFamilia } from './familia';

export interface Conta {
  id: number;
  created_at?: string;
  id_familia: number;
  id_criador: number;
  valor: number;
  data_vencimento: string;
  descricao: string;
  id_categoria: number;
  pago: boolean;
  is_fixa: boolean;
  pago_por?: number | null;
  id_grupo_parcelamento?: string | null;
  /** Linha digitável do boleto (47/48 dígitos) para copiar e pagar. */
  codigo_boleto?: string | null;
}

/** Conta enriquecida com dados de categoria para exibição. */
export interface ContaDetalhada extends Conta {
  categoria?: Pick<CategoriaFamilia, 'id' | 'nome' | 'cor'>;
}

export interface ContaCreate {
  id_familia: number;
  id_criador: number;
  valor: number;
  data_vencimento: string;
  descricao: string;
  id_categoria: number;
  pago?: boolean;
  is_fixa?: boolean;
  pago_por?: number | null;
  id_grupo_parcelamento?: string | null;
  codigo_boleto?: string | null;
}

export type ContaUpdate = Partial<
  Omit<ContaCreate, 'id_familia' | 'id_criador'>
> & {
  pago?: boolean;
  is_fixa?: boolean;
  pago_por?: number | null;
  id_grupo_parcelamento?: string | null;
};
