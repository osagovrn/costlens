import { catalog, fallbackRates } from './catalog.mjs';

/**
 * Демонстрационные записи. Это вымышленные примеры для показа интерфейса:
 * адреса, координаты и цены не являются реальными чеками или котировками.
 * Все записи помечаются demo=true и никогда не смешиваются с реальными.
 *
 * Локальные ориентиры цен заданы в валюте страны и переводятся в рубли по
 * резервному снимку курсов ЦБ. У каждой города — 5 меток разных категорий.
 */
const PROFILES = {
  ru: { fuel95: 58.5, fuel92: 52.1, utilities: 118.5, rent: 48000, groceries: 1900 },
  us: { fuel95: 0.95, fuel92: 0.86, utilities: 1.9, rent: 2300, groceries: 75 },
  gb: { fuel95: 1.45, fuel92: 1.34, utilities: 2.3, rent: 1900, groceries: 55 },
  ca: { fuel95: 1.55, fuel92: 1.43, utilities: 1.8, rent: 2200, groceries: 70 },
  de: { fuel95: 1.75, fuel92: 1.63, utilities: 2.9, rent: 1400, groceries: 65 },
  fr: { fuel95: 1.8, fuel92: 1.68, utilities: 2.7, rent: 1300, groceries: 60 },
  es: { fuel95: 1.55, fuel92: 1.43, utilities: 2.0, rent: 1100, groceries: 50 },
  it: { fuel95: 1.8, fuel92: 1.67, utilities: 2.4, rent: 1200, groceries: 55 },
  ch: { fuel95: 1.85, fuel92: 1.73, utilities: 3.5, rent: 2100, groceries: 85 },
  br: { fuel95: 5.8, fuel92: 5.2, utilities: 12, rent: 3200, groceries: 280 },
  cn: { fuel95: 7.8, fuel92: 7.3, utilities: 6.5, rent: 5500, groceries: 180 },
  jp: { fuel95: 172, fuel92: 162, utilities: 260, rent: 120000, groceries: 4500 },
  kr: { fuel95: 1650, fuel92: 1550, utilities: 2200, rent: 900000, groceries: 45000 },
  in: { fuel95: 105, fuel92: 95, utilities: 95, rent: 35000, groceries: 1400 },
  tr: { fuel95: 52, fuel92: 47, utilities: 65, rent: 22000, groceries: 950 },
  id: { fuel95: 12000, fuel92: 11000, utilities: 18000, rent: 6000000, groceries: 220000 },
  ae: { fuel95: 3.0, fuel92: 2.8, utilities: 14, rent: 6500, groceries: 180 },
  sa: { fuel95: 2.3, fuel92: 2.1, utilities: 10, rent: 4800, groceries: 160 },
  au: { fuel95: 1.75, fuel92: 1.62, utilities: 2.8, rent: 2500, groceries: 70 },
};

