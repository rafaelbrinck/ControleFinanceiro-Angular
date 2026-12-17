import { Veiculo } from '@app/shared/models/veiculo';
import { FormVeiculo, formDoVeiculo, limparPlaca, payloadDoVeiculo, validarVeiculo } from './veiculos-cadastro';

const ok = (extra: Partial<FormVeiculo> = {}): FormVeiculo => ({
  nome: 'Landerzona',
  tipo: 'moto',
  marca: ' Yamaha ',
  modelo: '',
  placa: 'abc-1d23',
  ano: 2020,
  odometro_base: 34700,
  ...extra,
});

describe('veiculos-cadastro', () => {
  it('formulário novo e de edição', () => {
    expect(formDoVeiculo(null, 2026)).toEqual({ nome: '', tipo: 'carro', marca: '', modelo: '', placa: '', ano: 2026, odometro_base: null });
    const v = { id: 2, id_usuario: 'u', nome: 'Lander', tipo: 'moto', odometro_base: 100 } as Veiculo;
    expect(formDoVeiculo(v).odometro_base).toBe(100);
    expect(formDoVeiculo(v).ano).toBeNull();
  });

  it('placa limpa', () => {
    expect(limparPlaca('abc-1d23')).toBe('ABC1D23');
    expect(limparPlaca(' ')).toBe('');
  });

  it('aceita formulário certo', () => {
    expect(validarVeiculo(ok(), 34438, 2026)).toEqual([]);
    expect(validarVeiculo(ok({ odometro_base: 34438 }), 34438, 2026)).toEqual([]);
    expect(validarVeiculo(ok({ placa: '', ano: null, odometro_base: 0 }), null, 2026)).toEqual([]);
  });

  it('barra nome, placa, ano e km', () => {
    expect(validarVeiculo(ok({ nome: '  ' }), null, 2026).length).toBe(1);
    expect(validarVeiculo(ok({ placa: 'AB12' }), null, 2026).length).toBe(1);
    expect(validarVeiculo(ok({ ano: 2028 }), null, 2026).length).toBe(1);
    expect(validarVeiculo(ok({ odometro_base: null }), null, 2026).length).toBe(1);
    expect(validarVeiculo(ok({ odometro_base: 10.5 }), null, 2026).length).toBe(1);
  });

  it('km atual não fica abaixo do maior lançado', () => {
    const erros = validarVeiculo(ok({ odometro_base: 30000 }), 34438, 2026);
    expect(erros.length).toBe(1);
    expect(erros[0]).toContain('34.438');
  });

  it('payload apara e limpa', () => {
    expect(payloadDoVeiculo(ok())).toEqual({
      nome: 'Landerzona',
      tipo: 'moto',
      marca: 'Yamaha',
      modelo: null,
      placa: 'ABC1D23',
      ano: 2020,
      odometro_base: 34700,
    });
  });
});
