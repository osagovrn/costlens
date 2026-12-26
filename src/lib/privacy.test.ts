import { describe, expect, it } from 'vitest';
import { containsPii, normalizeAddressClient, scanPii, validateAddressClient } from './privacy';

describe('приватность адреса', () => {
  it('не считает номер карты телефоном', () => {
    const counts = scanPii('Карта: 4111 1111 1111 1111');
    expect(counts.card).toBe(1);
    expect(counts.phone).toBeUndefined();
  });
  it('находит телефон, email, ФИО и квартиру в тексте чека', () => {
    const counts = scanPii(
      'Покупатель: Иванов Иван\nТелефон: +7 999 000-00-00\nEmail: test@example.com\nАдрес: улица Мира, 42, кв. 15',
    );
    expect(counts.name).toBe(1);
    expect(counts.phone).toBe(1);
    expect(counts.email).toBe(1);
    expect(counts.apartment).toBe(1);
  });
  it('адрес с квартирой или именем не проходит', () => {
    expect(validateAddressClient('улица Мира, 42, кв. 5')).toEqual({ ok: false, reason: 'pii' });
    expect(validateAddressClient('улица Мира, 42')).toEqual({
      ok: true,
      value: 'улица Мира, 42',
    });
    expect(containsPii('улица Мира, 42')).toBe(false);
    expect(normalizeAddressClient('  улица   Мира,  42  ')).toBe('улица Мира, 42');
  });
});
