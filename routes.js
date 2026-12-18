/* ================================================================
   routes.js — Sample hiking routes for Hallasan and Namsan

   Geometry: © OpenStreetMap contributors, Open Database License (ODbL),
   https://www.openstreetmap.org/copyright — extracted 2026-12-16 and
   simplified to 2–5 m. Heights are not stored: they come from the DEM.

   Each line is a delta-encoded polyline (1e-5 degree, 5 bits + 1
   continuation bit per character, base64url alphabet).
   ================================================================ */
const ROUTE_LINES = {
  seongpanak:
    "qv4rGmp6kYX9D7BhC5BpDMpEHvEahE1B5DGjDnDxK_E_L_B_CFhBsBhGLpBS_D5BzEBnDOvBsBhCOzCoBxCBrCpBvC" +
    "EpCnBhGgBlBRtEetCUtFLlCiBnCPjGdnBHxBXVGnBZtC1HpKLtCrBzDdxEOrEPvBbhBfJVtBAzCZzCH3EddV5BQnJj" +
    "BpCLxCblBtB5FI3EX5F9CrHjBtEI7D2BtBazD8FjGO9DYjCR_B6DjGNvGQtBJ_BflCEjCZrDbhC3BzB3B5DXTpEZvB" +
    "ZpBjB1B3CvC5JezEabkBjDZ1C7CrB1B1BjD_B5BP3ClF3DnD7E1BnFY1EhF_BlBZ1CahFFxBpCnDtBlBrB7CtE5DhB" +
    "_CG3Db1DQxElB9CB3BejCA7BzBvCN_BvD1GhB_FEpBmBVO3BlBlErCvD1B_HzBnDDxFxD5DlBlC_BxB3BTrBtDpBvB" +
    "tC9EXpCpE1FfzCjD3EBvBjBtBH3BnB9BpBjG1B_CDtC5B1EKlChD9FI9Bf3DM5CtB3DdlBnCvFpBTfxC3DtD3CxDfj" +
    "E5CpDrBnGM3BH3Ce1C",
  gwaneumsa:
    "k3_rG-6skYTSlCFtDrFVHxCU5CjB1CnDhEnDxIb7BTlCOjElC_CAfQbiBJyBXWR-BnDyBRmBnE2BnCVlBxB5BH3DrC" +
    "hBtChCJrBYlBNRnDzBtCGjD5BvCrB_CpCnCElChBnD_B_BpBWtCTtDnE3ClC1BR1BnCrBpElBVtIjB5FClCiBlBFnD" +
    "hC1BjD9DlETjBFvCpClB7CGhGmDhELpB7BhFhCpBjBpEd5COxJrE5EXtFzCzDPzEtB1BEvCf7FUjBqBbEjCpBpDoBt" +
    "CB9DhBrBS1CX5EtC9BE9DvBrHhBZZjBBXdrBL7B_BhBF_D5D9BZ7BlCnDrCtE3B1G1D3EtB7FjFjC_CnI7HhDQ1BJn" +
    "D5C7DdRlBnBZpCI_CZ7BlBlCC7C_B5BUnGLbdlCsD9C5CtBB3DoCxB6BjBM7C4ChE6BhBmBTuCQiBDqEcoC-" +
    "CJOsB7CoE7BiB1DCrD1BhH-CvCBlChBvDB7DmBbyB7G2BpBVTuCbW1BwDhBgB1BD1BmBpEpBrCKzBP",
  eorimok:
    "i55rGkkikY1CCtDzD1D3C3GAhBpCfErDgDHmB7CmD9CwB1CWhJVtDqBlJkF1BuCnCmBjB4BjDoCxFqCtHqBpDkD3GE" +
    "RhBjBF_C6BhCG9CblFFnBmB9CeRiBlBUjEoEvC0FvDyFHsBrCgEd4CzCoCrC6C3CuEjG-" +
    "L9C2DjBSrBmDlDoDjB8BnB6D7B0CtCiCnCqD5D-C5BY_F2FlC8E_DsG3GwG7B8EhF0Fd0B1BwG",
  yeongsil:
    "6rxrGirikYqBGWqB0BKqINkDViCOqBR8HIeqBaGoCmDwB-CmBsEoBgBU4BMHcegCJDvC8B_C8BtBsEjBwBlBUpBJvC" +
    "MXwCHiBgBqBPsBQiBqBgEwCsC6CMFmCgCyCoDWKDuDagD1BqBA2CQWI0DLMPgF7CuJVERwCpBUrB4DlBqCZEHY6B6D" +
    "sBoBJoCe8BOsCceA8BmCuFBmBgCiDFkD4DmMG-DpC-GJ6DiB8FFmD0E2EyGgIuFyC",
  donnaeko:
    "24qrGy5wkYK_BuBpCwB1BmCxBcxEe_B2HzKyDpIkCxC2C_BsCfsDlDyC1BmBjGXNQnC0BhDMzBsFlFwBnFwBtCoCV2" +
    "HnFiCCgHrC8DjCuD1C8J1C-BH6BkBqEVOKgDvBYzB2BxBiCCeWgCBiCgByDLYMiEb-C3B-" +
    "DCmCYaL8B1B8BN4DlEgBNGPVxBGfmBpBqHzCUjDsB_BHfmBzBiBXkBEiD3BenBEdcnBAnBYlB6BfezCsFrCUXErBkB" +
    "bmEhC0BOyCfmBI8F9DQImBTKOSRIQiDvBoCQErBQLkCK8BxDuE7BQbgEjC2InDoCzCoD1BYIkB1BoCbQzBuBxBDzBp" +
    "BhDK5CTfYpFSjB0BdoBxBnBtGO1BRnBSrCF_BgBrDF5BevCBxDRjCI3GSvBPjCiBrFgC_DVbQpCiCPYhBwCfsCJqFt" +
    "CwBDmCOEYiBU0DO6BmBcDsF4BWV",
  eoseungsaengak:
    "4_5rG-" +
    "hikYII8BlBkD8BuCDsBWiBDkB1B6CnCiC_DwBPqBeiBAmDvCJ9Bc9BK5CsB1BI9DX7DQxD5BpCCVyBhBWzBLnC",
  citywall:
    "wknlH0ngnYbzBhBXbLPAdUX4BjBmEhC-DBcUsDcGDoCHiB1BsDpCuCpBafkCDyBwCuBFwCvBmElBwCQONyB1C6BRqC" +
    "GuCEQgBmBKEeVeFiBwBgBEMoBVOkBsBAO5BKLKZeX-BlB2BXYjD4BtBwBfwBpBM5C2CLsBKgBGkEzByFHwER6B1BoD" +
    "Ve5B8B7BsBxB6D1BuClCiEnB8BRmBFyBhBcLcDkCHmBNSFwBTgBhBwCHgEGOAEHAIEHAECPBISSWWOQNgBaUc4D-" +
    "CUcgBiDG2CuByBQGiDKEPYC0EuFSqBGyBHkBvCmDXfrDuHRGNPBfK9B9CHAsB",
  northloop:
    "skmlH8rknYIzDQrByBfeA8F6CmGmDgFWuBU6BqFa8BgBoBqCkCaMYAOJUrBanFArDLjBjB9BnCzCrBhCZHvCIjFDxD" +
    "OlDpBnBfnDlFJjBGpBYnBqC7CEfF9BKjBWPcAwCYgBC2BLUdGtBQdeNmDSWRSXMjBQ3DoE5JeTaEsFmDiBEmBFYXc9" +
    "BAbJbxBpCBXgBtCEnBd7BjBnBJhBDxCPfxG3DVPJNFjBSfsCVcRQtBCrCV5BZR9BAVNFXCZMRiCxBoB_BKrBDPVPfl" +
    "BAvBM_BDbTPvCftBhChBRVVP3BGpB",
  steps955:
    "8_mlH8qinYREhCXNEFJRABTJFrBKdHRMjBCNJtCiBNBEWHCDNJIEOPBPMDIKIJMnBIAYZABSPHCUVNDEIOLHFEMUBE" +
    "JHFWdGdXZSPF",
};

