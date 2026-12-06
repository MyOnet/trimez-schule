// Logos der RESCOOL-Apps. Jede App hat ein eigenes Zeichen auf ihrer Kachel (64 × 64).
// Produkt-Apps (LUMA, PULSE, Sheaf, Onyx, CORE) tragen dieselben Zeichen wie auf rescool.ch.
// Gestaltung: weisse, gefüllte Formen mit einer zweiten, halb durchsichtigen Ebene; Gelb (Marker) nur als Akzent.
import { useId } from "react";

const W = "#fff", H = "rgba(255,255,255,.42)", GELB = "#FFDB3D", TINTE = "#141B2D";

const ZEICHEN = {
  // RESCOOL: das R mit dem gelben Marker
  start: () => <>
    <path d="M16 45.5c10-2.6 22-3.2 32-1.6" stroke={GELB} strokeWidth="6.5" strokeLinecap="round" fill="none" />
    <path d="M23 41V17h11a7.6 7.6 0 0 1 0 15.2H23m10.2 0L41 41" stroke={W} strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>,
  // LUMA: Lernkarten, gestapelt
  luma: () => <>
    <rect x="19" y="13" width="30" height="24" rx="4.5" fill="rgba(20,27,45,.28)" />
    <rect x="14" y="20" width="32" height="27" rx="5" fill={TINTE} />
    <path d="M21 30h18M21 37h11" stroke={GELB} strokeWidth="3.6" strokeLinecap="round" />
  </>,
  // PULSE: Herzschlag in einer Sprechblase
  pulse: () => <>
    <path d="M12 18a6 6 0 0 1 6-6h28a6 6 0 0 1 6 6v20a6 6 0 0 1-6 6H27l-9 8v-8a6 6 0 0 1-6-6z" fill={H} />
    <path d="M15 29h7l4-9 6.5 17 4-8H49" stroke={W} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>,
  // Sheaf: aufgeschlagenes Notizbuch mit Eselsohr
  notizbuch: () => <>
    <path d="M17 13h22a8 8 0 0 1 8 8v30H25a8 8 0 0 1-8-8z" fill={W} />
    <path d="M17 13h4v38h-4z" fill="rgba(106,63,181,.22)" />
    <path d="M26 26h13M26 33h9" stroke="#6A3FB5" strokeWidth="3.6" strokeLinecap="round" />
    <path d="M39 51l8-8h-4a4 4 0 0 0-4 4z" fill="rgba(106,63,181,.35)" />
  </>,
  // Onyx: der Kristall
  lernumgebung: () => <>
    <path d="M32 9l19.5 11.5v23L32 55 12.5 43.5v-23z" fill="#262A33" stroke={GELB} strokeWidth="3" strokeLinejoin="round" />
    <path d="M32 9v46M12.5 20.5l39 23M51.5 20.5l-39 23" stroke={GELB} strokeWidth="1.6" opacity=".55" />
  </>,
  // CORE: vier Bausteine, einer leuchtet
  core: () => <>
    <rect x="12" y="12" width="18" height="18" rx="5" fill={W} />
    <rect x="34" y="12" width="18" height="18" rx="5" fill={H} />
    <rect x="12" y="34" width="18" height="18" rx="5" fill={H} />
    <rect x="34" y="34" width="18" height="18" rx="5" fill={GELB} />
  </>,
  kalender: ({ tag }) => <>
    <rect x="12" y="14" width="40" height="38" rx="7" fill={W} />
    <path d="M12 21a7 7 0 0 1 7-7h26a7 7 0 0 1 7 7v4H12z" fill="rgba(226,72,58,.9)" />
    <rect x="20" y="9" width="4.5" height="10" rx="2.2" fill={W} /><rect x="39.5" y="9" width="4.5" height="10" rx="2.2" fill={W} />
    <text x="32" y="45.5" textAnchor="middle" fontFamily="'Bricolage Grotesque Variable', system-ui, sans-serif" fontWeight="800" fontSize="19" fill="#C2362A">{tag}</text>
  </>,
  // Gespräche: zwei Sprechblasen, in der grossen eine Uhr
  gespraeche: () => <>
    <path d="M30 22h20a5 5 0 0 1 5 5v13a5 5 0 0 1-5 5h-2v7l-7-7H30a5 5 0 0 1-5-5V27a5 5 0 0 1 5-5z" fill={H} />
    <path d="M14 11h22a6 6 0 0 1 6 6v15a6 6 0 0 1-6 6H22l-8 7v-7a6 6 0 0 1-6-6V17a6 6 0 0 1 6-6z" fill={W} />
    <circle cx="25" cy="24.5" r="8" fill="none" stroke="#5E6E0E" strokeWidth="2.6" />
    <path d="M25 20v5l3.4 2.2" stroke="#5E6E0E" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <circle cx="48" cy="14" r="4.5" fill={GELB} />
  </>,
  mitteilungen: () => <>
    <path d="M32 11a14 14 0 0 1 14 14v9l5 7H13l5-7v-9a14 14 0 0 1 14-14z" fill={W} />
    <path d="M26 45a6 6 0 0 0 12 0z" fill={H} />
    <circle cx="45" cy="16" r="6" fill={GELB} />
  </>,
  auftraege: () => <>
    <rect x="15" y="13" width="34" height="40" rx="6" fill={W} />
    <rect x="23" y="9.5" width="18" height="8" rx="4" fill={H} />
    <path d="M23 34l6 6 12-13" stroke="#0F8578" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>,
  raum: () => <>
    <path d="M10 17a5 5 0 0 1 5-5h22a5 5 0 0 1 5 5v13a5 5 0 0 1-5 5H22l-7 6v-6a5 5 0 0 1-5-5z" fill={H} />
    <path d="M22 26a5 5 0 0 1 5-5h22a5 5 0 0 1 5 5v13a5 5 0 0 1-5 5v6l-7-6H27a5 5 0 0 1-5-5z" fill={W} />
    <path d="M30 30h16M30 36h10" stroke="#1C86CF" strokeWidth="3.2" strokeLinecap="round" />
  </>,
  material: () => <>
    <path d="M10 20a5 5 0 0 1 5-5h11l5 5h18a5 5 0 0 1 5 5v21a5 5 0 0 1-5 5H15a5 5 0 0 1-5-5z" fill={H} />
    <path d="M10 26h44v20a5 5 0 0 1-5 5H15a5 5 0 0 1-5-5z" fill={W} />
    <path d="M22 36h20" stroke="#2F7A55" strokeWidth="3.6" strokeLinecap="round" />
  </>,
  pruefungen: () => <>
    <path d="M16 10h22l10 10v30a5 5 0 0 1-5 5H21a5 5 0 0 1-5-5z" fill={W} />
    <path d="M38 10v10h10z" fill={H} />
    <path d="M22 30h14M22 37h10M22 44h12" stroke="rgba(184,59,38,.45)" strokeWidth="3" strokeLinecap="round" />
    <circle cx="44" cy="44" r="9" fill={GELB} /><path d="M40 44l3 3 5-6" stroke={TINTE} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>,
  formulare: () => <>
    <rect x="13" y="11" width="38" height="42" rx="7" fill={W} />
    <circle cx="22" cy="23" r="4" fill="#C23A76" /><path d="M30 23h14" stroke="rgba(194,58,118,.5)" strokeWidth="3.4" strokeLinecap="round" />
    <circle cx="22" cy="33" r="3.2" fill="none" stroke="rgba(194,58,118,.55)" strokeWidth="2.2" /><path d="M30 33h11" stroke="rgba(194,58,118,.5)" strokeWidth="3.4" strokeLinecap="round" />
    <circle cx="22" cy="43" r="3.2" fill="none" stroke="rgba(194,58,118,.55)" strokeWidth="2.2" /><path d="M30 43h13" stroke="rgba(194,58,118,.5)" strokeWidth="3.4" strokeLinecap="round" />
  </>,
  ablage: () => <>
    <path d="M18 12h28l2 18H16z" fill={H} />
    <path d="M10 32l6-6h32l6 6v15a5 5 0 0 1-5 5H15a5 5 0 0 1-5-5z" fill={W} />
    <path d="M10 33h13a3 3 0 0 1 3 3 6 6 0 0 0 12 0 3 3 0 0 1 3-3h13" stroke="rgba(71,83,107,.5)" strokeWidth="3" fill="none" />
  </>,
  "meine-noten": () => <>
    <rect x="12" y="12" width="40" height="40" rx="9" fill={W} />
    <text x="32" y="40" textAnchor="middle" fontFamily="'Bricolage Grotesque Variable', system-ui, sans-serif" fontWeight="800" fontSize="22" fill="#134F3B">5.5</text>
    <path d="M20 46h24" stroke={GELB} strokeWidth="4" strokeLinecap="round" />
  </>,
  absenzen: () => <>
    <circle cx="32" cy="33" r="20" fill={W} />
    <path d="M32 21v12l8 5" stroke="#B4651A" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M22 9h20" stroke={H} strokeWidth="5" strokeLinecap="round" />
  </>,
  matura: () => <>
    <path d="M32 14l24 10-24 10L8 24z" fill={W} />
    <path d="M18 29v10c0 4 6.3 7 14 7s14-3 14-7V29l-14 6z" fill={H} />
    <path d="M52 25v12" stroke={GELB} strokeWidth="3" strokeLinecap="round" /><circle cx="52" cy="39" r="3" fill={GELB} />
  </>,
  lektion: () => <>
    <rect x="9" y="13" width="46" height="30" rx="5" fill={TINTE} />
    <path d="M28 22v13l11-6.5z" fill={W} />
    <path d="M24 51h16M32 43v8" stroke={TINTE} strokeWidth="4" strokeLinecap="round" />
  </>,
  klassen: () => <>
    <circle cx="20" cy="25" r="6" fill={H} /><circle cx="44" cy="25" r="6" fill={H} />
    <path d="M8 46c1-7 5.5-11 12-11 3 0 5.5.8 7.4 2.4M56 46c-1-7-5.5-11-12-11-3 0-5.5.8-7.4 2.4" fill={H} />
    <circle cx="32" cy="22" r="8" fill={W} />
    <path d="M17 52c1.4-9.5 7.2-14.5 15-14.5S45.6 42.5 47 52z" fill={W} />
  </>,
  unterricht: () => <>
    <rect x="9" y="12" width="46" height="32" rx="5" fill={W} />
    <path d="M17 22l7 7 12-12" stroke={GELB} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M17 36h20" stroke="rgba(34,50,159,.45)" strokeWidth="3.4" strokeLinecap="round" />
    <path d="M22 52l4-8M42 52l-4-8" stroke={W} strokeWidth="3.6" strokeLinecap="round" />
  </>,
  zeugnisse: () => <>
    <rect x="11" y="11" width="42" height="32" rx="5" fill={W} />
    <path d="M18 21h28M18 28h20" stroke="rgba(138,101,16,.45)" strokeWidth="3.2" strokeLinecap="round" />
    <path d="M37 40l-4 14 7-4 7 4-4-14" fill={GELB} /><circle cx="40" cy="38" r="7" fill={GELB} stroke="#8A6510" strokeWidth="2" />
  </>,
  // Lager und Sonderwochen: Zelt vor Bergen
  anlaesse: () => <>
    <path d="M6 46l15-22 9 12 8-10 20 20z" fill={H} />
    <path d="M18 52l14-26 14 26z" fill={W} />
    <path d="M32 52l-5-10h10z" fill="#2E6B3F" />
    <circle cx="48" cy="15" r="5" fill={GELB} />
  </>,
  // Wahlfächer: Wahlzettel mit Rangfolge
  wahlen: () => <>
    <rect x="13" y="9" width="38" height="46" rx="5" fill={W} />
    <circle cx="22" cy="21" r="4.5" fill={GELB} /><path d="M30 21h14" stroke="rgba(122,62,157,.5)" strokeWidth="3.4" strokeLinecap="round" />
    <circle cx="22" cy="33" r="4.5" fill="rgba(122,62,157,.35)" /><path d="M30 33h14" stroke="rgba(122,62,157,.5)" strokeWidth="3.4" strokeLinecap="round" />
    <circle cx="22" cy="45" r="4.5" fill="rgba(122,62,157,.2)" /><path d="M30 45h10" stroke="rgba(122,62,157,.5)" strokeWidth="3.4" strokeLinecap="round" />
  </>,
  // Rückmeldung: Sprechblase mit Skala
  feedback: () => <>
    <path d="M10 16a6 6 0 0 1 6-6h32a6 6 0 0 1 6 6v22a6 6 0 0 1-6 6H28l-10 9v-9h-2a6 6 0 0 1-6-6z" fill={W} />
    <rect x="18" y="29" width="5" height="7" rx="1.5" fill="rgba(11,110,138,.4)" /><rect x="26" y="25" width="5" height="11" rx="1.5" fill="rgba(11,110,138,.55)" />
    <rect x="34" y="21" width="5" height="15" rx="1.5" fill="rgba(11,110,138,.7)" /><rect x="42" y="17" width="5" height="19" rx="1.5" fill={GELB} />
  </>,
  eltern: () => <>
    <circle cx="24" cy="20" r="8" fill={W} /><path d="M9 52c1-11 7-17 15-17s14 6 15 17z" fill={W} />
    <circle cx="43" cy="30" r="6" fill={H} /><path d="M32 52c.8-8 5-12.5 11-12.5S53.2 44 54 52z" fill={H} />
  </>,
  personen: () => <>
    <rect x="9" y="14" width="46" height="36" rx="6" fill={W} />
    <circle cx="23" cy="29" r="6" fill="rgba(61,76,120,.55)" /><path d="M14 43c.8-5 4.2-8 9-8s8.2 3 9 8z" fill="rgba(61,76,120,.55)" />
    <path d="M36 27h12M36 34h9" stroke="rgba(61,76,120,.45)" strokeWidth="3.2" strokeLinecap="round" />
  </>,
  faecher: () => <>
    <rect x="11" y="15" width="10" height="36" rx="3" fill={W} /><rect x="23" y="11" width="10" height="40" rx="3" fill={H} />
    <rect x="36" y="16" width="10" height="36" rx="3" fill={W} transform="rotate(-12 41 34)" />
    <path d="M14 22h4M26 18h4" stroke="rgba(61,76,120,.5)" strokeWidth="2.6" strokeLinecap="round" />
  </>,
  schuljahre: () => <>
    <rect x="11" y="14" width="42" height="38" rx="7" fill={W} />
    <path d="M11 24h42" stroke="rgba(61,76,120,.35)" strokeWidth="3" />
    <circle cx="22" cy="34" r="3" fill="rgba(61,76,120,.55)" /><circle cx="32" cy="34" r="3" fill="rgba(61,76,120,.55)" /><circle cx="42" cy="34" r="3" fill={GELB} />
    <circle cx="22" cy="43" r="3" fill="rgba(61,76,120,.55)" /><circle cx="32" cy="43" r="3" fill="rgba(61,76,120,.55)" />
  </>,
  import: () => <>
    <path d="M10 36h12a10 10 0 0 0 20 0h12v11a5 5 0 0 1-5 5H15a5 5 0 0 1-5-5z" fill={W} />
    <path d="M32 9v24M23 25l9 9 9-9" stroke={W} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>,
  protokoll: () => <>
    <rect x="13" y="10" width="34" height="44" rx="6" fill={W} />
    <path d="M20 21h20M20 28h14M20 35h17" stroke="rgba(61,76,120,.45)" strokeWidth="3" strokeLinecap="round" />
    <circle cx="42" cy="42" r="8" fill="none" stroke={GELB} strokeWidth="4" /><path d="M48 48l5 5" stroke={GELB} strokeWidth="4.4" strokeLinecap="round" />
  </>,
  konto: () => <>
    <circle cx="32" cy="32" r="21" fill={H} />
    <circle cx="32" cy="27" r="8" fill={W} /><path d="M18 46c2.4-6 7.4-9 14-9s11.6 3 14 9a20.9 20.9 0 0 1-28 0z" fill={W} />
  </>,
};

/** Ganzes App-Symbol (Kachel mit Verlauf und Zeichen). farbe: [dunkel, hell] */
export function AppLogo({ id, farbe, groesse = 50, rund = 15 }) {
  const g = useId().replace(/:/g, "");
  const Z = ZEICHEN[id] || ZEICHEN.start;
  const tag = new Date().getDate();
  return <svg className="app-logo" width={groesse} height={groesse} viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id={g + "v"} x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stopColor={farbe[1]} /><stop offset="1" stopColor={farbe[0]} /></linearGradient>
      <linearGradient id={g + "l"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient>
    </defs>
    <rect width="64" height="64" rx={rund * 64 / groesse} fill={`url(#${g}v)`} />
    <Z tag={tag} />
    <rect width="64" height="64" rx={rund * 64 / groesse} fill={`url(#${g}l)`} />
  </svg>;
}

export const HAT_LOGO = (id) => !!ZEICHEN[id];
