// cm:why a leaf: the judge brief reads it and hooks load that brief on every event; the merge verbs and `forge brief --judge` refuse and accept one set of inputs through it (ISS-192)
const NUMBER = /^[1-9]\d*$/u;

export const criteriaTakes = (what) => `the numbers of ${what}, joined by commas, as 1,2`;

const shown = (part) => (part ? `\`${part}\`` : "an empty part");

export const criteriaRead = (raw, what) => {
  const parts = String(raw).split(",").map((one) => one.trim());
  const bad = parts.filter((one) => !NUMBER.test(one));
  if (bad.length) {
    return { problem: `--criteria takes ${criteriaTakes(what)}, and ${bad.map(shown).join(", ")} `
      + `${bad.length > 1 ? "are" : "is"} none` };
  }
  const numbers = parts.map(Number);
  if (new Set(numbers).size !== numbers.length) return { problem: "--criteria names one criterion twice. Name each one time" };
  return { numbers };
};