const ADDRESSES = {
  moscow: ['проспект Мира, 42', 'улица Тверская, 12', 'улица Садовая-Кудринская, 14', 'Кутузовский проспект, 12', 'Ленинградское шоссе, 63'],
  voronezh: ['улица Плехановская, 42', 'Московский проспект, 88', 'улица Кольцовская, 36', 'улица Фридриха Энгельса, 25', 'улица Пушкинская, 12'],
  saint_petersburg: ['Невский проспект, 48', 'Лиговский проспект, 30', 'Московский проспект, 73', 'Большой проспект П.С., 44', 'улица Рубинштейна, 15'],
  new_york: ['Broadway, 120', 'Fifth Avenue, 350', 'Hudson Street, 80', 'Lexington Avenue, 210', 'Atlantic Avenue, 64'],
  los_angeles: ['Sunset Boulevard, 800', 'Wilshire Boulevard, 520', 'Hollywood Boulevard, 680', 'Abbot Kinney Boulevard, 110', 'Ventura Boulevard, 320'],
  chicago: ['North Michigan Avenue, 200', 'West Madison Street, 110', 'North Clark Street, 330', 'South Halsted Street, 90', 'West Belmont Avenue, 150'],
  london: ['High Street, 45', 'Oxford Street, 120', 'King\'s Road, 88', 'Baker Street, 64', 'Brick Lane, 25'],
  toronto: ['Queen Street West, 220', 'Yonge Street, 180', 'Bloor Street West, 95', 'King Street East, 140', 'Danforth Avenue, 310'],
  vancouver: ['Granville Street, 310', 'Robson Street, 65', 'Davie Street, 120', 'Main Street, 190', 'Broadway, 240'],
  berlin: ['Hauptstraße, 42', 'Friedrichstraße, 120', 'Schönhauser Allee, 80', 'Kantstraße, 35', 'Invalidenstraße, 55'],
  munich: ['Sendlinger Straße, 18', 'Leopoldstraße, 70', 'Marienplatz, 8', 'Rosenheimer Straße, 40', 'Lindwurmstraße, 95'],
  paris: ['Rue de la Paix, 12', 'Rue de Rivoli, 98', 'Boulevard Saint-Germain, 140', 'Rue Oberkampf, 55', 'Avenue des Champs-Élysées, 74'],
  madrid: ['Calle Mayor, 25', 'Gran Vía, 48', 'Calle de Alcalá, 130', 'Paseo de la Castellana, 92', 'Calle de Bravo Murillo, 66'],
  rome: ['Via Nazionale, 40', 'Via del Corso, 182', 'Viale Trastevere, 75', 'Via Appia Nuova, 110', 'Via Cola di Rienzo, 60'],
  zurich: ['Bahnhofstrasse, 30', 'Langstrasse, 55', 'Limmatquai, 18', 'Badenerstrasse, 120', 'Universitätstrasse, 44'],
  sao_paulo: ['Avenida Paulista, 1500', 'Rua Oscar Freire, 220', 'Avenida Brigadeiro Faria Lima, 800', 'Rua Augusta, 640', 'Avenida Ibirapuera, 1100'],
  rio_de_janeiro: ['Avenida Atlântica, 800', 'Rua Visconde de Pirajá, 330', 'Avenida Rio Branco, 150', 'Rua das Laranjeiras, 90', 'Avenida Nossa Senhora de Copacabana, 420'],
  beijing: ['朝阳路 88号', '建国门外大街 6号', '王府井大街 12号', '西单北大街 30号', '平安大街 18号'],
  shanghai: ['南京西路 200号', '淮海中路 18号', '南京东路 150号', '世纪大道 88号', '徐家汇路 55号'],
  tokyo: ['中央通り 12', '銀座四丁目 5', '新宿三丁目 18', '渋谷道玄坂 2', '六本木通り 10'],
  seoul: ['세종대로 110', '테헤란로 152', '을지로 66', '강남대로 396', '종로 51'],
  delhi: ['Connaught Place, 24', 'Karol Bagh, 18', 'Saket District Centre, 12', 'Nehru Place, 40', 'Rajouri Garden, 27'],
  mumbai: ['Marine Drive, 18', 'Linking Road, 40', 'Colaba Causeway, 12', 'Andheri East, 75', 'Bandra West, 22'],
  istanbul: ['İstiklal Caddesi, 45', 'Bağdat Caddesi, 120', 'Cumhuriyet Caddesi, 30', 'İnönü Caddesi, 55', 'Barbaros Bulvarı, 18'],
  jakarta: ['Jalan Sudirman, 52', 'Jalan Thamrin, 18', 'Jalan Gatot Subroto, 40', 'Jalan Kemang Raya, 12', 'Jalan Ahmad Yani, 25'],
  dubai: ['Sheikh Zayed Road, 100', 'Al Wasl Road, 45', 'Jumeirah Beach Road, 22', 'Business Bay, 18', 'Deira, 30'],
  riyadh: ['King Fahd Road, 80', 'Olaya Street, 45', 'Tahlia Street, 21', 'King Abdullah Road, 33', 'Al Malaz, 15'],
  sydney: ['George Street, 200', 'Pitt Street, 110', 'Oxford Street, 65', 'Bourke Street, 45', 'Military Road, 130'],
};

const OFFSETS = [
  [-0.018, -0.022],
  [0.012, 0.02],
  [0.014, -0.018],
  [-0.012, 0.022],
  [-0.02, 0.002],
];

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function buildDemoGroups() {
  const groups = [];
  for (const city of catalog.cities) {
    const country = catalog.countries.find((item) => item.id === city.countryId);
    const profile = PROFILES[country.id];
    const addresses = ADDRESSES[city.id];
    if (!country || !profile || !addresses) {
      throw new Error(`Demo profile is missing for ${city.id}`);
    }
    const rate = fallbackRates.rates[country.currency];
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error(`No RUB rate for ${country.currency}`);
    }
    const rows = [
      {
        subtype: 'ai95',
        price: profile.fuel95 * rate,
        quantities: [40, 38, 42, 35, 45],
        confirmations: 5,
        daysAgo: 2,
      },
      {
        subtype: 'ai92',
        price: profile.fuel92 * rate,
        quantities: [35, 40, 36],
        confirmations: 3,
        daysAgo: 5,
      },
      {
        subtype: 'utilities_total',
        price: profile.utilities * rate,
        quantities: [54, 54, 56, 50],
        confirmations: 4,
        daysAgo: 6,
      },
      {
        subtype: 'rent_1',
        price: profile.rent * rate,
        quantities: [1],
        confirmations: 1,
        daysAgo: 1,
      },
      {
        subtype: 'groceries',
        price: profile.groceries * rate,
        quantities: [1, 1, 1, 1],
        confirmations: 4,
        daysAgo: 3,
      },
    ];
    rows.forEach((row, index) => {
      groups.push({
        cityId: city.id,
        subtype: row.subtype,
        address: addresses[index],
        lat: round(city.center.lat + OFFSETS[index][0], 6),
        lng: round(city.center.lng + OFFSETS[index][1], 6),
        price: round(row.price, 2),
        quantities: row.quantities,
        confirmations: row.confirmations,
        daysAgo: row.daysAgo,
      });
    });
  }
  return groups;
}

export const DEMO_GROUPS = buildDemoGroups();
