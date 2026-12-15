import { Pipe, PipeTransform } from '@angular/core';

const formato = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
});

@Pipe({
  name: 'moeda',
})
export class MoedaPipe implements PipeTransform {
  /** Vazio para valor ausente ou zero (comportamento antigo); centavos preservados. */
  transform(valor: number | string | null | undefined): string {
    const n = Number(valor);
    if (valor == null || valor === '' || !Number.isFinite(n) || n === 0) {
      return '';
    }
    return formato.format(n);
  }
}
