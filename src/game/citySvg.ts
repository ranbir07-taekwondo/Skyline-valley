import type { RoadTypeDef } from './types';

export function roadSVG(t: RoadTypeDef): string {
  if (t.id === 'mud') {
    return `<svg viewBox="0 0 34 19" class="road-swatch"><rect width="34" height="19" rx="3" fill="#4f4034"/><rect width="4" height="19" x="6" fill="#3b2e24"/><rect width="4" height="19" x="24" fill="#3b2e24"/><line x1="17" y1="2" x2="17" y2="17" stroke="#8a745f" stroke-width="1.2" stroke-dasharray="2.5 3" stroke-linecap="round"/></svg>`;
  }
  if (t.id === 'asphalt') {
    return `<svg viewBox="0 0 34 19" class="road-swatch"><rect width="34" height="19" rx="3" fill="#32353d"/><rect width="2" height="19" x="0" fill="#525763"/><rect width="2" height="19" x="32" fill="#525763"/><line x1="17" y1="1.5" x2="17" y2="17.5" stroke="#d8d4cc" stroke-width="1.4" stroke-dasharray="3.5 3" stroke-linecap="round"/></svg>`;
  }
  if (t.id === 'concrete') {
    return `<svg viewBox="0 0 34 19" class="road-swatch"><rect width="34" height="19" rx="3" fill="#6b727d"/><rect width="24" height="19" x="5" fill="#494f59"/><line x1="17" y1="1.5" x2="17" y2="17.5" stroke="#e4e0d8" stroke-width="1.3" stroke-dasharray="3 3" stroke-linecap="round"/></svg>`;
  }
  if (t.id === 'four_lane') {
    return `<svg viewBox="0 0 34 19" class="road-swatch"><rect width="34" height="19" rx="3" fill="#31353e"/><rect width="3.5" height="19" fill="#6c717a"/><rect width="3.5" height="19" x="30.5" fill="#6c717a"/><line x1="9.5" y1="1" x2="9.5" y2="18" stroke="#a6abb5" stroke-width="0.9" stroke-dasharray="2.5 3"/><line x1="24.5" y1="1" x2="24.5" y2="18" stroke="#a6abb5" stroke-width="0.9" stroke-dasharray="2.5 3"/><line x1="16" y1="0" x2="16" y2="19" stroke="#d9b26c" stroke-width="1.1"/><line x1="18" y1="0" x2="18" y2="19" stroke="#d9b26c" stroke-width="1.1"/></svg>`;
  }
  if (t.id === 'six_lane') {
    return `<svg viewBox="0 0 34 19" class="road-swatch"><rect width="34" height="19" rx="3" fill="#2e333c"/><rect width="4.5" height="19" x="14.75" fill="#5b7f64"/><line x1="7.5" y1="1" x2="7.5" y2="18" stroke="#cfd2d8" stroke-width="0.9" stroke-dasharray="2.5 2.5"/><line x1="26.5" y1="1" x2="26.5" y2="18" stroke="#cfd2d8" stroke-width="0.9" stroke-dasharray="2.5 2.5"/></svg>`;
  }
  if (t.id === 'eight_lane') {
    return `<svg viewBox="0 0 34 19" class="road-swatch"><rect width="34" height="19" rx="3" fill="#2b3038"/><rect width="6" height="19" x="14" fill="#5b7f64"/><line x1="5" y1="1" x2="5" y2="18" stroke="#b5bac4" stroke-width="0.75" stroke-dasharray="2 2.5"/><line x1="9.5" y1="1" x2="9.5" y2="18" stroke="#b5bac4" stroke-width="0.75" stroke-dasharray="2 2.5"/><line x1="24.5" y1="1" x2="24.5" y2="18" stroke="#b5bac4" stroke-width="0.75" stroke-dasharray="2 2.5"/><line x1="29" y1="1" x2="29" y2="18" stroke="#b5bac4" stroke-width="0.75" stroke-dasharray="2 2.5"/><circle cx="17" cy="5" r="1.7" fill="#82a88c"/><circle cx="17" cy="14" r="1.7" fill="#82a88c"/></svg>`;
  }
  if (t.id === 'train_track') {
    return `<svg viewBox="0 0 34 19" class="road-swatch"><rect width="34" height="19" rx="3" fill="#54504a"/><rect x="6" y="2" width="22" height="2" rx="1" fill="#7a614a"/><rect x="6" y="6.2" width="22" height="2" rx="1" fill="#7a614a"/><rect x="6" y="10.4" width="22" height="2" rx="1" fill="#7a614a"/><rect x="6" y="14.6" width="22" height="2" rx="1" fill="#7a614a"/><rect x="10.5" y="0" width="2" height="19" fill="#d0ccc4"/><rect x="21.5" y="0" width="2" height="19" fill="#d0ccc4"/></svg>`;
  }
  return `<svg viewBox="0 0 34 19" class="road-swatch"><rect width="34" height="19" rx="3" fill="#2a2f37"/><rect width="2.4" height="19" x="15.8" fill="#8c929c"/><line x1="2.4" y1="0" x2="2.4" y2="19" stroke="#d8ab69" stroke-width="1.2"/><line x1="31.6" y1="0" x2="31.6" y2="19" stroke="#d8ab69" stroke-width="1.2"/><line x1="9" y1="1" x2="9" y2="18" stroke="#d8d4cc" stroke-width="0.9" stroke-dasharray="3 2.5"/><line x1="25" y1="1" x2="25" y2="18" stroke="#d8d4cc" stroke-width="0.9" stroke-dasharray="3 2.5"/></svg>`;
}

