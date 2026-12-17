import { TipoVeiculo, Veiculo, VeiculoUpdate } from '@app/shared/models/veiculo';

// A fonte de ícones não tem moto (scooter e bicicleta não servem): moto usa o carro.
export const TIPOS_VEICULO: ReadonlyArray<{ valor: TipoVeiculo; rotulo: string; icone: string }> = [
  { valor: 'carro', rotulo: 'Carro', icone: 'bi-car-front' },
  { valor: 'moto', rotulo: 'Moto', icone: 'bi-car-front' },
  { valor: 'caminhao', rotulo: 'Caminhão', icone: 'bi-truck' },
  { valor: 'outro', rotulo: 'Outro', icone: 'bi-car-front' },
];

export function rotuloTipo(tipo: string | null | undefined): string {
  return TIPOS_VEICULO.find((t) => t.valor === tipo)?.rotulo ?? 'Veículo';
}

export function iconeTipo(tipo: string | null | undefined): string {
  return TIPOS_VEICULO.find((t) => t.valor === tipo)?.icone ?? 'bi-car-front';
}

/** Valores digitados no formulário do veículo. */
export interface FormVeiculo {
  nome: string;
  tipo: string;
  marca: string;
  modelo: string;
  placa: string;
  ano: number | null;
  odometro_base: number | null;
}

export function formDoVeiculo(v: Veiculo | null, anoAtual = new Date().getFullYear()): FormVeiculo {
  return {
    nome: v?.nome ?? '',
    tipo: v?.tipo ?? 'carro',
    marca: v?.marca ?? '',
    modelo: v?.modelo ?? '',
    placa: v?.placa ?? '',
    ano: v ? (v.ano ?? null) : anoAtual,
    odometro_base: v ? Number(v.odometro_base ?? 0) : null,
  };
}

/** Placa só com letras e números, em maiúsculas ("abc-1d23" → "ABC1D23"). */
export function limparPlaca(placa: string): string {
  return placa.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

/**
 * Confere o formulário. `maiorKmLancado` é o maior km já registrado em
 * abastecimentos/manutenções (null se não há ou não deu para ler): o km
 * atual não pode ficar abaixo dele.
 */
export function validarVeiculo(
  f: FormVeiculo,
  maiorKmLancado: number | null,
  anoAtual = new Date().getFullYear(),
): string[] {
  const erros: string[] = [];
  if (!f.nome.trim()) erros.push('Dê um nome para o veículo (ex.: "Carro da família").');
  if (f.nome.trim().length > 40) erros.push('O nome pode ter no máximo 40 letras.');
  if (!TIPOS_VEICULO.some((t) => t.valor === f.tipo)) erros.push('Escolha o tipo do veículo.');
  const placa = limparPlaca(f.placa);
  if (placa && placa.length !== 7) erros.push('A placa deve ter 7 letras e números (ex.: ABC1D23).');
  if (f.ano != null && (!Number.isInteger(f.ano) || f.ano < 1950 || f.ano > anoAtual + 1)) {
    erros.push(`O ano deve ficar entre 1950 e ${anoAtual + 1}.`);
  }
  const km = f.odometro_base;
  if (km == null || !Number.isInteger(km) || km < 0) {
    erros.push('Informe o km atual do painel (número inteiro, sem pontos).');
  } else if (maiorKmLancado != null && km < maiorKmLancado) {
    erros.push(
      `O km atual não pode ser menor que ${maiorKmLancado.toLocaleString('pt-BR')} km, o maior já lançado. ` +
        'Se esse lançamento está errado, corrija-o no Histórico.',
    );
  }
  return erros;
}

/** Dados para salvar (textos aparados; vazios viram null). */
export function payloadDoVeiculo(f: FormVeiculo): Required<VeiculoUpdate> {
  const texto = (s: string) => s.trim() || null;
  return {
    nome: f.nome.trim(),
    tipo: f.tipo,
    marca: texto(f.marca),
    modelo: texto(f.modelo),
    placa: limparPlaca(f.placa) || null,
    ano: f.ano ?? null,
    odometro_base: f.odometro_base ?? 0,
  };
}
