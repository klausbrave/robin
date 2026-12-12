export const TRACTS = {
  belly: { label: 'Breast & belly', focus: 'feathers', note: 'Loose, overlapping contour feathers. Watch the pale tips as they lift off the breast.' },
  crown: { label: 'Crown & cheek', focus: 'crown', note: 'Short facial coverts lie close to the head. Look for the fine branches along their margins.' },
  shoulder: { label: 'Folded shoulder', focus: 'shoulder', note: 'Scapulars and wing coverts overlap like shingles. Their vanes stay more tightly zipped.' },
};

// Percentages are relative appearance controls, not measurements of a specimen.
export const NATURAL = Object.freeze({ loft: 100, response: 100, density: 100, separation: 50, relief: 100 });
export const PRESETS = {
  Sleek: { loft: 25, response: 55, density: 120, separation: 15, relief: 70 },
  Natural: NATURAL,
  Fluffed: { loft: 190, response: 125, density: 90, separation: 90, relief: 145 },
};
export const FIELD_LIGHT = Object.freeze({ power: 100, angle: 0 });

// Share a coat between interactive and offline shots. Copy each tract
// independently so the lab can edit one without changing any saved preset.
export const SUNWING=Object.freeze({
  belly:Object.freeze({loft:190,response:125,density:138,separation:45,relief:145}),
  crown:Object.freeze({...NATURAL,loft:122,density:141,separation:45,relief:126}),
  shoulder:Object.freeze({...NATURAL,loft:122,density:126,separation:51,relief:125}),
});

export function createPlumageSettings(preset=null) {
  return {
    tracts: Object.fromEntries(Object.keys(TRACTS).map(id => [id, { ...(preset?.[id]??NATURAL) }])),
    light: { ...FIELD_LIGHT },
  };
}

export function featherTract(name) {
  if (/^Contour_relief.*breast/.test(name)) return 'belly';
  if (/^(Contour_relief.*crown|Orbital_coverts)/.test(name)) return 'crown';
  if (name==='Folded_scapulars_|_mantle_fringe'||/^Folded_wing_.*overlapping_(scapulars|coverts)$/.test(name)) return 'shoulder';
  return null;
}