// Flat/duotone rounded solid glyphs with restrained semantic tints
export function buildingSVG(id: string, hex: string): string {
  const s = (body: string) =>
    `<svg width="32" height="26" viewBox="0 0 32 26" fill="none" aria-hidden="true">${body}</svg>`;

  const cream = '#ede8df';
  const warmStone = '#c8c1b6';
  const softSlate = '#84a2bc';
  const deepSlate = '#5a748b';
  const sage = '#7ea888';
  const deepSage = '#5b8265';
  const terra = '#cf8a68';
  const deepTerra = '#a8694c';
  const amber = '#dfb074';
  const ochre = '#d4a664';
  const rose = '#cc7e7b';
  const plum = '#a892b8';

  if (id === 'hut') {
    return s(
      `<rect x="8" y="13" width="16" height="10" rx="2" fill="${cream}" fill-opacity="0.88"/>` +
      `<path d="M5.5 14L16 5.5L26.5 14C27 14.4 26.7 15.2 26 15.2H6C5.3 15.2 5 14.4 5.5 14Z" fill="${terra}"/>` +
      `<rect x="13.5" y="17.5" width="5" height="5.5" rx="1.2" fill="${deepTerra}"/>`
    );
  }
  if (id === 'house') {
    return s(
      `<rect x="7" y="12" width="18" height="11.5" rx="2.2" fill="${cream}" fill-opacity="0.92"/>` +
      `<path d="M4.8 13L16 4.2L27.2 13C27.8 13.5 27.5 14.4 26.7 14.4H5.3C4.5 14.4 4.2 13.5 4.8 13Z" fill="${terra}"/>` +
      `<rect x="10.2" y="15.8" width="4.2" height="3.8" rx="1" fill="${softSlate}"/>` +
      `<rect x="17.6" y="16.5" width="4.4" height="7" rx="1.2" fill="${amber}"/>`
    );
  }
  if (id === 'townhouse') {
    return s(
      `<rect x="5" y="9" width="7.5" height="14.5" rx="1.6" fill="${terra}"/>` +
      `<rect x="12.25" y="6" width="7.5" height="17.5" rx="1.6" fill="${cream}" fill-opacity="0.92"/>` +
      `<rect x="19.5" y="10" width="7.5" height="13.5" rx="1.6" fill="${amber}"/>` +
      `<rect x="14.2" y="9" width="3.6" height="2.4" rx="0.8" fill="${softSlate}" fill-opacity="0.85"/>` +
      `<rect x="14.2" y="13.2" width="3.6" height="2.4" rx="0.8" fill="${softSlate}" fill-opacity="0.85"/>` +
      `<rect x="7" y="12.5" width="3.5" height="2.4" rx="0.8" fill="${cream}" fill-opacity="0.6"/>` +
      `<rect x="21.5" y="13.5" width="3.5" height="2.4" rx="0.8" fill="${cream}" fill-opacity="0.6"/>`
    );
  }
  if (id === 'apartment') {
    return s(
      `<rect x="8.5" y="3.5" width="15" height="20" rx="2.5" fill="${cream}" fill-opacity="0.92"/>` +
      `<rect x="8.5" y="3.5" width="15" height="4.5" rx="2" fill="${sage}"/>` +
      `<rect x="11.5" y="10" width="3.2" height="2.8" rx="0.8" fill="${softSlate}" fill-opacity="0.82"/>` +
      `<rect x="17.3" y="10" width="3.2" height="2.8" rx="0.8" fill="${softSlate}" fill-opacity="0.82"/>` +
      `<rect x="11.5" y="14.6" width="3.2" height="2.8" rx="0.8" fill="${amber}" fill-opacity="0.72"/>` +
      `<rect x="17.3" y="14.6" width="3.2" height="2.8" rx="0.8" fill="${softSlate}" fill-opacity="0.82"/>` +
      `<rect x="14" y="19.3" width="4" height="4.2" rx="1" fill="${deepSage}"/>`
    );
  }
  if (id === 'mixed_use_plaza') {
    return s(
      `<rect x="5" y="14" width="22" height="9.5" rx="2" fill="${cream}" fill-opacity="0.88"/>` +
      `<rect x="9" y="5" width="14" height="12" rx="2.2" fill="${sage}"/>` +
      `<rect x="5" y="13.5" width="22" height="3.2" rx="1.4" fill="${terra}"/>` +
      `<rect x="12" y="8" width="8" height="2.4" rx="1" fill="${cream}" fill-opacity="0.65"/>` +
      `<rect x="13.5" y="18.2" width="5" height="5.3" rx="1" fill="${softSlate}"/>`
    );
  }
  if (id === 'villa') {
    return s(
      `<rect x="5" y="12.5" width="15" height="10" rx="2.2" fill="${cream}" fill-opacity="0.92"/>` +
      `<rect x="9" y="6.5" width="12" height="7" rx="2" fill="${terra}"/>` +
      `<rect x="20.5" y="18" width="7" height="4.5" rx="2" fill="${softSlate}" fill-opacity="0.88"/>` +
      `<rect x="7.5" y="15.5" width="4.5" height="3.5" rx="1" fill="${amber}" fill-opacity="0.82"/>`
    );
  }
  if (id === 'skyscraper') {
    return s(
      `<rect x="5" y="14" width="6.5" height="9.5" rx="1.8" fill="${sage}" fill-opacity="0.5"/>` +
      `<rect x="20.5" y="12" width="6.5" height="11.5" rx="1.8" fill="${softSlate}" fill-opacity="0.55"/>` +
      `<rect x="11" y="4.5" width="10" height="19" rx="2.2" fill="${sage}"/>` +
      `<rect x="15" y="1.5" width="2" height="3.8" rx="1" fill="${cream}" fill-opacity="0.85"/>` +
      `<rect x="13.2" y="8" width="5.6" height="2" rx="0.8" fill="${cream}" fill-opacity="0.72"/>` +
      `<rect x="13.2" y="12" width="5.6" height="2" rx="0.8" fill="${cream}" fill-opacity="0.72"/>` +
      `<rect x="13.2" y="16" width="5.6" height="2" rx="0.8" fill="${cream}" fill-opacity="0.72"/>`
    );
  }
  if (id === 'small_shop') {
    return s(
      `<rect x="6" y="11" width="20" height="12.5" rx="2.2" fill="${cream}" fill-opacity="0.9"/>` +
      `<path d="M5 10.5C5 8.8 6.4 7.5 8 7.5H24C25.6 7.5 27 8.8 27 10.5V12.2H5V10.5Z" fill="${softSlate}"/>` +
      `<rect x="9" y="15.5" width="6.5" height="4.5" rx="1" fill="${amber}" fill-opacity="0.8"/>` +
      `<rect x="18" y="16.5" width="4.5" height="7" rx="1" fill="${deepSlate}"/>`
    );
  }
  if (id === 'office_block') {
    return s(
      `<rect x="6.5" y="4" width="12.5" height="19.5" rx="2.2" fill="${softSlate}"/>` +
      `<rect x="18.5" y="10.5" width="7" height="13" rx="1.8" fill="${softSlate}" fill-opacity="0.48"/>` +
      `<rect x="9.2" y="7.5" width="7" height="2.2" rx="0.9" fill="${cream}" fill-opacity="0.82"/>` +
      `<rect x="9.2" y="11.8" width="7" height="2.2" rx="0.9" fill="${cream}" fill-opacity="0.82"/>` +
      `<rect x="9.2" y="16.1" width="7" height="2.2" rx="0.9" fill="${amber}" fill-opacity="0.75"/>`
    );
  }
  if (id === 'shopping_mall') {
    return s(
      `<rect x="4" y="10" width="24" height="13.5" rx="2.5" fill="${cream}" fill-opacity="0.9"/>` +
      `<path d="M8.5 10C8.5 6.4 11.8 4 16 4C20.2 4 23.5 6.4 23.5 10H8.5Z" fill="${softSlate}" fill-opacity="0.72"/>` +
      `<rect x="10.5" y="15.5" width="11" height="8" rx="1.5" fill="${terra}" fill-opacity="0.88"/>`
    );
  }
  if (id === 'workshop') {
    return s(
      `<rect x="5" y="11.5" width="22" height="12" rx="2.2" fill="${cream}" fill-opacity="0.86"/>` +
      `<path d="M4.5 12L16 5.5L27.5 12V13.5H4.5V12Z" fill="${ochre}"/>` +
      `<rect x="11" y="16" width="10" height="7.5" rx="1.5" fill="${deepSlate}" fill-opacity="0.75"/>`
    );
  }
  if (id === 'factory') {
    return s(
      `<rect x="21" y="3.5" width="4.8" height="18" rx="1.5" fill="${warmStone}"/>` +
      `<rect x="21" y="7" width="4.8" height="2.4" fill="${terra}"/>` +
      `<path d="M5 13L11.5 9V13L18 9V13L22.5 10.5V22.5C22.5 23.3 21.8 24 21 24H6.5C5.7 24 5 23.3 5 22.5V13Z" fill="${ochre}"/>` +
      `<rect x="8.5" y="17" width="4.5" height="3.5" rx="1" fill="${cream}" fill-opacity="0.72"/>`
    );
  }
  if (id === 'clean_tech_factory') {
    return s(
      `<rect x="4.5" y="10.5" width="23" height="13" rx="2.5" fill="${cream}" fill-opacity="0.9"/>` +
      `<rect x="7.5" y="6.5" width="11" height="5" rx="1.8" fill="${softSlate}"/>` +
      `<circle cx="22.5" cy="17" r="3" fill="${sage}"/>` +
      `<rect x="7.5" y="15.5" width="8.5" height="3.2" rx="1.2" fill="${softSlate}" fill-opacity="0.65"/>`
    );
  }
  if (id === 'wind_turbine') {
    return s(
      `<ellipse cx="16" cy="23" rx="7" ry="2.2" fill="${cream}" fill-opacity="0.32"/>` +
      `<rect x="14.7" y="10.5" width="2.6" height="12.5" rx="1.2" fill="${cream}"/>` +
      `<path d="M16 10L16 2.5C17.2 2.5 17.8 6.5 17 10Z" fill="${softSlate}"/>` +
      `<path d="M16 10L9.2 14.2C8.6 13.2 11.8 10.8 15.2 9.4Z" fill="${softSlate}"/>` +
      `<path d="M16 10L22.8 14.2C23.4 13.2 20.2 10.8 16.8 9.4Z" fill="${softSlate}"/>` +
      `<circle cx="16" cy="10" r="2.3" fill="${amber}"/>`
    );
  }
  if (id === 'solar_plant') {
    return s(
      `<circle cx="24" cy="6.2" r="3.4" fill="${amber}"/>` +
      `<rect x="4.5" y="10.5" width="16" height="9" rx="2" transform="rotate(-8 12.5 15)" fill="${softSlate}"/>` +
      `<rect x="12" y="13.5" width="15" height="8.2" rx="2" transform="rotate(-8 19.5 17.5)" fill="${deepSlate}" fill-opacity="0.9"/>` +
      `<line x1="8" y1="15.2" x2="18.5" y2="13.8" stroke="${cream}" stroke-opacity="0.45" stroke-width="1"/>`
    );
  }
  if (id === 'power_plant') {
    return s(
      `<path d="M18.5 23L20.5 6.5H26L28 23H18.5Z" fill="${warmStone}"/>` +
      `<rect x="19.8" y="9" width="6.9" height="2.4" rx="1" fill="${terra}"/>` +
      `<rect x="5" y="13.5" width="14.5" height="9.5" rx="2" fill="${ochre}"/>` +
      `<path d="M13 7.5L10.5 12H12.8L11.8 15.5L15.2 10.5H12.8L14 7.5Z" fill="${cream}"/>`
    );
  }
  if (id === 'water_tower') {
    return s(
      `<path d="M11.5 13.5L9.5 23.5M20.5 13.5L22.5 23.5M16 14V23.5" stroke="${warmStone}" stroke-width="2" stroke-linecap="round"/>` +
      `<rect x="9" y="5" width="14" height="9" rx="4.2" fill="${softSlate}"/>` +
      `<rect x="9" y="8.8" width="14" height="2.4" fill="${cream}" fill-opacity="0.45"/>`
    );
  }
  if (id === 'water_pump') {
    return s(
      `<path d="M4 20.5C7 18.5 10 22 13 20.5C16 19 19 22 22 20.5C25 19 27 21 28.5 20.2" stroke="${softSlate}" stroke-width="2.4" stroke-linecap="round"/>` +
      `<rect x="7" y="7" width="13.5" height="11" rx="2.5" fill="${cream}" fill-opacity="0.9"/>` +
      `<rect x="10" y="10" width="7.5" height="4.5" rx="1.2" fill="${softSlate}"/>` +
      `<path d="M20.5 11H25V17.5" stroke="${softSlate}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`
    );
  }
  if (id === 'recycling_center') {
    return s(
      `<rect x="5" y="10.5" width="22" height="13" rx="2.5" fill="${sage}" fill-opacity="0.34"/>` +
      `<circle cx="16" cy="14" r="5.6" fill="${sage}"/>` +
      `<circle cx="16" cy="14" r="2.6" fill="${cream}" fill-opacity="0.88"/>` +
      `<rect x="7" y="20" width="18" height="3.2" rx="1.2" fill="${deepSage}"/>`
    );
  }
  if (id === 'tech_depot') {
    return s(
      `<rect x="5.5" y="11" width="21" height="12.5" rx="2.5" fill="${cream}" fill-opacity="0.88"/>` +
      `<rect x="14.7" y="5.5" width="2.6" height="6" rx="1" fill="${warmStone}"/>` +
      `<circle cx="16" cy="5.5" r="3" fill="${plum}"/>` +
      `<rect x="9.5" y="15" width="13" height="4" rx="1.4" fill="${plum}" fill-opacity="0.72"/>`
    );
  }
  if (id === 'primary_school' || id === 'high_school' || id === 'college' || id === 'university') {
    const roof = id === 'university' ? deepSage : sage;
    const spire = id === 'university' ? `<rect x="15" y="2" width="2" height="4" rx="1" fill="${amber}"/>` : '';
    const clock = id === 'high_school' ? `<circle cx="16" cy="10.2" r="2" fill="${amber}"/>` : '';
    return s(
      `<rect x="5" y="11.5" width="22" height="12" rx="2.2" fill="${cream}" fill-opacity="0.9"/>` +
      `<path d="M4.2 12L16 5.2L27.8 12C28.2 12.4 27.9 13 27.2 13H4.8C4.1 13 3.8 12.4 4.2 12Z" fill="${roof}"/>` +
      `<rect x="13" y="16.5" width="6" height="7" rx="1.2" fill="${deepSage}"/>` + spire + clock
    );
  }
  if (id === 'library') {
    return s(
      `<rect x="5.5" y="11" width="21" height="12.5" rx="2" fill="${cream}" fill-opacity="0.92"/>` +
      `<path d="M4.5 11.5L16 5L27.5 11.5Z" fill="${terra}"/>` +
      `<rect x="9" y="14" width="2.4" height="7.5" rx="1" fill="${warmStone}"/>` +
      `<rect x="14.8" y="14" width="2.4" height="7.5" rx="1" fill="${warmStone}"/>` +
      `<rect x="20.6" y="14" width="2.4" height="7.5" rx="1" fill="${warmStone}"/>`
    );
  }
  if (id === 'clinic' || id === 'major_hospital') {
    const h = id === 'major_hospital' ? 19.5 : 15;
    const y = 23.5 - h;
    return s(
      `<rect x="7" y="${y}" width="18" height="${h}" rx="2.6" fill="${cream}" fill-opacity="0.94"/>` +
      `<rect x="14.2" y="${y + 4.5}" width="3.6" height="9" rx="1" fill="${rose}"/>` +
      `<rect x="11.5" y="${y + 7.2}" width="9" height="3.6" rx="1" fill="${rose}"/>`
    );
  }
  if (id === 'police_kiosk' || id === 'police_station' || id === 'police_hq') {
    return s(
      `<path d="M16 3.5L25 7.2V13.2C25 18.2 21.2 21.7 16 23.5C10.8 21.7 7 18.2 7 13.2V7.2L16 3.5Z" fill="${softSlate}"/>` +
      `<path d="M16 7L21.5 9.3V13C21.5 16.2 19.2 18.6 16 19.8C12.8 18.6 10.5 16.2 10.5 13V9.3L16 7Z" fill="${cream}" fill-opacity="0.32"/>` +
      `<circle cx="16" cy="13.2" r="2.5" fill="${cream}" fill-opacity="0.9"/>`
    );
  }
  if (id === 'fire_station' || id === 'fire_hq') {
    return s(
      `<rect x="5.5" y="10.5" width="21" height="13" rx="2.4" fill="${cream}" fill-opacity="0.9"/>` +
      `<rect x="5.5" y="7" width="21" height="5.5" rx="2" fill="${rose}"/>` +
      `<rect x="9" y="15.5" width="5.5" height="8" rx="1.2" fill="${rose}" fill-opacity="0.72"/>` +
      `<rect x="17.5" y="15.5" width="5.5" height="8" rx="1.2" fill="${rose}" fill-opacity="0.72"/>`
    );
  }
  if (id === 'forest_cluster') {
    return s(
      `<ellipse cx="16" cy="21.5" rx="11.5" ry="3" fill="${sage}" fill-opacity="0.32"/>` +
      `<rect x="9.6" y="16" width="2.4" height="5.5" rx="1" fill="#7c634f"/>` +
      `<circle cx="10.8" cy="11.8" r="5" fill="${deepSage}"/>` +
      `<rect x="20" y="16.5" width="2.4" height="5" rx="1" fill="#7c634f"/>` +
      `<circle cx="21.2" cy="12.6" r="4.6" fill="${sage}"/>` +
      `<rect x="14.8" y="16.5" width="2.6" height="6" rx="1" fill="#6b5442"/>` +
      `<circle cx="16.1" cy="10.5" r="5.8" fill="${sage}"/>`
    );
  }
  if (id === 'garden') {
    return s(
      `<ellipse cx="16" cy="18.2" rx="12" ry="5.5" fill="${sage}" fill-opacity="0.38"/>` +
      `<ellipse cx="16" cy="17.5" rx="5.2" ry="2.8" fill="${softSlate}"/>` +
      `<path d="M16 16.5V11.5" stroke="${cream}" stroke-width="1.8" stroke-linecap="round"/>` +
      `<circle cx="9.2" cy="15.8" r="2.2" fill="${terra}" fill-opacity="0.9"/>` +
      `<circle cx="22.8" cy="15.8" r="2.2" fill="${amber}" fill-opacity="0.95"/>` +
      `<circle cx="16" cy="10.5" r="2" fill="${softSlate}" fill-opacity="0.8"/>`
    );
  }
  if (id === 'city_park') {
    return s(
      `<rect x="4" y="13" width="24" height="10" rx="5" fill="${sage}" fill-opacity="0.4"/>` +
      `<rect x="11" y="10" width="10" height="7" rx="2.5" fill="${cream}" fill-opacity="0.9"/>` +
      `<path d="M9.5 11L16 6L22.5 11Z" fill="${deepSage}"/>` +
      `<circle cx="8" cy="14" r="3.4" fill="${sage}"/>` +
      `<circle cx="24" cy="14" r="3.2" fill="${deepSage}"/>`
    );
  }
  if (id === 'sports_stadium') {
    return s(
      `<ellipse cx="16" cy="16.5" rx="13" ry="7.2" fill="${cream}" fill-opacity="0.9"/>` +
      `<ellipse cx="16" cy="15.8" rx="9" ry="4.5" fill="${sage}"/>` +
      `<line x1="16" y1="11.5" x2="16" y2="20" stroke="${cream}" stroke-opacity="0.7" stroke-width="1.2"/>` +
      `<rect x="6.5" y="4.5" width="2" height="6.5" rx="1" fill="${warmStone}"/>` +
      `<rect x="23.5" y="4.5" width="2" height="6.5" rx="1" fill="${warmStone}"/>` +
      `<rect x="5.5" y="3.5" width="4" height="2" rx="1" fill="${amber}"/>` +
      `<rect x="22.5" y="3.5" width="4" height="2" rx="1" fill="${amber}"/>`
    );
  }
  if (id === 'city_hall') {
    return s(
      `<rect x="5" y="12.5" width="22" height="11" rx="2" fill="${cream}" fill-opacity="0.92"/>` +
      `<path d="M10 12.5C10 8.5 12.7 5.8 16 5.8C19.3 5.8 22 8.5 22 12.5H10Z" fill="${amber}"/>` +
      `<rect x="15" y="2.5" width="2" height="4" rx="1" fill="${terra}"/>` +
      `<rect x="13" y="17" width="6" height="6.5" rx="1.2" fill="${deepSlate}"/>`
    );
  }
  if (id === 'clock_tower_plaza') {
    return s(
      `<ellipse cx="16" cy="22.2" rx="10" ry="2.6" fill="${cream}" fill-opacity="0.3"/>` +
      `<rect x="12" y="8" width="8" height="14.5" rx="1.8" fill="${cream}" fill-opacity="0.92"/>` +
      `<path d="M11 8.5L16 2.2L21 8.5Z" fill="${terra}"/>` +
      `<circle cx="16" cy="12.5" r="2.4" fill="${amber}"/>`
    );
  }
  if (id === 'tourist_spot') {
    return s(
      `<ellipse cx="16" cy="22" rx="10" ry="2.6" fill="${cream}" fill-opacity="0.3"/>` +
      `<path d="M16 3L20.5 22H11.5L16 3Z" fill="${terra}"/>` +
      `<rect x="10" y="12" width="12" height="2.6" rx="1.2" fill="${amber}"/>`
    );
  }
  if (id === 'riverfront_pier') {
    return s(
      `<path d="M4 21C7 19 10 22.5 13 21C16 19.5 19 22.5 22 21C25 19.5 27 21.5 28.5 20.5" stroke="${softSlate}" stroke-width="2.4" stroke-linecap="round"/>` +
      `<rect x="6" y="13.5" width="20" height="3.8" rx="1.5" fill="${terra}"/>` +
      `<rect x="9" y="17.3" width="2.2" height="4" rx="1" fill="${warmStone}"/>` +
      `<rect x="20.8" y="17.3" width="2.2" height="4" rx="1" fill="${warmStone}"/>` +
      `<path d="M8.5 10.5C8.5 8 10.6 6.5 13.5 6.5H18.5C21.4 6.5 23.5 8 23.5 10.5H8.5Z" fill="${amber}"/>`
    );
  }
  if (id === 'roundabout') {
    return s(
      `<ellipse cx="16" cy="14" rx="12" ry="7.2" fill="#464a54"/>` +
      `<ellipse cx="16" cy="14" rx="6" ry="3.6" fill="${sage}"/>` +
      `<circle cx="16" cy="13.5" r="2.2" fill="${softSlate}"/>`
    );
  }
  if (id === 'bus_stop') {
    return s(
      `<rect x="6" y="9" width="20" height="4" rx="2" fill="${softSlate}"/>` +
      `<rect x="8.5" y="13" width="2.2" height="9" rx="1" fill="${warmStone}"/>` +
      `<rect x="21.3" y="13" width="2.2" height="9" rx="1" fill="${warmStone}"/>` +
      `<rect x="11" y="17" width="10" height="3" rx="1.2" fill="${amber}"/>`
    );
  }
  if (id === 'bus_depot') {
    return s(
      `<rect x="5" y="10" width="22" height="13.5" rx="2.5" fill="${cream}" fill-opacity="0.9"/>` +
      `<rect x="5" y="8" width="22" height="5" rx="2" fill="${softSlate}"/>` +
      `<rect x="8.5" y="15.5" width="6" height="8" rx="1.4" fill="${deepSlate}"/>` +
      `<rect x="17.5" y="15.5" width="6" height="8" rx="1.4" fill="${deepSlate}"/>`
    );
  }
  if (id === 'tram_stop') {
    return s(
      `<line x1="5" y1="6.5" x2="27" y2="6.5" stroke="${warmStone}" stroke-width="1.8" stroke-linecap="round"/>` +
      `<line x1="16" y1="6.5" x2="16" y2="10.5" stroke="${amber}" stroke-width="1.8"/>` +
      `<rect x="7" y="10.5" width="18" height="4.2" rx="2" fill="${sage}"/>` +
      `<rect x="9.5" y="14.7" width="2.2" height="7" rx="1" fill="${warmStone}"/>` +
      `<rect x="20.3" y="14.7" width="2.2" height="7" rx="1" fill="${warmStone}"/>`
    );
  }
  if (id === 'train_station') {
    return s(
      `<path d="M5 18C5 10.5 10 6 16 6C22 6 27 10.5 27 18V21.5C27 22.6 26.1 23.5 25 23.5H7C5.9 23.5 5 22.6 5 21.5V18Z" fill="${cream}" fill-opacity="0.88"/>` +
      `<path d="M8.5 18C8.5 13 11.8 9.8 16 9.8C20.2 9.8 23.5 13 23.5 18V23.5H8.5V18Z" fill="${deepSlate}" fill-opacity="0.72"/>` +
      `<rect x="13" y="15.5" width="6" height="4" rx="1.2" fill="${amber}"/>`
    );
  }
  return s(
    `<rect x="7" y="8" width="18" height="15" rx="3" fill="${hex}" fill-opacity="0.78"/>` +
    `<rect x="10.5" y="11.5" width="11" height="4" rx="1.2" fill="${cream}" fill-opacity="0.45"/>`
  );
}
