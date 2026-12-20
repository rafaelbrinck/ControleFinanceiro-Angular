import { TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { CHAVE_CORES, ESPERA_SALVAR_CONTA_MS, TemaService } from './tema.service';
import { EventoSessao, LeituraCores, PreferenciasRepositorio } from './preferencias.repositorio';

/** Conta de mentira: nada vai para o Supabase nos testes. */
class ContaFalsa {
  leitura: LeituraCores = { tipo: 'vazio' };
  salvos: Record<string, string>[] = [];
  aviso: ((e: EventoSessao) => void) | null = null;
  async carregarCores(): Promise<LeituraCores> {
    return this.leitura;
  }
  async salvarCores(cores: Record<string, string>): Promise<boolean> {
    this.salvos.push(cores);
    return true;
  }
  aoMudarSessao(aviso: (e: EventoSessao) => void): void {
    this.aviso = aviso;
  }
}

describe('TemaService', () => {
  const raiz = document.documentElement;
  let tema: TemaService;
  let conta: ContaFalsa;

  function limpar(): void {
    localStorage.removeItem(CHAVE_CORES);
    for (const nome of Array.from(raiz.style)) if (nome.startsWith('--tema-')) raiz.style.removeProperty(nome);
  }

  beforeEach(() => {
    limpar();
    conta = new ContaFalsa();
    TestBed.configureTestingModule({ providers: [{ provide: PreferenciasRepositorio, useValue: conta }] });
    tema = TestBed.inject(TemaService);
  });

  afterEach(limpar);

  it('sem nada salvo, não grava nada no <html> (usa os padrões do CSS)', () => {
    tema.iniciar();
    expect(raiz.style.getPropertyValue('--tema-negocios')).toBe('');
    expect(tema.temPersonalizacao()).toBeFalse();
    expect(tema.corEscolhida('casa')).toBe('#db2777');
  });

  it('ao escolher uma cor, aplica na hora, guarda no aparelho e depois grava na conta', fakeAsync(() => {
    tema.definir('negocios', '#0D9488');
    expect(raiz.style.getPropertyValue('--tema-negocios')).toBe('#0d9488');
    expect(raiz.style.getPropertyValue('--tema-negocios-rgb')).toBe('13, 148, 136');
    expect(raiz.style.getPropertyValue('--tema-casa')).toBe('');
    expect(JSON.parse(localStorage.getItem(CHAVE_CORES)!)).toEqual({ negocios: '#0d9488' });
    expect(conta.salvos).toEqual([]);
    tick(ESPERA_SALVAR_CONTA_MS);
    flushMicrotasks();
    expect(conta.salvos).toEqual([{ negocios: '#0d9488' }]);
    expect(tema.salvoNaConta()).toBeTrue();
  }));

  it('várias mudanças seguidas (seletor de cor) viram uma gravação só na conta', fakeAsync(() => {
    tema.definir('casa', '#111111');
    tick(200);
    tema.definir('casa', '#222222');
    tick(200);
    tema.definir('casa', '#9333ea');
    tick(ESPERA_SALVAR_CONTA_MS);
    expect(conta.salvos).toEqual([{ casa: '#9333ea' }]);
  }));

  it('ao abrir o app, usa a cópia do aparelho', () => {
    localStorage.setItem(CHAVE_CORES, JSON.stringify({ casa: '#9333ea' }));
    tema.iniciar();
    expect(raiz.style.getPropertyValue('--tema-casa')).toBe('#9333ea');
  });

  it('ao entrar na conta, as cores da conta vencem e vão para o aparelho', fakeAsync(() => {
    localStorage.setItem(CHAVE_CORES, JSON.stringify({ casa: '#9333ea' }));
    tema.iniciar();
    conta.leitura = { tipo: 'ok', cores: { negocios: '#e11d48' } };
    conta.aviso!('entrou');
    flushMicrotasks();
    expect(raiz.style.getPropertyValue('--tema-negocios')).toBe('#e11d48');
    expect(raiz.style.getPropertyValue('--tema-casa')).toBe('');
    expect(JSON.parse(localStorage.getItem(CHAVE_CORES)!)).toEqual({ negocios: '#e11d48' });
    expect(tema.salvoNaConta()).toBeTrue();
  }));

  it('conta ainda vazia: leva para a conta as cores escolhidas no aparelho', fakeAsync(() => {
    localStorage.setItem(CHAVE_CORES, JSON.stringify({ dieta: '#2563eb' }));
    tema.iniciar();
    conta.aviso!('entrou');
    flushMicrotasks();
    expect(conta.salvos).toEqual([{ dieta: '#2563eb' }]);
  }));

  it('tabela ainda não criada: continua só no aparelho, sem perder a cor', fakeAsync(() => {
    localStorage.setItem(CHAVE_CORES, JSON.stringify({ dieta: '#2563eb' }));
    tema.iniciar();
    conta.leitura = { tipo: 'indisponivel' };
    conta.aviso!('entrou');
    flushMicrotasks();
    expect(raiz.style.getPropertyValue('--tema-dieta')).toBe('#2563eb');
    expect(tema.salvoNaConta()).toBeFalse();
  }));

  it('uma leitura antiga da conta não desfaz uma escolha feita enquanto carregava', fakeAsync(() => {
    tema.iniciar();
    let responder!: (l: LeituraCores) => void;
    conta.carregarCores = () => new Promise((r) => (responder = r));
    void tema.sincronizarComConta();
    tema.definir('casa', '#0284c7');
    responder({ tipo: 'ok', cores: { casa: '#475569' } });
    flushMicrotasks();
    expect(raiz.style.getPropertyValue('--tema-casa')).toBe('#0284c7');
    tick(ESPERA_SALVAR_CONTA_MS);
  }));

  it('ao sair da conta, o aparelho volta às cores padrão', fakeAsync(() => {
    tema.iniciar();
    tema.definir('veiculos', '#e11d48');
    conta.aviso!('saiu');
    tick(ESPERA_SALVAR_CONTA_MS);
    expect(raiz.style.getPropertyValue('--tema-veiculos')).toBe('');
    expect(localStorage.getItem(CHAVE_CORES)).toBeNull();
    expect(conta.salvos).toEqual([]);
  }));

  it('ignora o que estiver salvo com defeito e cor inválida', () => {
    localStorage.setItem(CHAVE_CORES, '{quebrado');
    tema.iniciar();
    tema.definir('casa', 'vermelho');
    expect(tema.temPersonalizacao()).toBeFalse();
  });

  it('"Voltar ao padrão" tira a cor do <html>, do aparelho e da conta', fakeAsync(() => {
    tema.definir('veiculos', '#e11d48');
    tema.definir('dieta', '#2563eb');
    tema.voltarAoPadrao('veiculos');
    expect(raiz.style.getPropertyValue('--tema-veiculos')).toBe('');
    expect(JSON.parse(localStorage.getItem(CHAVE_CORES)!)).toEqual({ dieta: '#2563eb' });
    tema.voltarTodas();
    expect(raiz.style.getPropertyValue('--tema-dieta')).toBe('');
    expect(localStorage.getItem(CHAVE_CORES)).toBeNull();
    tick(ESPERA_SALVAR_CONTA_MS);
    expect(conta.salvos).toEqual([{}]);
  }));
});
