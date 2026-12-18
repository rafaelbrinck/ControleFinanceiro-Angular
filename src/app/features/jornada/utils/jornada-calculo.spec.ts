import { Jornada } from '@app/shared/models/jornada';
import {
  formatarDuracao,
  inicioDaSemana,
  minutosDoDia,
  montarDataHora,
  tipoSugerido,
  validarPontoManual,
  montarPeriodos,
  pausasDoDia,
  proximoTipo,
  resumoDoMes,
  rotuloDia,
  semanaDoDia,
} from './jornada-calculo';

const p = (dia: string, hora: string, tipo: 'Entrada' | 'Saida', id = `${dia}${hora}`): Jornada => ({
  id,
  tipo,
  created_at: new Date(`${dia}T${hora}:00`).toISOString(),
});

describe('jornada-calculo', () => {
  const agora = new Date('2026-12-16T15:30:00');

  it('pares entrada → saída e pausa', () => {
    const per = montarPeriodos([p('2026-12-15', '08:00', 'Entrada'), p('2026-12-15', '12:00', 'Saida'), p('2026-12-15', '13:00', 'Entrada'), p('2026-12-15', '17:30', 'Saida')], agora);
    expect(per.length).toBe(2);
    expect(minutosDoDia(per, '2026-12-15')).toBe(510);
    expect(pausasDoDia(per, '2026-12-15')).toEqual([60]);
  });

  it('entrada de hoje em aberto conta até agora; de ontem não conta', () => {
    const hoje = montarPeriodos([p('2026-12-16', '14:00', 'Entrada')], agora);
    expect(hoje[0].emAndamento).toBeTrue();
    expect(hoje[0].minutos).toBe(90);
    expect(proximoTipo(hoje)).toBe('Saida');

    const ontem = montarPeriodos([p('2026-12-15', '08:00', 'Entrada')], agora);
    expect(ontem[0].semSaida).toBeTrue();
    expect(ontem[0].minutos).toBe(0);
    expect(proximoTipo(ontem)).toBe('Entrada');
  });

  it('entrada repetida vale a primeira; saída solta é ignorada', () => {
    const per = montarPeriodos([p('2026-12-15', '07:50', 'Saida'), p('2026-12-15', '08:00', 'Entrada'), p('2026-12-15', '08:01', 'Entrada'), p('2026-12-15', '10:00', 'Saida')], agora);
    expect(per.length).toBe(1);
    expect(per[0].minutos).toBe(120);
  });

  it('virada da meia-noite conta no dia da entrada', () => {
    const per = montarPeriodos([p('2026-12-14', '22:00', 'Entrada'), p('2026-12-15', '02:00', 'Saida')], agora);
    expect(minutosDoDia(per, '2026-12-14')).toBe(240);
    expect(minutosDoDia(per, '2026-12-15')).toBe(0);
  });

  it('semana de segunda a domingo', () => {
    expect(inicioDaSemana('2026-12-16')).toBe('2026-12-14');
    expect(inicioDaSemana('2026-12-20')).toBe('2026-12-14');
    const sem = semanaDoDia(montarPeriodos([p('2026-12-15', '08:00', 'Entrada'), p('2026-12-15', '09:00', 'Saida')], agora), '2026-12-16');
    expect(sem.map((d) => d.letra).join('')).toBe('STQQSSD');
    expect(sem[1].minutos).toBe(60);
  });

  it('resumo do mês com média e maior dia', () => {
    const per = montarPeriodos([
      p('2026-12-01', '08:00', 'Entrada'), p('2026-12-01', '16:00', 'Saida'),
      p('2026-12-02', '08:00', 'Entrada'), p('2026-12-02', '12:00', 'Saida'),
      p('2026-11-30', '08:00', 'Entrada'), p('2026-11-30', '18:00', 'Saida'),
    ], agora);
    const r = resumoDoMes(per, '2026-12-10');
    expect(r.minutos).toBe(720);
    expect(r.diasTrabalhados).toBe(2);
    expect(r.mediaPorDia).toBe(360);
    expect(r.maiorDia).toEqual({ dia: '2026-12-01', minutos: 480 });
  });

  it('textos', () => {
    expect(formatarDuracao(125)).toBe('2h 05m');
    expect(rotuloDia('2026-12-16', '2026-12-16')).toBe('Hoje');
    expect(rotuloDia('2026-12-15', '2026-12-16')).toBe('Ontem');
    expect(rotuloDia('2026-12-14', '2026-12-16')).toBe('segunda, 14 dez');
  });

  it('ponto esquecido: data/hora e validação', () => {
    expect(montarDataHora('2026-12-15', '08:05')!.getHours()).toBe(8);
    expect(montarDataHora('2026-12-15', '25:00')).toBeNull();
    expect(montarDataHora('2026-02-30', '08:00')).toBeNull();
    const regs = [p('2026-12-15', '08:00', 'Entrada')];
    expect(validarPontoManual('2026-12-15', '17:00', regs, agora)).toBeNull();
    expect(validarPontoManual('2026-12-15', '08:00', regs, agora)).toContain('mesmo horário');
    expect(validarPontoManual('2026-12-16', '16:00', regs, agora)).toContain('futuro');
    expect(validarPontoManual('2026-10-01', '08:00', regs, agora)).toContain('31 dias');
    expect(validarPontoManual('', '08:00', regs, agora)).not.toBeNull();
  });

  it('tipo sugerido pelo dia', () => {
    const per = montarPeriodos([p('2026-12-15', '08:00', 'Entrada')], agora);
    expect(tipoSugerido(per, '2026-12-15')).toBe('Saida');
    expect(tipoSugerido(per, '2026-12-14')).toBe('Entrada');
  });
});
