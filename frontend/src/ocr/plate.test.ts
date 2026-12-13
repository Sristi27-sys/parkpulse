import { describe, expect, it } from 'vitest';
import { parsePlate } from './plate';

describe('parsePlate', () => {
  it('reads clean plates of every layout', () => {
    expect(parsePlate('DL 3C AB 1234')).toBe('DL3CAB1234');
    expect(parsePlate('UP16 AB 1234')).toBe('UP16AB1234');
    expect(parsePlate('MH12DE1433')).toBe('MH12DE1433');
    expect(parsePlate('KA 01 A 1234')).toBe('KA01A1234');
    expect(parsePlate('HR 26 1234')).toBe('HR261234');
    expect(parsePlate('22 BH 1234 AA')).toBe('22BH1234AA');
  });

  it('fixes letters and digits read the wrong way round', () => {
    expect(parsePlate('UP I6 A8 I234')).toBe('UP16AB1234');
    expect(parsePlate('0L3CAB12S4')).toBe('DL3CAB1254');
    expect(parsePlate('MH12DE14З3')).toBeNull();
    expect(parsePlate('MHI2DEI433')).toBe('MH12DE1433');
  });

  it('ignores the IND badge and stray marks', () => {
    expect(parsePlate('IND DL3CAB1234')).toBe('DL3CAB1234');
    expect(parsePlate('— | DL3CAB1234 . ,')).toBe('DL3CAB1234');
    expect(parsePlate('noise\nTN 09 BC 5678\nmore')).toBe('TN09BC5678');
  });

  it('gives up on text that is not a plate', () => {
    expect(parsePlate('')).toBeNull();
    expect(parsePlate('PARKING')).toBeNull();
    expect(parsePlate('1234567')).toBeNull();
  });
});
