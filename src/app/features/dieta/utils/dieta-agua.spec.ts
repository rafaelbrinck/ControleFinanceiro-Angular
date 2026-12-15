import { AguaRegistro } from '@app/shared/models/dieta';
import { formatarLitros, resumirAguaHoje, validarMetaAgua, validarMlAgua } from './dieta-agua';

const local = (d: number, h = 12, mi = 0) => new Date(2026, 11, d, h, mi);
const ag = (id: string, data: Date, ml: number): AguaRegistro => ({ id, data_registro: data.toISOString(), ml });

describe('Dieta — água', () => {
  it('soma só o dia de hoje, mais recente primeiro, com meta padrão de 2 L', () => {
    const r = resumirAguaHoje([ag('a', local(15, 8), 200), ag('b', local(15, 14), 500), ag('c', local(14, 20), 300)], null, local(15, 15));
    expect(r.totalMl).toBe(700);
    expect(r.registros.map((x) => x.id)).toEqual(['b', 'a']);
    expect(r.metaMl).toBe(2000);
    expect(r.metaDefinida).toBeFalse();
    expect(resumirAguaHoje([], 2500, local(15)).metaMl).toBe(2500);
  });

  it('formata em ml ou litros (pt-BR)', () => {
    expect(formatarLitros(250)).toBe('250 ml');
    expect(formatarLitros(1200)).toBe('1,2 L');
    expect(formatarLitros(2000)).toBe('2 L');
    expect(formatarLitros(2250)).toBe('2,25 L');
  });

  it('valida quantidade e meta', () => {
    expect(validarMlAgua(200)).toBeNull();
    expect(validarMlAgua(10)).not.toBeNull();
    expect(validarMlAgua(2500)).not.toBeNull();
    expect(validarMetaAgua(2000)).toBeNull();
    expect(validarMetaAgua(400)).not.toBeNull();
    expect(validarMetaAgua(7000)).not.toBeNull();
  });
});