// parts: lines joined in order; "-" in front = walked backwards
const ROUTES = {
  hallasan: [
    { id: "seongpanak", name: "Seongpanak → Summit", local: "성판악", parts: ["seongpanak"], roundTrip: true, start: "07:00" },
    { id: "gwaneumsa", name: "Gwaneumsa → Summit", local: "관음사", parts: ["gwaneumsa"], roundTrip: true, start: "07:00" },
    { id: "traverse-summit", name: "Seongpanak → Summit → Gwaneumsa", local: "성판악–관음사", parts: ["seongpanak", "-gwaneumsa"], roundTrip: false, start: "07:00" },
    { id: "yeongsil", name: "Yeongsil → Witse Oreum", local: "영실", parts: ["yeongsil"], roundTrip: true, start: "10:00" },
    { id: "eorimok", name: "Eorimok → Witse Oreum", local: "어리목", parts: ["eorimok"], roundTrip: true, start: "10:00" },
    { id: "traverse-witse", name: "Yeongsil → Witse Oreum → Eorimok", local: "영실–어리목", parts: ["yeongsil", "-eorimok"], roundTrip: false, start: "10:00" },
    { id: "donnaeko", name: "Donnaeko → South Wall", local: "돈내코–남벽분기점", parts: ["donnaeko"], roundTrip: true, start: "08:00" },
    { id: "eoseungsaengak", name: "Eoseungsaengak", local: "어승생악", parts: ["eoseungsaengak"], roundTrip: true, start: "15:00" },
  ],
  namsan: [
    { id: "citywall", name: "Seoul City Wall, Namsan section", local: "한양도성 남산구간", parts: ["citywall"], roundTrip: false, start: "16:00" },
    { id: "northloop", name: "Namsan North Trail", local: "남산북측순환로", parts: ["northloop"], roundTrip: false, start: "16:00" },
    { id: "steps955", name: "955 Steps to the summit", local: "남산북측숲길", parts: ["steps955"], roundTrip: true, start: "16:30" },
  ],
};

/** Encoded line → [[lat, lon], …] */
function decodeRouteLine(text) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const out = [];
  let value = 0, shift = 0, lat = 0, lon = 0, isLat = true;
  for (const ch of text) {
    const k = abc.indexOf(ch);
    value |= (k & 31) << shift;
    shift += 5;
    if (k & 32) continue;
    const delta = value & 1 ? ~(value >> 1) : value >> 1;
    value = shift = 0;
    if (isLat) lat += delta;
    else {
      lon += delta;
      out.push([lat / 1e5, lon / 1e5]);
    }
    isLat = !isLat;
  }
  return out;
}
function routePoints(route) {
  return route.parts.flatMap((part, i) => {
    const back = part[0] === "-";
    const pts = decodeRouteLine(ROUTE_LINES[back ? part.slice(1) : part]);
    if (back) pts.reverse();
    return i ? pts.slice(1) : pts;
  });
}
