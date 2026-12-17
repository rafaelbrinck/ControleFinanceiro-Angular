import {
  MarcoOdometro,
  hojeISO,
  maiorOdometro,
  registroAnterior,
  registroPosterior,
  ultimoRegistro,
  validarRegistro,
} from './veiculos-validacao';

const HOJE = '2026-12-17';
const marcos: MarcoOdometro[] = [
  { data: '2026-12-01', odometro: 10000, tipo: 'abastecimento' },
  { data: '2026-12-08', odometro: 10500, tipo: 'manutencao' },
  { data: '2026-12-15', odometro: 11000, tipo: 'abastecimento' },
];

const abast = (data: string, odometro: number | null, valorLitro = 6) =>
  validarRegistro({ tipo: 'abastecimento', data, odometro, valorLitro }, marcos, HOJE);

describe('veiculos-validacao · vizinhos por data', () => {
  it('acha o registro de antes e o de depois', () => {
    expect(registroAnterior(marcos, '2026-12-10')!.odometro).toBe(10500);
    expect(registroPosterior(marcos, '2026-12-10')!.odometro).toBe(11000);
    expect(registroAnterior(marcos, '2026-11-01')).toBeNull();
    expect(registroPosterior(marcos, HOJE)).toBeNull();
  });

  it('último registro e maior km', () => {
    expect(ultimoRegistro(marcos)!.data).toBe('2026-12-15');
    expect(maiorOdometro(marcos)).toBe(11000);
    expect(maiorOdometro([])).toBeNull();
  });

  it('hoje no fuso local', () => {
    expect(hojeISO(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});

describe('veiculos-validacao · bloqueios', () => {
  it('lançamento normal passa sem erro nem aviso', () => {
    expect(abast(HOJE, 11400)).toEqual({ erros: [], avisos: [] });
  });

  it('data no futuro', () => {
    expect(abast('2026-12-18', 11400).erros).toContain('A data não pode ser depois de hoje.');
  });

  it('km vazio, zero ou quebrado', () => {
    expect(abast(HOJE, null).erros).toContain('Informe o km que aparece no painel.');
    expect(abast(HOJE, 0).erros).toContain('Informe o km que aparece no painel.');
    expect(abast(HOJE, 11400.5).erros).toContain('O km precisa ser um número inteiro.');
  });

  it('km menor que o registro anterior', () => {
    const r = abast(HOJE, 10900);
    expect(r.erros.length).toBe(1);
    expect(r.erros[0]).toContain('15/12/2026');
    expect(r.erros[0]).toContain('11.000 km');
  });

  it('abastecimento esquecido de dias atrás cabe entre os vizinhos', () => {
    expect(abast('2026-12-10', 10700)).toEqual({ erros: [], avisos: [] });
  });

  it('abastecimento esquecido com km maior que o registro seguinte é bloqueado', () => {
    const r = abast('2026-12-10', 11200);
    expect(r.erros.length).toBe(1);
    expect(r.erros[0]).toContain('Para uma data anterior');
  });

  it('mesmo dia de outro registro não trava por ordem', () => {
    expect(abast('2026-12-15', 10800).erros).toEqual([]);
  });
});

describe('veiculos-validacao · avisos', () => {
  it('km repetido de outro abastecimento', () => {
    expect(abast(HOJE, 11000).avisos[0]).toContain('Já existe um abastecimento com 11.000 km');
  });

  it('km igual a uma manutenção não avisa', () => {
    expect(abast('2026-12-09', 10500).avisos).toEqual([]);
  });

  it('salto grande de km', () => {
    expect(abast(HOJE, 13500).avisos[0]).toContain('2.500 km');
  });

  it('preço por litro fora do normal', () => {
    expect(abast(HOJE, 11400, 589).avisos[0]).toContain('por litro parece fora do normal');
    expect(abast(HOJE, 11400, 1.5).avisos.length).toBe(1);
  });

  it('manutenção não confere preço nem km repetido', () => {
    const r = validarRegistro({ tipo: 'manutencao', data: HOJE, odometro: 11000 }, marcos, HOJE);
    expect(r).toEqual({ erros: [], avisos: [] });
  });

  it('veículo sem registros: só exige data e km', () => {
    expect(validarRegistro({ tipo: 'abastecimento', data: HOJE, odometro: 5, valorLitro: 6 }, [], HOJE)).toEqual({
      erros: [],
      avisos: [],
    });
  });
});
